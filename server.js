'use strict';
// Poker server — no dependencies, just Node.js 18+.
// Players get live updates over Server-Sent Events and send actions with POST.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { Table, money, ANIM } = require('./game');
const Bot = require('./bot');

const PORT = process.env.PORT || 3000;
const FIRST_HAND_DELAY_MS = 3000;     // once a second player sits down, deal after a short beat
const HAND_PAUSE_MS = 100;            // next hand starts 0.1 s after every phone is done with the last one
const HAND_BACKSTOP_MS = 1800;        // ...or this long after the server's own estimate, if a phone never says so
const IDLE_TABLE_MS = 6 * 60 * 60e3;  // forget tables nobody has touched for 6 hours

const tables = new Map();   // code -> { table, clients:Set, lastActive, nextHandTimer }

// ---------- helpers ----------
function code() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do { c = Array.from({ length: 5 }, () => A[crypto.randomInt(A.length)]).join(''); } while (tables.has(c));
  return c;
}

function send(res, status, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(status, {
    'Content-Type': isObj ? 'application/json' : 'text/plain',
    'Cache-Control': 'no-store',
    'X-Build': BUILD,
    ...headers,
  });
  res.end(isObj ? JSON.stringify(body) : body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
      if (data.length > 10_000) { reject(new Error('Too much data')); req.destroy(); }
    });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new Error('Bad JSON')); } });
    req.on('error', reject);
  });
}

function cleanName(n) {
  n = String(n || '').replace(/[<>]/g, '').trim().slice(0, 16);
  if (!n) throw new Error('Please enter a name');
  return n;
}

function int(v, name, min, max, fmt = String) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${name} must be between ${fmt(min)} and ${fmt(max)}`);
  return n;
}

function getEntry(tableId) {
  const e = tables.get(String(tableId || '').toUpperCase());
  if (!e) throw Object.assign(new Error('Table not found — it may have closed'), { status: 404 });
  return e;
}

function auth(entry, token) {
  const p = entry.table.players.find(x => x.token === token);
  if (!p) throw Object.assign(new Error('You are not seated at this table'), { status: 403 });
  return p;
}

// ---------- live updates ----------
// Which version of the app this server is running. Phones that kept an old page open across an update
// (the server restarts on every deploy) see a different build here and reload themselves at a safe moment.
const BUILD = crypto.createHash('sha1')
  .update(fs.readFileSync(path.join(__dirname, 'public', 'index.html')))
  .update(fs.readFileSync(path.join(__dirname, 'game.js')))
  .digest('hex').slice(0, 10);

function broadcast(entry) {
  entry.lastActive = Date.now();
  const t0 = entry.table;
  if (t0.tourney) {
    if (t0.players.some(p => !p.bot && p.connected > 0)) t0.tourneyResume(); else t0.tourneyPause();
  }
  for (const c of entry.clients) {
    const p = entry.table.players.find(x => x.token === c.token);
    const payload = p ? entry.table.view(p.id) : { gone: true };
    payload.build = BUILD;
    if (!p) { c.res.write(`data: ${JSON.stringify(payload)}\n\n`); continue; }
    // Animation events: the view carries the last 150 (~85% of every update, ~20 KB), but a phone only ever plays
    // the ones newer than what it has already had. So the first update on a connection carries the full list as
    // before, and after that each update only carries the new ones. Every update is numbered (`id:`) with the
    // newest event it covers: if the connection drops and the browser reconnects by itself, it sends that number
    // back (Last-Event-ID) and gets exactly what it missed. The phone sees the same events either way.
    const evs = payload.events;
    const newest = evs.length ? evs[evs.length - 1].seq : 0;
    if (c.sentSeq != null) payload.events = evs.filter(e => e.seq > c.sentSeq);
    c.sentSeq = Math.max(c.sentSeq || 0, newest);
    c.res.write(`id: ${c.sentSeq}\ndata: ${JSON.stringify(payload)}\n\n`);
  }
  scheduleNextHand(entry);
  driveBots(entry);
}

// ---------- AI opponents ----------
// The server plays the bots' seats: when it's a bot's turn it waits for everyone's animations to finish
// (the same allowance the turn timer gets), "thinks" for a moment, then acts. After a hand it may emote,
// take its revenge if it was stacked, and rebuy if it's bust.
// The developer table is password protected. Only a SHA-256 of the password is kept here (set DEV_PASSWORD on the
// server to use a different one).
const DEV_HASH = process.env.DEV_PASSWORD ? crypto.createHash('sha256').update(process.env.DEV_PASSWORD).digest('hex')
  : 'acc18fda0b34c6ae7c01857681daa54613745f01f0eb32504180752cc54a5134';
function devPasswordOk(pw) {
  if (typeof pw !== 'string' || !pw) return false;
  const a = Buffer.from(crypto.createHash('sha256').update(pw).digest('hex')), b = Buffer.from(DEV_HASH);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function driveBots(entry) {
  const t = entry.table, h = t.hand;
  if (!t.players.some(p => p.bot) && !t.tourney) return;
  if (h && t.handActive() && h.toAct) {
    const p = t.player(h.toAct);
    const key = `${h.no}:${h.toAct}:${t.seq}`;
    const away = p && !p.bot && t.tourney && p.sittingOut;   // sat out of a tournament: checked or folded for them
    if (p && (p.bot || away) && entry.botKey !== key) {
      entry.botKey = key;
      clearTimeout(entry.botTimer);
      let animLeft = Math.max(0, h.deadline - t.turnSeconds * 1000 - Date.now());
      // mid-street, right after someone else's move: start thinking while their chips are still flying (the
      // phone shows this bot's move as soon as the last one has finished, so nothing looks rushed)
      const lastEv = t.events[t.events.length - 1];
      if (lastEv && lastEv.t === 'act') animLeft = Math.min(animLeft, 150);
      // decide now (nothing at the table changes while it "thinks"), so it can take the right amount of time:
      // folds, checks and calls come quick (a third of the pause); bets, raises and all-ins get the normal pause
      let a = null;
      if (away) { const L = t.legalActions(p.id); a = { type: L.canCheck ? 'check' : 'fold' }; }
      else if (t.dev) { const L = t.legalActions(p.id); a = { type: L.canCheck ? 'check' : 'call' }; }   // developer table: only ever checks or calls
      else try { a = Bot.decide(t, p.id); } catch (e) { console.error('bot decide', e); }
      const think = away ? 700 : Bot.thinkMs(t, p.id);
      // a fold takes as long as the animation before it, plus a tiny bit here and there (mostly almost nothing,
      // sometimes a beat, now and then a short hesitation); checks and calls are quick; bets, raises and all-ins
      // get the normal pause
      let wait = think;
      if (a && a.type === 'fold') {
        const r = Math.random();
        wait = Math.round(r < 0.7 ? Math.random() * 60 : r < 0.95 ? 60 + Math.random() * 140 : 300 + Math.random() * 200);
      }
      else if (a && (a.type === 'check' || a.type === 'call')) wait = Math.round(think / 3);
      // a visible "think": checks and calls show up a beat after everything before them has finished on screen,
      // bets and raises a little longer (folds stay quick)
      let at = animLeft + wait;
      if (a && a.type !== 'fold' && !away) {
        const shownIn = Math.max(0, (t.animEndAt || 0) - Date.now());
        const beat = a.type === 'check' || a.type === 'call' ? 200 + Math.random() * 250 : 350 + Math.random() * 400;
        at = Math.max(at, shownIn + beat);
      }
      entry.botTimer = setTimeout(() => {
        try {
          if (!t.handActive() || t.hand.toAct !== p.id) return;
          try { if (!a) throw new Error('no move'); t.act(p.id, a.type, a.amount); }
          catch (e) { const L = t.legalActions(p.id); t.act(p.id, L.canCheck ? 'check' : 'fold'); }
          broadcast(entry);
        } catch (e) { console.error('bot act', e); }
      }, at);
    }
  }
  if (h && h.street === 'done' && entry.botDoneFor !== h.no) {
    entry.botDoneFor = h.no;
    const after = Math.max(0, (t.handEndedAt || Date.now()) + t.animMs - Date.now());
    const res = h.results || { winners: [], shown: {} };
    for (const p of t.players.filter(x => x.bot)) {
      const id = p.id;
      const rv = t.revengeFor(id);
      if (rv) {
        // an AI always hits back at a person who stacked it; at another AI only sometimes, so all-AI tables keep moving.
        // In a tournament it's a coin flip either way, and when it does, it's straight away (no thinking pause).
        const at = t.player(rv.by);
        const skip = t.tourney ? Math.random() < 0.5 : !!(at && at.bot && Math.random() < 0.6);
        if (skip) { try { takeRevenge(entry, id, 'skip'); } catch (e) {} }
        else setTimeout(() => {
          try {
            if (!t.revengeFor(id)) return;
            const kinds = ['poo', 'gun', 'hose', 'knife', 'bin', 'slap', 'smoke'];
            takeRevenge(entry, id, kinds[Math.floor(Math.random() * kinds.length)]);
            broadcast(entry);
          } catch (e) { console.error('bot revenge', e); }
        }, Math.max(0, after - 900));   // as the pot goes to the winner: it plays over the next hand, which doesn't wait for it
      }
      const won = res.winners.some(w => w.id === id);
      const showed = res.shown && res.shown[id];
      if ((won || showed) && Math.random() < 0.3) {
        const pick = won ? ['laughing', 'fire', 'thanks', 'gg', 'sorry'] : ['nicehand', 'angry', 'thinking', 'gg', 'vomit'];
        setTimeout(() => { try { t.emote(id, pick[Math.floor(Math.random() * pick.length)]); broadcast(entry); } catch (e) {} }, after + 600 + Math.random() * 900);
      }
      if (p.stack === 0 && !t.tourney) {
        setTimeout(() => {
          try { const q = t.player(id); if (q && q.stack === 0) { t.rebuy(id, '100'); broadcast(entry); } } catch (e) {}
        }, after + 2500);
      }
    }
  }
}

// sit an AI with this profile down, with a name from that profile's list that isn't taken yet
function addBotTo(t, prof) {
  const used = new Set(t.players.map(x => x.name.toLowerCase()));
  const pool = Bot.PROFILES[prof].names.concat(Bot.NAMES);
  const name = pool.find(n => !used.has(n.toLowerCase())) || `Bot ${t.players.length + 1}`;
  return t.addBot(name, Bot.persona(prof));
}
// Tournament field (8 AIs) by difficulty: easy has 1-2 REGs (the GTO-style AI), medium 3-5, hard 6-8.
// The other seats are a fresh random mix of the other types, and the seating is shuffled every time.
const TOURNEY_REGS = { easy: [1, 2], medium: [3, 5], hard: [6, 8] };
function tourneyField(difficulty) {
  const [lo, hi] = TOURNEY_REGS[difficulty] || TOURNEY_REGS.medium;
  const regs = lo + Math.floor(Math.random() * (hi - lo + 1));
  const others = Bot.PROFILE_KEYS.filter(k => k !== 'reg');
  const field = Array(regs).fill('reg');
  let bag = [];
  while (field.length < 8) { if (!bag.length) bag = shuffle(others.slice()); field.push(bag.pop()); }   // every type before any repeats
  return shuffle(field);
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// a stacked player (or bot) takes revenge: it plays for ~4 s, then the game carries on
function takeRevenge(entry, id, kind) {
  const t = entry.table;
  // it plays over the game: the next hand isn't held for it (only the target's screen is interrupted)
  return t.revenge(id, kind);
}

function scheduleNextHand(entry) {
  const t = entry.table;
  // Hands deal automatically whenever at least two players are sat in with chips.
  if (t.handActive() || entry.nextHandTimer) return;
  if (t.tourney && t.tourney.over) return;
  if (t.eligible().length < 2) return;
  if (!t.players.some(p => !p.bot && p.connected > 0)) return;   // nobody watching: don't let the bots play on alone
  // Normally every phone reports when it has finished animating the hand ('idle') and the next hand is dealt
  // 1 s after the last one. This timer is only the backstop, counted from when the hand actually ended
  // (so a rebuy or someone sitting in long after a hand doesn't wait out the old animation time again).
  let delay = t.hand
    ? Math.max(400, (t.handEndedAt || Date.now()) + t.animMs + HAND_BACKSTOP_MS - Date.now())
    : FIRST_HAND_DELAY_MS;
  startNextHandIn(entry, delay);
}

// A phone has finished showing hand `no`. Once every connected player's phone has, deal 1 s later.
function markIdle(entry, token, no, left = 0) {
  const t = entry.table;
  // how long this phone still has to play of the finished hand (the pot going to the winner); the next hand's
  // first move allows for the longest of them
  if (t.hand && t.hand.no === no) entry.idleLeftUntil = Math.max(entry.idleFor === no ? (entry.idleLeftUntil || 0) : 0, Date.now() + Math.max(0, Math.min(3000, +left || 0)));
  if (!t.hand || t.hand.no !== no || t.handActive()) return;
  if (entry.idleFor !== no) { entry.idleFor = no; entry.idle = new Set(); }
  entry.idle.add(token);
  const waiting = t.players.filter(p => p.connected > 0 && !p.bot && !entry.idle.has(p.token));
  const soonest = Math.max(HAND_PAUSE_MS, (entry.showUntil || 0) - Date.now());   // never cut short cards just shown
  if (!waiting.length && entry.nextHandTimer && entry.nextHandAt - Date.now() > soonest) startNextHandIn(entry, soonest);
}

function startNextHandIn(entry, delay) {
  const t = entry.table;
  clearTimeout(entry.nextHandTimer);
  entry.nextHandAt = Date.now() + delay;
  entry.nextHandTimer = setTimeout(() => {
    entry.nextHandTimer = null;
    if (t.tourney && !t.tourney.over && !t.handActive() && !t.players.some(p => !p.bot && !p.out)) {
      // every person at the table has been knocked out: the tournament ends there (no AIs playing it out)
      t.endNoPeople();
      broadcast(entry);
      return;
    }
    if (t.canStartHand()) {
      t.animCarry = Math.max(0, (entry.idleLeftUntil || 0) - Date.now());   // what the phones still have to play
      entry.idleLeftUntil = 0;
      t.startHand(); broadcast(entry);
    }
  }, delay);
}

// Turn timers and cleanup.
setInterval(() => {
  const now = Date.now();
  for (const [id, entry] of tables) {
    try { if (entry.table.timeout()) broadcast(entry); } catch (e) { console.error(e); }
    if (now - entry.lastActive > IDLE_TABLE_MS && entry.clients.size === 0) tables.delete(id);
  }
}, 1000);

// Keep connections alive through proxies and phone networks.
setInterval(() => {
  for (const entry of tables.values()) for (const c of entry.clients) c.res.write(': ping\n\n');
}, 20000);

// ---------- API ----------
const api = {
  async create(body) {
    // tournament: a full table of 9 (you and 8 AIs), 10,000 chips each, blinds from 50/100 rising every 90 seconds
    const tournament = !!body.tournament && !body.dev;
    const dev = !!body.dev;   // developer table: you vs one AI that only checks or calls, and you pick the cards
    if (dev && !devPasswordOk(body.devPassword)) throw new Error('Wrong developer password');
    // Amounts arrive in pence: 1 = £0.01.
    const sb = tournament ? 50 : int(body.smallBlind, 'Small blind', 1, 1e6, money);
    const bb = tournament ? 100 : int(body.bigBlind, 'Big blind', sb, 2e6, money);
    const buyIn = tournament ? 10000 : int(body.buyIn, 'Buy-in', bb * 10, bb * 1000, money);
    const turnSeconds = int(body.turnSeconds || 30, 'Turn timer', 10, 120);
    const id = code();
    const speed = body.speed === 'normal' ? 'normal' : 'turbo';
    const table = new Table({ id, smallBlind: sb, bigBlind: bb, buyIn, turnSeconds, sevenTwo: !!body.sevenTwo, squid: !!body.squid, tournament, speed, dev });
    const entry = { table, clients: new Set(), lastActive: Date.now(), nextHandTimer: null,
      settings: { tournament, difficulty: TOURNEY_REGS[body.difficulty] ? body.difficulty : 'medium', turnSeconds, sevenTwo: !!body.sevenTwo, squid: !!body.squid, botProfile: body.botProfile, botLevel: body.botLevel, speed } };
    tables.set(id, entry);
    const token = crypto.randomBytes(16).toString('hex');
    table.addPlayer(cleanName(body.name), token);
    // solo mode: sit some AI opponents down straight away
    const bots = tournament ? 8 : dev ? 1 : int(body.bots || 0, 'AI opponents', 0, 8);
    // one profile for every AI, or 'mixed': a different profile in each seat
    const mix = shuffle(Bot.PROFILE_KEYS.slice());
    const field = tournament ? tourneyField(entry.settings.difficulty) : null;
    if (tournament) table.tourney.difficulty = entry.settings.difficulty;
    for (let i = 0; i < bots; i++) {
      const prof = field ? field[i] : Bot.PROFILES[body.botProfile] ? body.botProfile : body.botLevel === 'pro' ? 'reg' : mix[i % mix.length];
      addBotTo(table, prof);
    }
    return { tableId: id, token };
  },

  async join(body) {
    const entry = getEntry(body.tableId);
    if (entry.table.tourney && entry.table.tourney.startedAt) throw new Error('This tournament has already started');
    const name = cleanName(body.name);
    if (entry.table.players.some(p => p.name.toLowerCase() === name.toLowerCase())) {
      throw new Error('Someone at the table already has that name');
    }
    const token = crypto.randomBytes(16).toString('hex');
    entry.table.addPlayer(name, token);
    broadcast(entry);
    return { tableId: entry.table.id, token };
  },

  async info(body) {
    const entry = getEntry(body.tableId);
    const t = entry.table;
    return { tableId: t.id, sb: t.sb, bb: t.bb, buyIn: t.buyIn, players: t.players.length, full: t.players.length >= 9, sevenTwo: t.sevenTwo, squid: t.squid,
      tournament: !!t.tourney, started: !!(t.tourney && t.tourney.startedAt) };
  },

  async whoami(body) {
    const entry = getEntry(body.tableId);
    const p = auth(entry, body.token);
    return { ok: true, name: p.name };
  },

  async action(body) {
    const entry = getEntry(body.tableId);
    const p = auth(entry, body.token);
    const t = entry.table;
    switch (body.type) {
      case 'fold': case 'check': case 'call': case 'raise': case 'allin':
        t.act(p.id, body.type, body.amount);
        break;
      case 'sitout': t.setSittingOut(p.id, true); break;
      case 'straddle': t.setStraddle(p.id, !!body.on); break;
      case 'sitin': t.setSittingOut(p.id, false); break;
      case 'newtourney': {
        // knocked out (or it's over): a fresh tournament with the same settings, and leave this one
        if (!t.tourney) throw new Error('This is not a tournament');
        if (!p.out && !t.tourney.over) throw new Error("You're still in this tournament");
        const r = await api.create({ ...entry.settings, name: p.name, tournament: true });
        t.removePlayer(p.id);
        if (!t.players.some(x => !x.bot)) for (const b of t.players.slice()) t.removePlayer(b.id);
        broadcast(entry);
        return r;
      }
      case 'rebuy': t.rebuy(p.id, ['100', 'leader'].includes(body.mode) ? body.mode : 'top'); break;
      case 'leave':
        t.removePlayer(p.id);
        // the last real person left: the AI players go too
        if (!t.players.some(x => !x.bot)) for (const b of t.players.slice()) t.removePlayer(b.id);
        break;
      case 'show':
        t.showCards(p.id, typeof body.card === 'string' ? body.card : undefined);
        // give everyone a moment to see the cards before the next hand is dealt
        entry.showUntil = Date.now() + t.animMs + 1200;
        if (entry.nextHandTimer) startNextHandIn(entry, Math.max(entry.nextHandAt - Date.now(), t.animMs + 1200));
        break;
      case 'emote': t.emote(p.id, String(body.emote || '')); break;
      case 'rig': t.setRig(p.id, body.rig || null); break;
      case 'throw': t.throwItem(p.id, String(body.item || ''), String(body.to || '')); break;
      case 'rabbit':
        t.rabbit(p.id);
        if (entry.nextHandTimer) startNextHandIn(entry, Math.max(entry.nextHandAt - Date.now(), t.animMs + 1500));
        break;
      case 'say': t.say(p.id, body.text); break;
      case 'speed': {
        // the table's animation pace (Turbo / Normal); the host's call, like the other table settings
        if (!p.isHost && t.players.some(x => !x.bot && x.isHost)) throw new Error('Only the host can change the speed');
        t.setSpeed(String(body.speed || ''));
        if (entry.settings) entry.settings.speed = t.speed;
        break;
      }
      case 'revenge': {
        takeRevenge(entry, p.id, String(body.kind || ''));
        break;
      }
      case 'addbot': {
        if (!p.isHost) throw new Error('Only the host can add AI players');
        if (t.tourney) throw new Error("You can't add players to a tournament");
        const prof = Bot.PROFILES[body.profile] ? body.profile : body.level === 'pro' ? 'reg'
          : Bot.PROFILE_KEYS[Math.floor(Math.random() * Bot.PROFILE_KEYS.length)];
        addBotTo(t, prof);
        break;
      }
      case 'removebot': {
        if (!p.isHost) throw new Error('Only the host can remove AI players');
        const b = t.player(String(body.id || ''));
        if (!b || !b.bot) throw new Error('That is not an AI player');
        t.removePlayer(b.id);
        break;
      }
      case 'idle':
        // a stacked player's phone is done with the hand and showing the picker: start their full pick window
        // now (not from when the server finished the hand), and hold the next hand for it
        if (t.revengeSeen(p.id)) { markIdle(entry, p.token, Number(body.no), body.left); break; }   // (sends them the new pick window)
        markIdle(entry, p.token, Number(body.no), body.left); return { ok: true };
      case 'peeled':
        // everyone still in the hand has turned the river over: no need to wait out the peel time limit
        // ...but never cut short the revenge picker or a revenge that's playing
        if (t.peeled(p.id) && entry.nextHandTimer && t.hand.afterPeelMs != null) {
          startNextHandIn(entry, Math.min(entry.nextHandAt - Date.now(), t.hand.afterPeelMs + HAND_PAUSE_MS));
        }
        return { ok: true };
      default: throw new Error('Unknown action');
    }
    broadcast(entry);
    return { ok: true };
  },
};

// ---------- static files ----------
const PUBLIC = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.js': 'text/javascript', '.css': 'text/css' };

function serveStatic(req, res, urlPath) {
  let file = urlPath === '/' || urlPath.startsWith('/t/') ? '/index.html' : urlPath;
  const full = path.normalize(path.join(PUBLIC, file));
  if (!full.startsWith(PUBLIC)) return send(res, 403, 'Forbidden');
  // Each file is read (and, for the page, stamped with the build and gzipped) once, and kept in memory until it
  // changes on disk. Every response carries an ETag, so a phone that already has the file (the page, which it
  // re-checks every time the app opens, or a sound after its hour in the cache) gets a tiny "304 Not Modified"
  // instead of downloading it again.
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Not found');
    const ver = st.mtimeMs + ':' + st.size;
    const hit = FILES.get(full);
    const ready = f => {
      const zip = f.zip && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
      const etag = zip ? f.etag.slice(0, -1) + '-gz"' : f.etag;   // (the gzipped copy is a different file, so its own tag)
      const headers = { 'Content-Type': f.type, 'Cache-Control': file === '/index.html' ? 'no-cache' : 'public, max-age=3600', 'Vary': 'Accept-Encoding', 'ETag': etag };
      if ((req.headers['if-none-match'] || '').split(/\s*,\s*/).includes(etag)) { res.writeHead(304, headers); return res.end(); }
      // The page is ~430 KB of text: gzipped it's about a quarter of that, so it arrives (and works) much sooner on a phone.
      if (zip) {
        if (!f.gz) f.gz = zlib.gzipSync(f.body, { level: 9 });
        headers['Content-Encoding'] = 'gzip';
        res.writeHead(200, headers); return res.end(f.gz);
      }
      res.writeHead(200, headers);
      res.end(f.body);
    };
    if (hit && hit.ver === ver) return ready(hit);
    fs.readFile(full, (err2, data) => {
      if (err2) return send(res, 404, 'Not found');
      const type = TYPES[path.extname(full)] || 'application/octet-stream';
      const body = file === '/index.html' ? Buffer.from(data.toString().split('__BUILD__').join(BUILD).split('__VER__').join(BUILD.slice(0, 6))) : data;
      const f = { ver, type, body, gz: null, zip: /text|javascript|json|svg|manifest/.test(type),
        etag: '"' + crypto.createHash('sha1').update(body).digest('base64url').slice(0, 20) + '"' };
      FILES.set(full, f);
      ready(f);
    });
  });
}
const FILES = new Map();   // full path -> { ver, type, body, gz, etag, zip }

// ---------- server ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (req.method === 'GET' && url.pathname === '/api/stream') {
      const entry = getEntry(url.searchParams.get('table'));
      const p = auth(entry, url.searchParams.get('token'));
      res.writeHead(200, {
        'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store',
        Connection: 'keep-alive', 'X-Accel-Buffering': 'no',
      });
      res.write('retry: 2000\n\n');
      // sentSeq: the newest animation event this connection has been sent (see broadcast). A browser reconnecting
      // by itself says how far it got (Last-Event-ID); a brand-new connection gets the full list first.
      const lastId = Number(req.headers['last-event-id']);
      const client = { res, token: p.token, sentSeq: Number.isFinite(lastId) && lastId >= 0 && lastId <= entry.table.seq && req.headers['last-event-id'] !== '' ? lastId : null };
      entry.clients.add(client);
      p.connected++;
      broadcast(entry);
      req.on('close', () => {
        entry.clients.delete(client);
        const still = entry.table.players.find(x => x.token === client.token);
        if (still) still.connected = Math.max(0, still.connected - 1);
        broadcast(entry);
      });
      return;
    }
    if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
      const fn = api[url.pathname.slice(5)];
      if (!fn) return send(res, 404, { error: 'Not found' });
      const body = await readJson(req);
      return send(res, 200, await fn(body));
    }
    if (req.method === 'GET' && url.pathname === '/healthz') return send(res, 200, 'ok');
    // the version this server is running: the start screen checks it so it can update before you sit down
    if (req.method === 'GET' && url.pathname === '/api/build') return send(res, 200, { build: BUILD });
    if (req.method === 'GET' && url.pathname === '/api/history') {
      // hand history for one player: the list of hands, or one hand (?no=) to replay
      const entry = getEntry(url.searchParams.get('table'));
      const p = auth(entry, url.searchParams.get('token'));
      const no = url.searchParams.get('no');
      return send(res, 200, no ? { hand: entry.table.historyHand(p.id, Number(no)) } : { hands: entry.table.historyList(p.id) });
    }
    if (req.method === 'GET') return serveStatic(req, res, url.pathname);
    send(res, 405, 'Method not allowed');
  } catch (e) {
    if (!res.headersSent) send(res, e.status || 400, { error: e.message });
  }
});

server.listen(PORT, () => console.log(`Poker server running on http://localhost:${PORT}`));
