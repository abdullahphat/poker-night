'use strict';
// Poker server — no dependencies, just Node.js 18+.
// Players get live updates over Server-Sent Events and send actions with POST.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Table, money, ANIM } = require('./game');

const PORT = process.env.PORT || 3000;
const FIRST_HAND_DELAY_MS = 3000;     // once a second player sits down, deal after a short beat
const HAND_PAUSE_MS = 1000;           // next hand starts 1 s after the win animation finishes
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
function broadcast(entry) {
  entry.lastActive = Date.now();
  for (const c of entry.clients) {
    const p = entry.table.players.find(x => x.token === c.token);
    const payload = p ? entry.table.view(p.id) : { gone: true };
    c.res.write(`data: ${JSON.stringify(payload)}\n\n`);
  }
  scheduleNextHand(entry);
}

function scheduleNextHand(entry) {
  const t = entry.table;
  // Hands deal automatically whenever at least two players are sat in with chips.
  if (t.handActive() || entry.nextHandTimer) return;
  if (t.eligible().length < 2) return;
  // Normally every phone reports when it has finished animating the hand ('idle') and the next hand is dealt
  // 1 s after the last one. This timer is only the backstop, counted from when the hand actually ended
  // (so a rebuy or someone sitting in long after a hand doesn't wait out the old animation time again).
  let delay = t.hand
    ? Math.max(400, (t.handEndedAt || Date.now()) + t.animMs + HAND_PAUSE_MS - Date.now())
    : FIRST_HAND_DELAY_MS;
  // someone just got stacked: hold the next hand while they pick their revenge
  if (t.revengePending()) delay = Math.max(delay, t.revengeHold() - Date.now() + 200);
  startNextHandIn(entry, delay);
}

// A phone has finished showing hand `no`. Once every connected player's phone has, deal 1 s later.
function markIdle(entry, token, no) {
  const t = entry.table;
  if (!t.hand || t.hand.no !== no || t.handActive()) return;
  if (entry.idleFor !== no) { entry.idleFor = no; entry.idle = new Set(); }
  entry.idle.add(token);
  const waiting = t.players.filter(p => p.connected > 0 && !entry.idle.has(p.token));
  if (t.revengePending() || Date.now() < (entry.revengeUntil || 0)) return;   // revenge picker open / playing
  if (!waiting.length && entry.nextHandTimer && entry.nextHandAt - Date.now() > HAND_PAUSE_MS) startNextHandIn(entry, HAND_PAUSE_MS);
}

function startNextHandIn(entry, delay) {
  const t = entry.table;
  clearTimeout(entry.nextHandTimer);
  entry.nextHandAt = Date.now() + delay;
  entry.nextHandTimer = setTimeout(() => {
    entry.nextHandTimer = null;
    if (t.canStartHand()) { t.startHand(); broadcast(entry); }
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
    // Amounts arrive in pence: 1 = £0.01.
    const sb = int(body.smallBlind, 'Small blind', 1, 1e6, money);
    const bb = int(body.bigBlind, 'Big blind', sb, 2e6, money);
    const buyIn = int(body.buyIn, 'Buy-in', bb * 10, bb * 1000, money);
    const turnSeconds = int(body.turnSeconds || 30, 'Turn timer', 10, 120);
    const id = code();
    const table = new Table({ id, smallBlind: sb, bigBlind: bb, buyIn, turnSeconds, sevenTwo: !!body.sevenTwo });
    const entry = { table, clients: new Set(), lastActive: Date.now(), nextHandTimer: null };
    tables.set(id, entry);
    const token = crypto.randomBytes(16).toString('hex');
    table.addPlayer(cleanName(body.name), token);
    return { tableId: id, token };
  },

  async join(body) {
    const entry = getEntry(body.tableId);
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
    return { tableId: t.id, sb: t.sb, bb: t.bb, buyIn: t.buyIn, players: t.players.length, full: t.players.length >= 9, sevenTwo: t.sevenTwo };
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
      case 'rebuy': t.rebuy(p.id); break;
      case 'leave': t.removePlayer(p.id); break;
      case 'show':
        t.showCards(p.id);
        // give everyone a moment to see the cards before the next hand is dealt
        if (entry.nextHandTimer) startNextHandIn(entry, Math.max(entry.nextHandAt - Date.now(), t.animMs + 1200));
        break;
      case 'emote': t.emote(p.id, String(body.emote || '')); break;
      case 'rabbit':
        t.rabbit(p.id);
        if (entry.nextHandTimer) startNextHandIn(entry, Math.max(entry.nextHandAt - Date.now(), t.animMs + 1500));
        break;
      case 'say': t.say(p.id, body.text); break;
      case 'revenge': {
        const played = t.revenge(p.id, String(body.kind || ''));
        if (played) entry.revengeUntil = Date.now() + ANIM.revenge;
        // the revenge plays for ~4 s, then the game carries on (or straight away if they skipped)
        if (entry.nextHandTimer && !t.revengePending()) {
          startNextHandIn(entry, Math.max(HAND_PAUSE_MS, (entry.revengeUntil || 0) - Date.now() + 400));
        }
        break;
      }
      case 'idle':
        // a stacked player's phone is done with the hand and showing the picker: start their full pick window
        // now (not from when the server finished the hand), and hold the next hand for it
        if (t.revengeSeen(p.id)) {
          if (entry.nextHandTimer && t.revengePending()) startNextHandIn(entry, Math.max(entry.nextHandAt - Date.now(), t.revengeHold() - Date.now() + 200));
          markIdle(entry, p.token, Number(body.no));
          break;
        }
        markIdle(entry, p.token, Number(body.no)); return { ok: true };
      case 'peeled':
        // everyone still in the hand has turned the river over: no need to wait out the peel time limit
        // ...but never cut short the revenge picker or a revenge that's playing
        if (t.peeled(p.id) && entry.nextHandTimer && t.hand.afterPeelMs != null && !t.revengePending()) {
          startNextHandIn(entry, Math.max((entry.revengeUntil || 0) - Date.now() + 400,
            Math.min(entry.nextHandAt - Date.now(), t.hand.afterPeelMs + HAND_PAUSE_MS)));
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
  fs.readFile(full, (err, data) => {
    if (err) return send(res, 404, 'Not found');
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(full)] || 'application/octet-stream',
      'Cache-Control': file === '/index.html' ? 'no-cache' : 'public, max-age=3600' });
    res.end(data);
  });
}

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
      const client = { res, token: p.token };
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
    if (req.method === 'GET') return serveStatic(req, res, url.pathname);
    send(res, 405, 'Method not allowed');
  } catch (e) {
    if (!res.headersSent) send(res, e.status || 400, { error: e.message });
  }
});

server.listen(PORT, () => console.log(`Poker server running on http://localhost:${PORT}`));
