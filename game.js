'use strict';
// No-limit Texas Hold'em engine. The server owns all game state; clients only
// ever receive a per-player view (see Table.view) so nobody can see hidden cards.
const crypto = require('crypto');

const RANKS = '23456789TJQKA';
const SUITS = 'shdc';
const HAND_NAMES = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight',
  'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
const RANK_WORDS = { 2: 'Twos', 3: 'Threes', 4: 'Fours', 5: 'Fives', 6: 'Sixes', 7: 'Sevens',
  8: 'Eights', 9: 'Nines', 10: 'Tens', 11: 'Jacks', 12: 'Queens', 13: 'Kings', 14: 'Aces' };
const RANK_ONE = { 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight',
  9: 'Nine', 10: 'Ten', 11: 'Jack', 12: 'Queen', 13: 'King', 14: 'Ace' };

// Cryptographically secure Fisher–Yates shuffle.
function newDeck() {
  const d = [];
  for (const r of RANKS) for (const s of SUITS) d.push(r + s);
  for (let i = d.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

// Rank exactly five cards. Returns [category, tiebreakers...]; higher compares better.
function rank5(cards) {
  const vals = cards.map(c => RANKS.indexOf(c[0]) + 2).sort((a, b) => b - a);
  const flush = cards.every(c => c[1] === cards[0][1]);
  let straightHigh = 0;
  if (new Set(vals).size === 5) {
    if (vals[0] - vals[4] === 4) straightHigh = vals[0];
    else if (vals[0] === 14 && vals[1] === 5) straightHigh = 5; // wheel A-2-3-4-5
  }
  const counts = {};
  for (const v of vals) counts[v] = (counts[v] || 0) + 1;
  const groups = Object.entries(counts).map(([v, c]) => [c, +v])
    .sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const ordered = groups.map(g => g[1]);
  if (straightHigh && flush) return [8, straightHigh];
  if (groups[0][0] === 4) return [7, ...ordered];
  if (groups[0][0] === 3 && groups[1][0] === 2) return [6, ...ordered];
  if (flush) return [5, ...vals];
  if (straightHigh) return [4, straightHigh];
  if (groups[0][0] === 3) return [3, ...ordered];
  if (groups[0][0] === 2 && groups[1][0] === 2) return [2, ...ordered];
  if (groups[0][0] === 2) return [1, ...ordered];
  return [0, ...vals];
}

function compareRanks(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d) return d;
  }
  return 0;
}

function describe(rank) {
  const [cat, a, b] = rank;
  switch (cat) {
    case 8: return a === 14 ? 'Royal flush' : `Straight flush, ${RANK_ONE[a]} high`;
    case 7: return `Four ${RANK_WORDS[a]}`;
    case 6: return `Full house, ${RANK_WORDS[a]} full of ${RANK_WORDS[b]}`;
    case 5: return `Flush, ${RANK_ONE[a]} high`;
    case 4: return `Straight, ${RANK_ONE[a]} high`;
    case 3: return `Three ${RANK_WORDS[a]}`;
    case 2: return `Two pair, ${RANK_WORDS[a]} and ${RANK_WORDS[b]}`;
    case 1: return `Pair of ${RANK_WORDS[a]}`;
    default: return `${RANK_ONE[a]} high`;
  }
}

// Best five-card hand from 5–7 cards.
function bestHand(cards) {
  let best = null, bestCards = null;
  const n = cards.length, combo = [];
  (function rec(start) {
    if (combo.length === 5) {
      const h = combo.map(i => cards[i]);
      const r = rank5(h);
      if (!best || compareRanks(r, best) > 0) { best = r; bestCards = h; }
      return;
    }
    for (let i = start; i < n; i++) { combo.push(i); rec(i + 1); combo.pop(); }
  })(0);
  return { rank: best, cards: bestCards, name: describe(best), category: HAND_NAMES[best[0]] };
}

// ---------- fast 7-card evaluator + all-in equity ----------
// Cards become ints (rank 2..14, suit 0..3). eval7 returns a single number; bigger is better.
const SUIT_IX = { s: 0, h: 1, d: 2, c: 3 };
const toInt = c => (RANKS.indexOf(c[0]) + 2) * 4 + SUIT_IX[c[1]];
function eval7(cards) {          // cards: array of ints (5-7)
  const rc = new Array(15).fill(0), sc = [0, 0, 0, 0], sm = [0, 0, 0, 0];
  let mask = 0;
  for (const c of cards) { const r = c >> 2, su = c & 3; rc[r]++; sc[su]++; sm[su] |= 1 << r; mask |= 1 << r; }
  const straightHigh = m => {
    if (m & (1 << 14)) m |= 2;                       // ace plays low in the wheel
    for (let r = 14; r >= 5; r--) if (((m >> (r - 4)) & 31) === 31) return r;
    return 0;
  };
  const pack = (cat, ks) => { let v = cat; for (let i = 0; i < 5; i++) v = v * 16 + (ks[i] || 0); return v; };
  for (let su = 0; su < 4; su++) if (sc[su] >= 5) {
    const sf = straightHigh(sm[su]);
    if (sf) return pack(8, [sf]);
    const ks = []; for (let r = 14; r >= 2 && ks.length < 5; r--) if (sm[su] & (1 << r)) ks.push(r);
    var flush = pack(5, ks);
  }
  const quads = [], trips = [], pairs = [], singles = [];
  for (let r = 14; r >= 2; r--) {
    if (rc[r] === 4) quads.push(r); else if (rc[r] === 3) trips.push(r); else if (rc[r] === 2) pairs.push(r); else if (rc[r] === 1) singles.push(r);
  }
  if (quads.length) { const k = [...trips, ...pairs, ...singles].sort((a, b) => b - a)[0]; return pack(7, [quads[0], k]); }
  if (trips.length && (trips.length > 1 || pairs.length)) {
    const pr = Math.max(trips[1] || 0, pairs[0] || 0);
    return pack(6, [trips[0], pr]);
  }
  if (flush) return flush;
  const st = straightHigh(mask);
  if (st) return pack(4, [st]);
  if (trips.length) return pack(3, [trips[0], ...singles.slice(0, 2)]);
  if (pairs.length >= 2) { const k = [...pairs.slice(2), ...singles].sort((a, b) => b - a)[0]; return pack(2, [pairs[0], pairs[1], k]); }
  if (pairs.length) return pack(1, [pairs[0], ...singles.slice(0, 3)]);
  return pack(0, singles.slice(0, 5));
}

// Each player's chance (in %) of winning the pot from here; ties are shared. Exact when 1-2 cards are to come,
// a quick simulation when more are.
function equity(holes, board) {
  const ids = Object.keys(holes);
  const used = new Set([...board, ...ids.flatMap(id => holes[id])]);
  const deck = [];
  for (const r of RANKS) for (const su of SUITS) if (!used.has(r + su)) deck.push(toInt(r + su));
  const B = board.map(toInt), H = ids.map(id => holes[id].map(toInt));
  const win = ids.map(() => 0);
  const need = 5 - B.length;
  let total = 0;
  const score = extra => {
    const full = B.concat(extra);
    let best = -1, who = [];
    for (let i = 0; i < ids.length; i++) {
      const v = eval7(H[i].concat(full));
      if (v > best) { best = v; who = [i]; } else if (v === best) who.push(i);
    }
    for (const i of who) win[i] += 1 / who.length;
    total++;
  };
  if (need === 0) score([]);
  else if (need === 1) for (const a of deck) score([a]);
  else if (need === 2) for (let i = 0; i < deck.length; i++) for (let j = i + 1; j < deck.length; j++) score([deck[i], deck[j]]);
  else {
    const n = 6000, d = deck.slice();
    for (let k = 0; k < n; k++) {
      for (let i = 0; i < need; i++) { const j = i + crypto.randomInt(d.length - i); [d[i], d[j]] = [d[j], d[i]]; }
      score(d.slice(0, need));
    }
  }
  const out = {};
  ids.forEach((id, i) => { out[id] = Math.round((win[i] / total) * 1000) / 10; });
  return out;
}

const MAX_SEATS = 9;

// All amounts are whole pence. money(150) -> "£1.50", money(2500) -> "£25".
function money(p) {
  const neg = p < 0; p = Math.abs(p);
  const pounds = Math.floor(p / 100), pence = p % 100;
  const s = '£' + pounds.toLocaleString('en-GB') + (pence ? '.' + String(pence).padStart(2, '0') : '');
  return neg ? '-' + s : s;
}

// Rough length of each client animation (ms). The server adds these to turn
// timers and the between-hands pause so nobody is rushed while animations play.
// How long each event takes to play on the phone (ms). The bots wait exactly this long before they start
// "thinking", so these match the phone's real animations (measured): any extra is dead time at the table.
const ANIM = { start: 480, blind: 190, dealBase: 650, fold: 280, check: 330, chips: 450, allin: 545,
  collect: 550, flop: 1550, street: 800, runoutPause: 350, reveal: 450, refund: 500, win: 700, showdown: 2300, show: 1100, rabbit: 1750, bounty: 2600, peel: 5500,
  squid: 2900, level: 0, out: 400, ante: 650, final3: 500, podium: 300, revenge: 4300, revengePick: 12000, revengeWait: 30000, revengeKeep: 120000,
  closeGap: 100 };   // after the action that closes a betting round, the next thing starts this soon (it may overlap)

// "Normal" speed (the table setting; "Turbo" is ANIM above): every movement 40% slower, the moments of rest the
// same, and the chips rest 0.1 s after every move (so the flop comes 0.1 s after the bets land in the middle).
const NORMAL_PACE = 1.4;   // (dealing the hole cards is the same speed in both)
const ANIM_NORMAL = { ...ANIM, start: 680, blind: 265, dealBase: 650, fold: 400, check: 460, chips: 690, allin: 850, collect: 880,
  flop: 1960, street: 1010, reveal: 500, refund: 650, win: 860, showdown: 2480, ante: 920, rabbit: 2300, out: 300 };
const SPEEDS = ['turbo', 'normal'];
// Hand history: the moves of each hand, kept per table so anyone can replay them. Only what everyone at the table
// saw goes in (hidden hole cards never do); your own cards are added when you ask for your history.
const HISTORY_EVENTS = new Set(['start', 'ante', 'blind', 'deal', 'act', 'collect', 'board', 'refund', 'reveal', 'win', 'show', 'bounty', 'squid']);
const HISTORY_KEEP = 100;

// Tournament: everyone starts with 10,000 chips; the big blind goes up every 90 seconds through these levels
// (small blind = half), then stays at the last one. Last player with chips wins.
const TOURNEY_BBS = [100, 150, 200, 300, 400, 600, 800, 1000, 1200, 1600, 2000, 3000, 4000, 6000, 8000, 10000, 12000, 16000];
const TOURNEY_LEVEL_MS = +process.env.TOURNEY_LEVEL_MS || 90e3;   // (the env setting is only for testing)
const TOURNEY_STACK = 10000;

// Revenge for a player who loses all their chips in a hand: one of these, aimed at whoever stacked them.
const SEVEN_TWO_BB = 5;   // the 7-2 bounty each player pays, in big blinds
const REVENGES = { poo: 'throws poo at', gun: 'empties a revolver at', hose: 'hoses down', knife: 'stabs', bin: 'dumps a bin of rotten fruit on', slap: 'slaps', smoke: 'blows smoke at' };

// End-of-hand emotes (key -> emoji). One per player per hand.
const THROWABLES = ['banana', 'cash', 'horseshoe', 'beer', 'fish'];
const EMOTES = { confused: '😕', angry: '😡', laughing: '😂', freezing: '🥶', fire: '🔥', exploding: '🤯', fighting: '🥊',
  middlefinger: '🖕', vomit: '🤮', shock: '😲', thinking: '🤔',
  nicehand: '👏', gg: '🤝', thanks: '🙏', sorry: '😬', ggs: 'GG', heart: '❤️', kiss: '😘', phew: '😮‍💨' };

class Table {
  constructor({ id, smallBlind, bigBlind, buyIn, turnSeconds = 30, showEquity = true, sevenTwo = false, squid = false, tournament = false, speed = 'turbo', dev = false }) {
    this.id = id;
    // Developer table: you against one AI that only ever checks or calls, both topped back up every hand, and you
    // can pick everyone's cards and the board (this.rig) to set up whatever you want to see.
    this.dev = !!dev;
    this.rig = null;
    this.speed = SPEEDS.includes(speed) ? speed : 'turbo';   // animation pace: 'turbo' or 'normal' (20% slower)
    this.sb = smallBlind;
    this.bb = bigBlind;
    this.buyIn = buyIn;
    // tournament: fixed starting stacks, rising blinds, no rebuys; players are knocked out until one is left.
    // startedAt: when the first hand was dealt (moved forward while the clock is paused);
    // out: everyone knocked out so far, with their finishing place; podium: 1st, 2nd, 3rd once it's over.
    this.tourney = null;
    if (tournament) {
      this.tourney = { level: 0, startedAt: 0, pausedAt: 0, entrants: 0, out: [], over: false, podium: null, fast: false };
      this.sb = TOURNEY_BBS[0] / 2; this.bb = TOURNEY_BBS[0]; this.buyIn = TOURNEY_STACK;
    }
    this.turnSeconds = turnSeconds;
    this.showEquity = showEquity;
    this.squid = !!squid;           // squid game: win 3+ hands in a row and everyone pays you 1, 2, 4, 8… BB
    this.sevenTwo = !!sevenTwo;     // 7-2 game: winning a hand with 7-2 collects a 5 BB bounty from everyone dealt in
    this.players = [];      // seated players
    this.hand = null;       // current hand, null between hands
    this.dealerSeat = -1;
    this.handNo = 0;
    this.started = false;   // host has dealt the first hand
    this.log = [];
    this.lastResult = null;
    this.onHandEnd = () => {};
    this.departed = [];     // results of players who have left
    this.emotes = [];       // recent emotes, shown on every phone straight away
    this.emoteSeq = 0;
    this.throws = [];       // recent throwables (banana, cash, ...), played on every phone straight away
    this.throwSeq = 0;
    this.revenges = {};   // loser id -> { by, hand, until, seen } : a revenge they're still owed
    this.chat = [];         // recent chat messages
    this.chatSeq = 0;
    this.events = [];       // public, ordered list of things that happened (drives animations)
    this.seq = 0;
    this.animMs = 0;        // animation time queued by the current action
  }

  // amounts in the log and on seat tags: pounds, or plain chip counts in a tournament
  fmt(x) { return this.tourney ? Math.round(x).toLocaleString('en-GB') : money(x); }

  // ---------- hand history ----------
  archiveHand(h) {
    this.history = this.history || [];
    this.history.push({ no: h.no, at: h.at, sb: this.sb, bb: this.bb, dealerId: h.dealerId, names: h.names, order: h.order,
      cards: Object.fromEntries(h.order.map(id => [id, (h.ps[id] && h.ps[id].cards || []).slice()])), log: h.log, tourney: !!this.tourney });
    if (this.history.length > HISTORY_KEEP) this.history.splice(0, this.history.length - HISTORY_KEEP);
  }
  // the hands finished so far, oldest first (the one just played counts once it's over)
  playedHands() {
    const list = (this.history || []).slice();
    const h = this.hand;
    if (h && h.log && h.street === 'done') list.push({ no: h.no, at: h.at, sb: this.sb, bb: this.bb, dealerId: h.dealerId, names: h.names, order: h.order,
      cards: Object.fromEntries(h.order.map(id => [id, (h.ps[id] && h.ps[id].cards || []).slice()])), log: h.log, tourney: !!this.tourney });
    return list;
  }
  // a short line per hand for the history list: who won what, and how you did
  historyList(viewerId) {
    return this.playedHands().map(x => {
      const start = x.log.find(e => e.t === 'start'), win = x.log.filter(e => e.t === 'win').pop();
      let end = null;
      for (const e of x.log) if (e.stacks) end = { ...(end || {}), ...e.stacks }; else if (e.id && e.stack != null) end = { ...(end || {}), [e.id]: e.stack };
      const inIt = !!(start && start.stacks && viewerId in start.stacks);
      return { no: x.no, at: x.at,
        winners: win ? win.result.winners.map(w => ({ name: w.name || x.names[w.id] || '', amount: w.amount })) : [],
        mine: inIt ? x.cards[viewerId] || [] : null,
        net: inIt && end && viewerId in end ? end[viewerId] - start.stacks[viewerId] : null };
    });
  }
  // one hand to replay: the public moves, plus your own cards if you were dealt in
  historyHand(viewerId, no) {
    const x = this.playedHands().find(y => y.no === no);
    if (!x) throw new Error('That hand is no longer in the history');
    return { no: x.no, at: x.at, sb: x.sb, bb: x.bb, dealerId: x.dealerId, names: x.names, order: x.order, tourney: x.tourney,
      mine: x.order.includes(viewerId) ? x.cards[viewerId] : null, log: x.log };
  }

  // the animation budgets for this table's speed
  get A() { return this.speed === 'normal' ? ANIM_NORMAL : ANIM; }
  setSpeed(speed) {
    if (!SPEEDS.includes(speed)) throw new Error('Unknown speed');
    this.speed = speed;
    this.addLog(`Speed: ${speed === 'normal' ? 'Normal' : 'Turbo'}`);
  }

  emit(t, data, ms = 0) {
    this.events.push({ seq: ++this.seq, t, ...data });
    if (this.hand && this.hand.log && HISTORY_EVENTS.has(t)) this.hand.log.push(JSON.parse(JSON.stringify({ t, ...data })));
    // the betting of the current hand, street by street (the AI reads this to estimate everyone's range)
    if ((t === 'act' || t === 'blind') && this.hand) (this.hand.actions = this.hand.actions || []).push({ street: this.hand.street, t, ...data });
    if (this.events.length > 300) this.events.splice(0, this.events.length - 300);
    this.animMs += ms;
    // when everything queued so far will have finished playing on the phones (events play one after another)
    this.animEndAt = Math.max(this.animEndAt || 0, Date.now()) + ms;
  }
  // an event turned out shorter than budgeted (it overlaps what comes next)
  trimAnim(ms) { this.animMs -= ms; if (this.animEndAt) this.animEndAt -= ms; }

  // ---------- seating ----------
  addPlayer(name, token) {
    if (this.players.length >= MAX_SEATS) throw new Error('Table is full');
    const taken = new Set(this.players.map(p => p.seat));
    let seat = 0;
    while (taken.has(seat)) seat++;
    const p = {
      id: crypto.randomBytes(6).toString('hex'), token, name, seat,
      stack: this.buyIn, bought: this.buyIn, sittingOut: false,
      leaving: false, connected: 0, isHost: this.players.length === 0,
    };
    this.players.push(p);
    this.addLog(`${name} sat down with ${this.fmt(this.buyIn)}`);
    return p;
  }

  player(id) { return this.players.find(p => p.id === id); }

  // An AI opponent: a normal seat that the server plays for (see bot.js). Always "connected".
  addBot(name, persona) {
    const p = this.addPlayer(name, 'bot:' + crypto.randomBytes(8).toString('hex'));
    p.bot = true;
    p.connected = 1;
    p.persona = persona;
    return p;
  }

  removePlayer(id) {
    const p = this.player(id);
    if (!p) return;
    this.animMs = 0;
    const hp = this.hand && this.hand.ps[id];
    if (hp && !hp.folded && this.hand.street !== 'done') {
      p.leaving = true;
      if (this.hand.toAct === id) this.act(id, 'fold');
      else this.foldOutOfTurn(id);
    } else {
      this.dropPlayer(p);
    }
  }

  dropPlayer(p) {
    if (this.tourney && this.tourney.startedAt && !this.tourney.over && !p.out) {
      this.knockOut([p]);
      this.players = this.players.filter(x => x !== p);
      this.tourneyCheckEnd();
    }
    this.players = this.players.filter(x => x !== p);
    // keep their result so the results table still adds up for settling up
    this.departed.push({ name: p.name, bought: p.bought, stack: p.stack, net: p.stack - p.bought });
    this.addLog(`${p.name} left the table`);
    if (p.isHost && this.players.length) (this.players.find(x => !x.bot) || this.players[0]).isHost = true;
  }

  setSittingOut(id, value) {
    const p = this.player(id);
    if (p) p.sittingOut = !!value;
  }

  // Straddle stays on (every time you're next after the big blind) until you turn it off.
  setStraddle(id, value) {
    const p = this.player(id);
    if (p) p.straddle = !!value;
  }

  // Rebuy: add up to 100 big blinds, any time you're not still playing a hand,
  // but never more than takes you level with the chip leader (the biggest stack among the others,
  // counting chips they have in the pot this hand).
  rebuyMax(id) {
    const p = this.player(id);
    if (!p || this.tourney) return 0;
    const full = this.bb * 100;
    const live = this.handActive();
    const others = this.players.filter(o => o !== p).map(o => {
      const hp = this.hand && this.hand.ps[o.id];
      return o.stack + (live && hp && !hp.folded ? hp.total : 0);
    });
    if (!others.length) return full;               // alone at the table: normal 100 BB
    const leader = Math.max(...others);
    if (leader <= 0) return full;                  // nobody has any chips (the winner left): anyone can rebuy
    return Math.max(0, Math.min(full, leader - p.stack));
  }
  // The chip leader's stack: the biggest stack among the other players, counting chips they have in this hand's pot.
  leaderStack(id) {
    const live = this.handActive();
    const others = this.players.filter(o => o.id !== id).map(o => {
      const hp = this.hand && this.hand.ps[o.id];
      return o.stack + (live && hp && !hp.folded ? hp.total : 0);
    });
    return others.length ? Math.max(...others) : 0;
  }

  // Rebuys:
  //   'top'    (default) a top-up: up to 100 BB, but never past the chip leader's stack
  //   '100'    when you're bust: a fresh 100 BB
  //   'leader' when you're bust: match the chip leader's stack
  rebuy(id, mode = 'top') {
    const p = this.player(id);
    if (!p) throw new Error('Not at this table');
    if (this.tourney) throw new Error("There are no rebuys in a tournament");
    const hp = this.hand && this.hand.ps[id];
    if (hp && !hp.folded && this.hand.street !== 'done') throw new Error('You can rebuy once this hand is over (or after you fold)');
    let add;
    if (mode === '100' || mode === 'leader') {
      if (p.stack > 0) throw new Error('That rebuy is for when you have no chips left');
      add = mode === '100' ? this.bb * 100 : this.leaderStack(id);
      if (add <= 0) throw new Error('Nobody has any chips to match');
    } else {
      add = this.rebuyMax(id);
      if (add <= 0) throw new Error("You can't top up past the chip leader's stack");
    }
    p.stack += add;
    p.bought += add;
    p.sittingOut = false;
    this.addLog(`${p.name} rebought for ${this.fmt(add)}`);
    return add;
  }

  // After a hand ends, a player may turn their cards face up for everyone (until the next hand starts).
  // `card`: show just that one (the other stays face down, '??'); leave it out to show both.
  // Only once the hand is over; a second call can turn the other card up too.
  showCards(id, card) {
    const h = this.hand, p = this.player(id);
    if (!p || !h || h.street !== 'done' || !h.ps[id]) throw new Error('You can show your cards when a hand ends');
    h.shownAfter = h.shownAfter || {};
    if (h.results && h.results.shown[id]) throw new Error('Your cards are already face up');
    const all = h.ps[id].cards, prev = h.shownAfter[id] || all.map(() => '??');
    if (card && !all.includes(card)) throw new Error("That isn't one of your cards");
    const next = all.map((c, i) => (!card || c === card || prev[i] === c ? c : '??'));
    if (next.every((c, i) => c === prev[i])) throw new Error(card ? 'That card is already face up' : 'Your cards are already face up');
    h.shownAfter[id] = next;
    this.addLog(`${p.name} shows ${next.filter(c => c !== '??').join(' ')}`);
    this.animMs = 0;
    this.emit('show', { id, cards: next }, this.A.show);
  }

  // Rabbit hunt: after a hand that ended before the river, show what the rest of the board would have been
  // (the real next cards from the deck, with burns, exactly as they would have been dealt).
  rabbit(id) {
    const h = this.hand, p = this.player(id);
    if (!p || !h || h.street !== 'done') throw new Error('You can see the rest of the board once a hand is over');
    if (h.board.length >= 5) throw new Error('The whole board was dealt');
    if (h.rabbit) throw new Error('Already showing the rest of the board');
    const deck = h.deck.slice(), cards = [];
    const deal = k => { deck.pop(); for (let i = 0; i < k; i++) cards.push(deck.pop()); };
    if (h.board.length === 0) { deal(3); deal(1); deal(1); }
    else if (h.board.length === 3) { deal(1); deal(1); }
    else deal(1);
    h.rabbit = cards;
    this.addLog(`${p.name} looked at the rest of the board: ${cards.join(' ')}`);
    this.animMs = 0;
    this.emit('rabbit', { cards, by: id }, 300 + cards.length * 340);   // quick: ~1/3 s per card
  }

  say(id, text) {
    const p = this.player(id);
    if (!p) throw new Error('Not at this table');
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (!text) throw new Error('Type a message first');
    const now = Date.now();
    if (p.lastChat && now - p.lastChat < 700) throw new Error('Slow down a little');
    p.lastChat = now;
    this.chat.push({ seq: ++this.chatSeq, id, name: p.name, text, at: now });
    if (this.chat.length > 60) this.chat.shift();
  }

  emote(id, key) {
    const p = this.player(id);
    if (!p) throw new Error('Not at this table');
    if (!EMOTES[key]) throw new Error('Unknown emote');
    this.emotes.push({ seq: ++this.emoteSeq, id, key, at: Date.now() });
    if (this.emotes.length > 20) this.emotes.shift();
  }

  // Developer table: set the cards for the next hand (and every hand after, until changed). Any card left out
  // (null) is dealt at random. mine: your two cards; theirs: the AI's; board: flop, flop, flop, turn, river.
  setRig(id, rig) {
    if (!this.dev) throw new Error('Only on a developer table');
    if (!rig) { this.rig = null; return; }
    const ok = c => c === null || (typeof c === 'string' && /^[2-9TJQKA][shdc]$/.test(c));
    const mine = [0, 1].map(i => (rig.mine || [])[i] || null), theirs = [0, 1].map(i => (rig.theirs || [])[i] || null);
    const board = [0, 1, 2, 3, 4].map(i => (rig.board || [])[i] || null);
    const all = [...mine, ...theirs, ...board];
    if (!all.every(ok)) throw new Error('Bad card');
    const set = all.filter(Boolean);
    if (new Set(set).size !== set.length) throw new Error('A card can only be used once');
    this.rig = { by: id, mine, theirs, board };
  }
  // Stack the shuffled deck so the next hand deals the chosen cards (cards come off the end: hole cards round the
  // table twice, then burn + flop, burn + turn, burn + river).
  rigDeck(h, order) {
    const R = this.rig, holes = {};
    for (const id of order) holes[id] = id === R.by ? R.mine : R.theirs;
    const want = [];
    for (let r = 0; r < 2; r++) for (const id of order) want.push(holes[id][r]);
    want.push(null, R.board[0], R.board[1], R.board[2], null, R.board[3], null, R.board[4]);
    const fixed = new Set(want.filter(Boolean));
    const rest = h.deck.filter(c => !fixed.has(c));
    const seq = want.map(c => c || rest.pop());
    h.deck = [...rest, ...seq.reverse()];
  }

  // A throwable: just for fun, any time, at anyone else at the table. Never touches the game.
  throwItem(id, item, to) {
    const p = this.player(id);
    if (!p) throw new Error('Not at this table');
    if (!THROWABLES.includes(item)) throw new Error('Unknown throwable');
    if (to === id || !this.player(to)) throw new Error('Pick another player');
    const now = Date.now();
    if (p.lastThrow && now - p.lastThrow < 1200) throw new Error('Slow down a little');
    p.lastThrow = now;
    this.throws.push({ seq: ++this.throwSeq, from: id, to, item, at: now });
    if (this.throws.length > 20) this.throws.shift();
  }

  addLog(msg) {
    this.log.push(msg);
    if (this.log.length > 40) this.log.shift();
  }

  eligible() {
    return this.players.filter(p => (!p.sittingOut || this.tourney) && !p.leaving && !p.out && p.stack > 0)
      .sort((a, b) => a.seat - b.seat);
  }

  canStartHand() {
    if (this.dev && !this.handActive()) this.devRefill();
    return !this.handActive() && !(this.tourney && this.tourney.over) && this.eligible().length >= 2;
  }
  // developer table: everyone back to a full stack between hands
  devRefill() { for (const p of this.players) if (!p.leaving) { p.stack = this.buyIn; p.sittingOut = false; } }
  handActive() { return !!this.hand && this.hand.street !== 'done'; }

  // ---------- hand flow ----------
  startHand() {
    if (this.handActive()) throw new Error('A hand is already in progress');
    if (this.tourney) this.tourneyBeforeHand();
    if (this.dev) this.devRefill();
    const players = this.eligible();
    if (players.length < 2) throw new Error('Need at least two players with chips');
    this.started = true;
    this.handNo++;
    this.lastResult = null;
    this.animMs = 0;

    // Move the button to the next eligible seat.
    let di = players.findIndex(p => p.seat > this.dealerSeat);
    if (di === -1) di = 0;
    const dealer = players[di];
    this.dealerSeat = dealer.seat;
    // Action order: first seat left of the dealer ... dealer last.
    const order = [...players.slice(di + 1), ...players.slice(0, di + 1)].map(p => p.id);

    if (this.hand && this.hand.log) this.archiveHand(this.hand);
    const h = this.hand = {
      log: [], at: Date.now(), names: Object.fromEntries(players.map(p => [p.id, p.name])),
      no: this.handNo, deck: newDeck(), board: [], street: 'preflop', order,
      dealerId: dealer.id, ps: {}, currentBet: 0, minRaise: this.bb,
      needsToAct: new Set(), raiseLocked: new Set(), toAct: null, deadline: 0,
      results: null,
    };
    for (const id of order) {
      h.ps[id] = { cards: [], folded: false, allIn: false, bet: 0, total: 0, last: '' };
    }

    const n = order.length;
    const sbId = n === 2 ? dealer.id : order[0];
    const bbId = n === 2 ? order[0] : order[1];
    h.sbId = sbId; h.bbId = bbId;
    this.addLog(`— Hand #${this.handNo} —`);
    const stacks = {};
    for (const id of order) stacks[id] = this.player(id).stack;
    h.startStacks = stacks;
    // the last hand's leftovers (showdown, peel, revenge) don't count: the phones said how much of it they still
    // had to play when they reported in (the pot on its way to the winner), and that's all that's left
    this.animEndAt = Date.now() + Math.max(0, this.animCarry || 0);
    this.animCarry = 0;
    this.emit('start', { no: this.handNo, dealerId: dealer.id, order, stacks }, this.A.start);
    if (this.levelUp) { this.emit('level', this.levelUp, this.A.level); this.levelUp = null; }
    if (this.tourney) this.postAntes();
    this.postBlind(sbId, this.sb, 'SB');
    this.postBlind(bbId, this.bb, 'BB');
    h.currentBet = this.bb;
    h.minRaise = this.bb;
    // Straddle: with 3+ players, the player after the big blind may post 2 big blinds before the cards.
    // Action then starts with the player after them, and the straddler gets the last word pre-flop.
    let straddleIdx = -1;
    if (n >= 3 && this.player(order[2]).straddle) {
      straddleIdx = 2;
      this.postBlind(order[2], this.bb * 2, 'Straddle');
      const posted = h.ps[order[2]].bet;
      // a full straddle acts as the new big blind: the minimum raise is to twice the straddle
      if (posted > h.currentBet) { h.currentBet = posted; h.minRaise = posted >= this.bb * 2 ? posted : this.bb; }
      h.straddleId = order[2];
    }

    if (this.dev && this.rig) this.rigDeck(h, order);
    for (let r = 0; r < 2; r++) for (const id of order) h.ps[id].cards.push(h.deck.pop());
    // the phone deals a card every `gap` ms (closer together at a big table), each taking 0.3 s to land
    const gap = order.length >= 7 ? 95 : order.length >= 5 ? 125 : 150;   // the same at both speeds
    this.emit('deal', { no: this.handNo, order }, this.A.dealBase + gap * (2 * order.length - 1));

    for (const id of order) if (!h.ps[id].allIn) h.needsToAct.add(id);
    // Preflop: heads-up the dealer (SB) acts first; otherwise the player after the BB (or after the straddle).
    const firstIdx = n === 2 ? order.indexOf(dealer.id) : straddleIdx >= 0 ? 3 % n : 2 % n;
    this.advanceFrom(firstIdx);
  }

  // Tournament ante: everyone dealt in puts 0.1 BB straight into the pot before the blinds. It counts towards the
  // pot (and side pots) but isn't a bet, so it doesn't change what anyone has to call.
  anteAmount() { return this.tourney ? Math.max(1, Math.round(this.bb / 10)) : 0; }
  postAntes() {
    const h = this.hand, ante = this.anteAmount();
    if (!ante) return;
    const paid = {}, stacks = {};
    for (const id of h.order) {
      const p = this.player(id), hp = h.ps[id];
      const pay = Math.min(ante, p.stack);
      p.stack -= pay; hp.total += pay;
      if (p.stack === 0) hp.allIn = true;
      paid[id] = pay; stacks[id] = p.stack;
    }
    h.ante = ante;
    this.addLog(`Everyone antes ${this.fmt(ante)}`);
    this.emit('ante', { ante, paid, stacks, collected: this.potTotal() }, this.A.ante);
  }

  postBlind(id, amount, label) {
    const p = this.player(id), hp = this.hand.ps[id];
    const pay = Math.min(amount, p.stack);
    p.stack -= pay; hp.bet += pay; hp.total += pay;
    if (p.stack === 0) hp.allIn = true;
    hp.last = label;
    this.addLog(`${p.name} posts ${label} ${this.fmt(pay)}`);
    this.emit('blind', { id, label, add: pay, bet: hp.bet, stack: p.stack, allIn: hp.allIn }, this.A.blind);
  }

  // Find the next player (starting at order index i) who still needs to act.
  advanceFrom(i) {
    const h = this.hand, n = h.order.length;
    for (let k = 0; k < n; k++) {
      const id = h.order[(i + k) % n];
      const hp = h.ps[id];
      if (h.needsToAct.has(id) && !hp.folded && !hp.allIn) {
        h.toAct = id;
        // your clock starts once your phone has shown everything before your turn (the AI can be quicker than
        // the animations, so that's the running end time, not just the last move's animation)
        h.deadline = Math.max(Date.now() + this.animMs, this.animEndAt || 0) + this.turnSeconds * 1000;
        return;
      }
    }
    h.toAct = null;
    this.endStreet();
  }

  // What the player whose turn it is may do.
  legalActions(id) {
    const h = this.hand;
    if (!this.handActive() || h.toAct !== id) return null;
    const p = this.player(id), hp = h.ps[id];
    const toCall = Math.min(h.currentBet - hp.bet, p.stack);
    const maxTo = hp.bet + p.stack;
    const canRaise = !h.raiseLocked.has(id) && maxTo > h.currentBet && p.stack > (h.currentBet - hp.bet);
    const minTo = Math.min(h.currentBet + h.minRaise, maxTo);
    return {
      canCheck: toCall <= 0, toCall: Math.max(0, toCall), canRaise,
      minRaiseTo: minTo, maxRaiseTo: maxTo, currentBet: h.currentBet,
      pot: this.potTotal(), isBet: h.currentBet === 0,
    };
  }

  potTotal() {
    if (!this.hand) return 0;
    return Object.values(this.hand.ps).reduce((s, hp) => s + hp.total, 0);
  }

  act(id, type, amount) {
    const h = this.hand;
    if (!this.handActive()) throw new Error('No hand in progress');
    if (h.toAct !== id) throw new Error("It's not your turn");
    const p = this.player(id), hp = h.ps[id];
    const legal = this.legalActions(id);
    const toCall = h.currentBet - hp.bet;
    if (!this.inTimeout) this.animMs = 0;
    const betBefore = hp.bet;

    if (type === 'call' && toCall <= 0) type = 'check';
    if (type === 'allin') {
      if (!legal.canRaise) type = toCall > 0 ? 'call' : 'check';
      else { type = 'raise'; amount = legal.maxRaiseTo; }
    }

    if (type === 'fold') {
      hp.folded = true; hp.last = 'Fold';
      this.addLog(`${p.name} folds`);
      this.emit('act', { id, action: 'fold', label: 'Fold', add: 0, bet: hp.bet, stack: p.stack }, this.A.fold);
    } else if (type === 'check') {
      if (toCall > 0) throw new Error('You cannot check, there is a bet to call');
      hp.last = 'Check';
      this.addLog(`${p.name} checks`);
      this.emit('act', { id, action: 'check', label: 'Check', add: 0, bet: hp.bet, stack: p.stack }, this.A.check);
    } else if (type === 'call') {
      const pay = Math.min(toCall, p.stack);
      this.putIn(p, hp, pay);
      hp.last = hp.allIn ? 'All-in' : `Call ${this.fmt(pay)}`;
      this.addLog(`${p.name} calls ${this.fmt(pay)}${hp.allIn ? ' (all-in)' : ''}`);
      this.emit('act', { id, action: hp.allIn ? 'allin' : 'call', label: hp.last, add: pay, bet: hp.bet,
        stack: p.stack, allIn: hp.allIn }, hp.allIn ? this.A.allin : this.A.chips);
    } else if (type === 'raise') {
      if (!legal.canRaise) throw new Error('You cannot raise here');
      amount = Math.floor(Number(amount));
      if (!Number.isFinite(amount)) throw new Error('Enter an amount');
      if (amount > legal.maxRaiseTo) amount = legal.maxRaiseTo;
      if (amount < legal.minRaiseTo) throw new Error(`Minimum is ${this.fmt(legal.minRaiseTo)}`);
      const prevBet = h.currentBet;
      const raiseSize = amount - prevBet;
      this.putIn(p, hp, amount - hp.bet);
      const fullRaise = raiseSize >= h.minRaise;
      // Players who had already acted only get to re-raise after a full raise.
      const alreadyActed = h.order.filter(x => x !== id && !h.needsToAct.has(x));
      if (fullRaise) { h.minRaise = raiseSize; h.raiseLocked.clear(); }
      else for (const x of alreadyActed) h.raiseLocked.add(x);
      h.currentBet = amount;
      h.needsToAct = new Set(h.order.filter(x => x !== id && !h.ps[x].folded && !h.ps[x].allIn));
      const verb = prevBet === 0 ? 'bets' : 'raises to';
      hp.last = hp.allIn ? 'All-in' : `${prevBet === 0 ? 'Bet' : 'Raise'} ${this.fmt(amount)}`;
      this.addLog(`${p.name} ${verb} ${this.fmt(amount)}${hp.allIn ? ' (all-in)' : ''}`);
      this.emit('act', { id, action: hp.allIn ? 'allin' : (prevBet === 0 ? 'bet' : 'raise'), label: hp.last,
        add: hp.bet - betBefore, bet: hp.bet, stack: p.stack, allIn: hp.allIn }, hp.allIn ? this.A.allin : this.A.chips);
    } else {
      throw new Error('Unknown action');
    }

    h.needsToAct.delete(id);
    if (this.checkUncontested()) return;
    this.advanceFrom(h.order.indexOf(id) + 1);
  }

  putIn(p, hp, pay) {
    p.stack -= pay; hp.bet += pay; hp.total += pay;
    if (p.stack === 0) hp.allIn = true;
  }

  foldOutOfTurn(id) {
    const h = this.hand, hp = h.ps[id];
    hp.folded = true; hp.last = 'Fold';
    h.needsToAct.delete(id);
    this.addLog(`${this.player(id).name} folds`);
    this.emit('act', { id, action: 'fold', label: 'Fold', add: 0, bet: hp.bet, stack: this.player(id).stack }, this.A.fold);
    this.checkUncontested();
  }

  checkUncontested() {
    const h = this.hand;
    const live = h.order.filter(id => !h.ps[id].folded);
    if (live.length === 1) { this.finish(live); return true; }
    return false;
  }

  // Called on timeout: check if free, otherwise fold, then sit the player out.
  timeout() {
    const h = this.hand;
    if (!this.handActive() || !h.toAct || Date.now() < h.deadline) return false;
    const id = h.toAct, p = this.player(id);
    const legal = this.legalActions(id);
    this.addLog(`${p.name} ran out of time`);
    p.sittingOut = true;
    this.animMs = 0;
    this.inTimeout = true;
    try { this.act(id, legal.canCheck ? 'check' : 'fold'); } finally { this.inTimeout = false; }
    return true;
  }

  endStreet() {
    const h = this.hand;
    // Betting is closed: hand back any part of the top bet nobody could match (e.g. the others are
    // all-in for less) now, before the chips go to the middle and the board is run out.
    // the move that closed the round overlaps whatever comes next: a check's little beat (0.1 s, not 0.33 s); a
    // call's chips fly straight into the pot while the next street is dealt (0.15 s, not 0.45 s)
    const last = this.events[this.events.length - 1];
    if (last && last.t === 'act' && !last.closing) {
      if (last.action === 'check') { last.closing = true; this.trimAnim(this.A.check - this.A.closeGap); }
      else if ((last.action === 'call' || last.action === 'allin') && this.speed !== 'normal') { last.closing = true; this.trimAnim((last.action === 'allin' ? this.A.allin : this.A.chips) - 150); }
    }
    this.returnUncalled();
    // a refund plays alongside the bets going in, so it adds no time of its own
    const lastEv = this.events[this.events.length - 1];
    if (lastEv && lastEv.t === 'refund' && h.order.some(id => h.ps[id].bet > 0)) this.trimAnim(this.A.refund);
    if (h.order.some(id => h.ps[id].bet > 0)) this.emit('collect', { collected: this.potTotal() }, this.A.collect);
    for (const id of h.order) {
      const hp = h.ps[id];
      hp.bet = 0;
      if (!hp.folded && !hp.allIn) hp.last = '';
    }
    h.currentBet = 0; h.minRaise = this.bb; h.raiseLocked.clear();
    if (h.street === 'river') return this.finish(h.order.filter(id => !h.ps[id].folded));
    if (!h.allInRunout && h.order.filter(id => !h.ps[id].folded && !h.ps[id].allIn).length <= 1) {
      h.allInRunout = true;
      this.revealLive();
    }

    const deal = k => { h.deck.pop(); for (let i = 0; i < k; i++) h.board.push(h.deck.pop()); };
    if (h.street === 'preflop') { deal(3); h.street = 'flop'; }
    else if (h.street === 'flop') { deal(1); h.street = 'turn'; }
    else if (h.street === 'turn') {
      // Peel the river only if it can still change something: nobody is drawing dead (0%) going into it.
      h.riverMatters = !!h.liveCards && !Object.values(equity(h.liveCards, h.board)).some(v => v === 0);
      deal(1); h.street = 'river';
    }
    this.addLog(`${h.street[0].toUpperCase() + h.street.slice(1)}: ${h.board.join(' ')}`);
    const peel = !!h.allInRunout && h.street === 'river' && !!h.riverMatters;
    this.emit('board', { street: h.street, cards: [...h.board], runout: !!h.allInRunout, peel,
      equity: this.showEquity && h.allInRunout && h.liveCards ? equity(h.liveCards, h.board) : null },
      (h.street === 'flop' ? this.A.flop : this.A.street) + (h.allInRunout ? this.A.runoutPause : 0) + (peel ? this.A.peel : 0));
    if (peel) { h.peelPending = true; h.peeled = new Set(); h.animAtPeel = this.animMs; }

    const canAct = h.order.filter(id => !h.ps[id].folded && !h.ps[id].allIn);
    if (canAct.length <= 1) {
      // Everyone (or all but one) is all-in: no more betting. Turn the hands face up, run the board out.
      if (!h.allInRunout) {
        h.allInRunout = true;
        this.revealLive();
      }
      return this.endStreet();
    }
    h.needsToAct = new Set(canAct);
    this.advanceFrom(0);
  }

  // 7-2 game: a winner holding seven-deuce (suited or not) turns it face up and every other player dealt in
  // pays them SEVEN_TWO_BB (5) big blinds (or whatever they have left).
  payBounties(results) {
    const h = this.hand;
    for (const w of results.winners) {
      const cards = h.ps[w.id].cards;
      const ranks = cards.map(c => c[0]).sort().join('');
      if (ranks !== '27') continue;
      const winner = this.player(w.id);
      if (!winner) continue;
      const payments = [];
      for (const id of h.order) {
        if (id === w.id) continue;
        const p = this.player(id);
        if (!p) continue;
        const amt = Math.min(this.bb * SEVEN_TWO_BB, p.stack);
        if (amt <= 0) continue;
        p.stack -= amt; winner.stack += amt;
        payments.push({ id, amount: amt, stack: p.stack });
      }
      h.shownAfter = h.shownAfter || {};
      h.shownAfter[w.id] = cards;
      const total = payments.reduce((a, x) => a + x.amount, 0);
      this.addLog(`${winner.name} wins with 7-2: bounty ${this.fmt(total)}`);
      this.emit('bounty', { id: w.id, cards, payments, stack: winner.stack, total }, this.A.bounty);
    }
  }

  // Squid game: count each player's wins in a row ("buttons"). Whoever wins a hand outright adds a button and
  // everyone else's count goes back to 0; a chopped pot resets everyone to 0. From 3 in a row, every other player
  // dealt in pays the winner a penalty: 1 BB at 3, 2 BB at 4, 4 BB at 5, doubling with every win after that.
  paySquid(results) {
    const h = this.hand;
    const top = [...results.winners].sort((a, b) => b.amount - a.amount);
    const chopped = top.length > 1 && top[1].amount === top[0].amount;
    if (chopped) for (const p of this.players) p.streak = 0;     // a chop: nobody won it outright, everyone starts again
    else if (top.length) {
      const wid = top[0].id;
      for (const p of this.players) if (p.id !== wid) p.streak = 0;
      const w = this.player(wid);
      if (w) {
        w.streak = (w.streak || 0) + 1;
        if (w.streak >= 3) {
          const per = this.bb * 2 ** (w.streak - 3);
          const payments = [];
          for (const id of h.order) {
            if (id === wid) continue;
            const p = this.player(id);
            if (!p) continue;
            const amt = Math.min(per, p.stack);
            if (amt <= 0) continue;
            p.stack -= amt; w.stack += amt;
            payments.push({ id, amount: amt, stack: p.stack });
          }
          const total = payments.reduce((a, x) => a + x.amount, 0);
          this.addLog(`${w.name} has won ${w.streak} in a row: everyone pays ${this.fmt(per)} (${this.fmt(total)})`);
          this.emit('squid', { id: wid, streak: w.streak, per, payments, stack: w.stack, total }, payments.length ? this.A.squid : 900);
        }
      }
    }
    this.emit('streak', { streaks: Object.fromEntries(this.players.map(p => [p.id, p.streak || 0])) }, 350);
  }

  // Who got stacked this hand: anyone dealt in who started with chips and has none left.
  // Their "villain" is whoever won the main pot they were in (or the 7-2 bounty winner / biggest winner).
  findStacked(results, pots, live) {
    const h = this.hand;
    h.stacked = [];
    const potTotal = h.order.reduce((sum, id) => sum + (h.ps[id] ? h.ps[id].total : 0), 0);
    for (const id of h.order) {
      const p = this.player(id);
      if (!p) continue;
      // revenge for anyone left with nothing (even if they won a sliver and then paid a 7-2 bounty), and for anyone
      // who loses a big pot (100 BB or more) that they put at least 10 BB into
      const bust = p.stack === 0;
      const won = results.winners.some(w => w.id === id && w.amount > 0);
      const bigLoss = !won && potTotal >= this.bb * 100 && h.ps[id].total >= this.bb * 10;
      if (!bust && !bigLoss) continue;
      let by = null;
      const potIdx = pots.findIndex(pt => pt.eligible.includes(id));
      if (potIdx >= 0) by = results.pots[potIdx].winners.find(w => w !== id) || null;
      if (!by) { const b = results.winners.filter(w => w.id !== id).sort((a, b) => b.amount - a.amount)[0]; if (b) by = b.id; }
      if (!by || by === id || !this.player(by)) continue;
      h.stacked.push({ id, by, kind: null, done: false, why: bust ? 'bust' : 'pot' });
      // the offer lives on the table, not the hand, so it survives a slow phone or the next hand starting.
      // The clock really starts once the loser's phone has finished showing the hand (revengeSeen).
      // `hold`: how long the next hand waits for them; `until`: how long the offer itself lasts
      const now = Date.now();
      this.revenges[id] = { by, hand: h.no, why: bust ? 'bust' : 'pot', pot: potTotal, seen: false, hold: now + this.animMs + this.A.revengeWait, until: now + this.animMs + this.A.revengeKeep };
    }
  }

  // The loser's phone has finished the hand's animations and is showing the picker: give them the full window.
  revengeSeen(id) {
    const r = this.revenges[id];
    if (!r || r.seen) return false;
    r.seen = true;
    r.until = r.hold = Date.now() + this.A.revengePick;
    return true;
  }

  // the revenge offer `id` still has, if any (expired ones are dropped)
  revengeFor(id, now = Date.now()) {
    const r = this.revenges[id];
    if (!r) return null;
    if (now > r.until + 1500 || !this.player(r.by) || !this.player(id)) { delete this.revenges[id]; return null; }
    return r;
  }

  // Is the next hand on hold for revenge? Someone stacked in the hand just finished, still online, who hasn't
  // picked or skipped yet. Returns when the hold ends (ms timestamp) or 0.
  revengeHold(now = Date.now()) {
    return 0;   // revenge no longer holds the next hand: it's picked and played while the game carries on
    const h = this.hand;
    if (!h || h.street !== 'done') return 0;
    let until = 0;
    for (const id of Object.keys(this.revenges)) {
      const r = this.revengeFor(id, now);
      if (r && r.hand === h.no && now < r.hold && this.player(id).connected > 0) until = Math.max(until, r.hold);
    }
    return until;
  }
  revengePending(now = Date.now()) { return this.revengeHold(now) > 0; }

  // The stacked player picks a revenge ('poo' | 'gun' | 'hose'), or skips with kind 'skip'.
  // Allowed until their offer runs out, even if the next hand has already started.
  revenge(id, kind) {
    const r = this.revengeFor(id);
    if (!r) throw new Error('Revenge is only for the player who just got stacked');
    if (kind !== 'skip' && !REVENGES[kind]) throw new Error('Unknown revenge');
    delete this.revenges[id];
    const s = this.hand && this.hand.no === r.hand && this.hand.stacked && this.hand.stacked.find(x => x.id === id);
    if (s) { s.done = true; if (kind !== 'skip') s.kind = kind; }
    if (kind === 'skip') return false;
    const from = this.player(id), to = this.player(r.by);
    this.addLog(`${from.name} ${REVENGES[kind]} ${to.name}`);
    // It never holds up play: the animation runs over the game for everyone, and only the target's screen is
    // covered (until they tap). So the only clock that stops is the target's own, if it's their turn.
    if (this.handActive() && this.hand.toAct === r.by && !to.bot) this.hand.deadline += this.A.revenge;
    this.emit('revenge', { from: id, to: r.by, kind }, 0);
    return true;
  }

  // A player has peeled the river. Returns true when everyone still in the hand (and online) has.
  peeled(id) {
    const h = this.hand;
    if (!h || !h.peelPending || !h.ps[id]) return false;
    h.peeled.add(id);
    const waiting = h.order.filter(x => !h.ps[x].folded && this.player(x) && this.player(x).connected > 0 && !h.peeled.has(x));
    if (waiting.length) return false;
    h.peelPending = false;
    return true;
  }

  revealLive() {
    const h = this.hand;
    if (h.revealed) return;
    h.revealed = true;
    const cards = {};
    for (const id of h.order) if (!h.ps[id].folded) cards[id] = h.ps[id].cards;
    h.liveCards = cards;
    this.emit('reveal', { cards, equity: this.showEquity ? equity(cards, h.board) : null }, this.A.reveal);
  }

  // Return any uncalled part of the biggest bet (no-op if everything is matched).
  returnUncalled() {
    const h = this.hand, all = h.order;
    const totals = all.map(id => h.ps[id].total).sort((a, b) => b - a);
    if (!(totals[0] > (totals[1] || 0))) return;
    const topId = all.find(id => h.ps[id].total === totals[0]);
    const refund = totals[0] - (totals[1] || 0);
    if (!this.player(topId)) return;
    const hp = h.ps[topId];
    const fromBet = hp.bet >= refund;
    hp.total -= refund;
    if (fromBet) hp.bet -= refund;
    this.player(topId).stack += refund;
    // They are no longer all-in if chips came back to them.
    if (hp.allIn && this.player(topId).stack > 0) hp.allIn = false;
    this.emit('refund', { id: topId, amount: refund, fromBet, stack: this.player(topId).stack }, this.A.refund);
  }

  // Settle the hand: return uncalled chips, split into side pots, pay winners.
  finish(live) {
    const h = this.hand;
    h.toAct = null;
    const all = h.order;
    this.returnUncalled();

    if (all.some(id => h.ps[id].bet > 0)) this.emit('collect', { collected: this.potTotal() }, this.A.collect);
    for (const id of all) h.ps[id].bet = 0;
    const results = { winners: [], shown: {}, pots: [], board: [...h.board] };
    const showdown = live.length > 1;
    if (showdown) this.revealLive();
    let hands = {};
    if (showdown) {
      for (const id of live) {
        hands[id] = bestHand([...h.ps[id].cards, ...h.board]);
        results.shown[id] = { cards: h.ps[id].cards, hand: hands[id].name, best: hands[id].cards };
      }
    }

    // Build pots from contribution levels.
    const levels = [...new Set(all.map(id => h.ps[id].total).filter(t => t > 0))].sort((a, b) => a - b);
    const pots = [];
    let prev = 0;
    for (const level of levels) {
      let amount = 0;
      for (const id of all) amount += Math.min(h.ps[id].total, level) - Math.min(h.ps[id].total, prev);
      const eligible = live.filter(id => h.ps[id].total >= level);
      const last = pots[pots.length - 1];
      if (!eligible.length && last) last.amount += amount;
      else if (last && last.eligible.join() === eligible.join()) last.amount += amount;
      else pots.push({ amount, eligible: eligible.length ? eligible : live });
      prev = level;
    }

    const won = {};
    pots.forEach((pot, i) => {
      let winners = pot.eligible;
      if (showdown && winners.length > 1) {
        let best = null;
        for (const id of winners) {
          const c = best ? compareRanks(hands[id].rank, hands[best[0]].rank) : 1;
          if (!best || c > 0) best = [id];
          else if (c === 0) best.push(id);
        }
        winners = best;
      }
      const share = Math.floor(pot.amount / winners.length);
      let rem = pot.amount - share * winners.length;
      // Odd chips go to the first winner(s) left of the button.
      const ordered = all.filter(id => winners.includes(id));
      for (const id of ordered) {
        const amt = share + (rem > 0 ? 1 : 0);
        if (rem > 0) rem--;
        won[id] = (won[id] || 0) + amt;
        this.player(id).stack += amt;
      }
      results.pots.push({ name: i === 0 ? 'Main pot' : `Side pot ${i}`, amount: pot.amount, winners: ordered });
    });

    for (const [id, amount] of Object.entries(won)) {
      const p = this.player(id);
      const handName = showdown ? hands[id].name : null;
      results.winners.push({ id, name: p.name, amount, hand: handName });
      this.addLog(`${p.name} wins ${this.fmt(amount)}${handName ? ` with ${handName}` : ''}`);
    }
    const stacks = {};
    for (const w of results.winners) stacks[w.id] = this.player(w.id).stack;
    this.emit('win', { no: h.no, result: results, stacks }, showdown ? this.A.showdown : this.A.win);
    if (this.sevenTwo) this.payBounties(results);
    if (this.squid) this.paySquid(results);
    this.findStacked(results, pots, live);
    if (this.tourney) this.tourneyAfterHand();
    if (h.peelPending) h.afterPeelMs = this.animMs - h.animAtPeel + 700;
    h.street = 'done';
    this.handEndedAt = Date.now();
    h.results = results;
    this.lastResult = results;

    for (const p of [...this.players]) if (p.leaving) this.dropPlayer(p);
    this.onHandEnd();
  }

  // ---------- tournament ----------
  // Before each hand: AIs knocked out last hand leave their seats, the clock starts with the first hand,
  // and the blinds move up to the current level (announced with a banner on every phone).
  tourneyBeforeHand(now = Date.now()) {
    const T = this.tourney;
    for (const p of this.players.filter(x => x.out && x.bot)) this.players = this.players.filter(x => x !== p);
    if (!T.startedAt) { T.startedAt = now; T.entrants = this.players.filter(p => p.stack > 0).length; this.addLog('The tournament has started'); }
    const level = this.tourneyLevel(now);
    if (level !== T.level) {
      T.level = level;
      this.bb = TOURNEY_BBS[level]; this.sb = this.bb / 2;
      this.addLog(`Blinds up: ${this.sb}/${this.bb}`);
      this.levelUp = { level: level + 1, sb: this.sb, bb: this.bb, ante: this.anteAmount() };   // announced right after the hand's 'start'
    }
  }
  tourneyLevel(now = Date.now()) {
    const T = this.tourney;
    if (!T || !T.startedAt) return 0;
    const ran = (T.pausedAt || now) - T.startedAt;
    return Math.min(TOURNEY_BBS.length - 1, Math.max(0, Math.floor(ran / TOURNEY_LEVEL_MS)));
  }
  // ms until the blinds next go up (null at the last level)
  tourneyNextIn(now = Date.now()) {
    const T = this.tourney;
    if (!T || !T.startedAt) return TOURNEY_LEVEL_MS;
    const lvl = this.tourneyLevel(now);
    if (lvl >= TOURNEY_BBS.length - 1) return null;
    return Math.max(0, T.startedAt + (lvl + 1) * TOURNEY_LEVEL_MS - (T.pausedAt || now));
  }
  // the clock stops while nobody (no person) is connected, so the blinds don't run away while you're gone
  tourneyPause(now = Date.now()) { const T = this.tourney; if (T && T.startedAt && !T.pausedAt && !T.over) T.pausedAt = now; }
  tourneyResume(now = Date.now()) { const T = this.tourney; if (T && T.pausedAt) { T.startedAt += now - T.pausedAt; T.pausedAt = 0; } }
  alive() { return this.players.filter(p => !p.out && p.stack > 0); }
  // Knock players out. When several go out in the same hand, whoever started the hand with more chips
  // finishes higher.
  knockOut(list) {
    const T = this.tourney, h = this.hand;
    const start = id => (h && h.startStacks && h.startStacks[id]) || 0;
    const left = this.players.filter(p => !p.out && !list.includes(p) && (p.stack > 0)).length;
    const sorted = [...list].sort((a, b) => start(b.id) - start(a.id));
    sorted.forEach((p, i) => {
      p.out = left + i + 1;
      p.sittingOut = false; p.straddle = false;
      T.out.push({ id: p.id, name: p.name, place: p.out, bot: p.bot ? ((p.persona && p.persona.profile) || 'casual') : false });
      this.addLog(`${p.name} is out in ${ordinal(p.out)} place`);
      this.emit('out', { id: p.id, name: p.name, place: p.out }, this.A.out);
    });
  }
  tourneyAfterHand() {
    const busted = this.players.filter(p => !p.out && p.stack === 0);
    if (busted.length) this.knockOut(busted);
    this.tourneyCheckEnd();
  }
  tourneyCheckEnd() {
    const T = this.tourney;
    if (T.over || !T.startedAt) return;
    const alive = this.alive();
    // down to the last three (or straight to two, if two went out at once): announced once, and the table turns gold
    if (!T.final3 && alive.length >= 2 && alive.length <= 3 && T.entrants > 3) {
      T.final3 = true;
      this.addLog(alive.length === 3 ? 'Final 3!' : 'Heads-up!');
      this.emit('final3', { n: alive.length, names: alive.map(p => p.name) }, this.A.final3);
    }
    if (alive.length > 1) return;
    T.over = true;
    T.pausedAt = T.pausedAt || Date.now();
    if (alive[0]) {
      const w = alive[0];
      w.out = 1;
      T.out.push({ id: w.id, name: w.name, place: 1, bot: w.bot ? ((w.persona && w.persona.profile) || 'casual') : false });
      this.addLog(`${w.name} wins the tournament!`);
      if (w.bot) T.lost = true;   // an AI won it: the people at the table just get their "you're out" screen, no podium
    }
    T.podium = [1, 2, 3].map(n => T.out.find(o => o.place === n)).filter(Boolean);
    this.emit('podium', { podium: T.podium }, this.A.podium);
  }
  // Every person at the table has been knocked out: the tournament just ends there. The AIs don't play it out
  // and there's no podium; the people who were in it get their "you're out" screen (try again or quit).
  endNoPeople() {
    const T = this.tourney;
    if (!T || T.over) return;
    T.over = true;
    T.lost = true;
    T.pausedAt = T.pausedAt || Date.now();
    this.addLog('Tournament over');
  }
  // (Old behaviour, no longer used: play the rest out instantly, AIs only, so everyone sees the final podium.)
  // Each hand counts as 25 s on the blinds clock.
  simulateRest(decide) {
    const T = this.tourney;
    if (!T || T.over) return;
    T.fast = true;
    T.pausedAt = 0;
    let guard = 0;
    while (!T.over && guard++ < 3000) {
      if (!this.handActive()) {
        if (this.eligible().length < 2) break;
        T.startedAt -= 25e3;
        this.startHand();
      }
      let steps = 0;
      while (this.handActive() && this.hand.toAct && steps++ < 400) {
        const id = this.hand.toAct;
        let a = null;
        try { a = decide(this, id); } catch (e) { a = null; }
        try { if (!a) throw new Error('no move'); this.act(id, a.type, a.amount); }
        catch (e) { const L = this.legalActions(id); this.act(id, L.canCheck ? 'check' : 'fold'); }
      }
      this.revenges = {};
    }
    if (!T.over) { for (const p of this.players) if (!p.out && p.stack === 0) p.out = 99; this.tourneyCheckEnd(); }
    // phones skip straight to the result: none of the simulated hands are replayed
    this.events = [];
    this.animMs = 0;
    this.emit('podium', { podium: T.podium, fast: true }, this.A.podium);
  }
  tourneyView(forId) {
    const T = this.tourney;
    if (!T) return null;
    const me = this.player(forId);
    return {
      level: T.level + 1, levels: TOURNEY_BBS.length, sb: this.sb, bb: this.bb,
      nextBB: TOURNEY_BBS[T.level + 1] || null, nextIn: this.tourneyNextIn(),
      paused: !!T.pausedAt && !T.over, started: !!T.startedAt, entrants: T.entrants || this.players.length,
      alive: this.alive().length, over: T.over, podium: T.podium, fast: T.fast, lost: !!T.lost,
      out: T.out.map(o => ({ ...o })), place: me && me.out ? me.out : 0, stack: TOURNEY_STACK,
      difficulty: T.difficulty || null, ante: this.anteAmount(), final3: !!T.final3,
    };
  }

  // ---------- per-player view (never leaks hidden cards) ----------
  view(forId) {
    const h = this.hand;
    const me = this.player(forId);
    const seats = this.players.map(p => {
      const hp = h && h.ps[p.id];
      let cards = null;
      if (hp && p.id === forId) cards = hp.cards;   // your own two cards, always (folded too)
      else if (hp && h.shownAfter && h.shownAfter[p.id]) cards = h.shownAfter[p.id].slice();   // may be one card ('??' for the other)
      else if (hp && !hp.folded) {
        if (p.id === forId) cards = hp.cards;
        else if ((h.results && h.results.shown[p.id]) || h.revealed) cards = hp.cards;
        else cards = ['??', '??'];
      } else if (hp && p.id === forId) cards = hp.cards; // you can still see your folded cards
      return {
        id: p.id, name: p.name, seat: p.seat, stack: p.stack, bought: p.bought,
        net: p.stack + (hp && this.handActive() ? hp.total : 0) - p.bought,
        sittingOut: p.sittingOut, connected: p.connected > 0, isHost: p.isHost, bot: p.bot ? ((p.persona && p.persona.profile) || 'casual') : false, streak: p.streak || 0,
        inHand: !!hp, folded: hp ? hp.folded : false, allIn: hp ? hp.allIn : false,
        bet: hp ? hp.bet : 0, last: hp ? hp.last : '', cards, out: p.out || 0,
        isDealer: h ? h.dealerId === p.id : false,
        isTurn: h ? h.toAct === p.id : false,
      };
    });
    let myHand = null;
    if (h && h.ps[forId] && h.board.length >= 3) myHand = bestHand([...h.ps[forId].cards, ...h.board]).name;
    return {
      table: { id: this.id, sb: this.sb, bb: this.bb, buyIn: this.buyIn, started: this.started,
        handNo: this.handNo, turnSeconds: this.turnSeconds, maxSeats: MAX_SEATS, sevenTwo: this.sevenTwo, squid: this.squid, speed: this.speed,
        dev: this.dev, rig: this.dev && this.rig ? { mine: this.rig.mine, theirs: this.rig.theirs, board: this.rig.board } : null,
        tourney: this.tourneyView(forId) },
      you: me ? { shown: h && h.shownAfter && h.shownAfter[me.id] ? h.shownAfter[me.id].slice() : null, id: me.id, seat: me.seat, isHost: me.isHost, stack: me.stack, sittingOut: me.sittingOut, straddle: !!me.straddle, rebuyMax: this.rebuyMax(me.id),
        matchLeader: me.stack === 0 ? this.leaderStack(me.id) : 0,
        revenge: (r => r ? { by: r.by, hand: r.hand, why: r.why, pot: r.pot, seen: r.seen, left: Math.max(0, r.until - Date.now()) } : null)(this.revengeFor(me.id)),
        inHand: !!(h && h.ps[forId] && this.handActive()) } : null,
      seats,
      hand: h ? {
        no: h.no, street: h.street, board: h.board,
        pot: this.handActive() ? this.potTotal() : 0,
        collected: this.handActive() ? this.potTotal() - h.order.reduce((s, id) => s + h.ps[id].bet, 0) : 0,
        currentBet: h.currentBet, toAct: h.toAct, deadline: h.deadline,
        rabbit: h.rabbit || null,
        stacked: h.stacked && h.street === 'done' ? h.stacked.map(x => ({ id: x.id, by: x.by, done: x.done, kind: x.kind })) : null,
      } : null,
      events: this.events.slice(-150),
      actions: me ? this.legalActions(forId) : null,
      myHand,
      result: h && h.results ? h.results : null,
      canDeal: !!(me && me.isHost && !this.handActive() && this.eligible().length >= 2),
      log: this.log.slice(-15),
      departed: this.departed,
      emotes: this.emotes.slice(-10),
      throws: this.throws.slice(-10),
      chat: this.chat.slice(-40),
      shownAfter: h && h.shownAfter ? Object.keys(h.shownAfter) : [],
      now: Date.now(),
    };
  }
}

function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

module.exports = { TOURNEY_BBS, TOURNEY_LEVEL_MS, TOURNEY_STACK, ordinal, Table, bestHand, rank5, compareRanks, newDeck, money, MAX_SEATS, ANIM, EMOTES, REVENGES, eval7, equity, toInt };
