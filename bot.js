// AI opponents.
// A bot only uses what a real player at the table would know: its own two cards, the board, the pot and the
// betting. Its hand strength comes from a quick Monte Carlo against random hands for each opponent still in;
// facing bets it assumes the bettor is stronger than random. Each bot has a personality (how loose and how
// aggressive it plays), so two bots don't play identically.
const { eval7, toInt } = require('./game');
const GTO = require('./gto');
const Profiles = require('./profiles');

const FULL = [];
for (const r of '23456789TJQKA') for (const s of 'shdc') FULL.push(r + s);

// short, so they fit on a seat next to the 🤖
const NAMES = ['Rita', 'Chip', 'Dan', 'Bluffy', 'Lucky', 'Ace', 'Rex', 'Nora', 'Carl', 'Tilty'];
// the "Pro" (GTO-style) AIs, named for the maths behind it
const PRO_NAMES = ['Nash', 'Pio', 'Wizard', 'Sigma', 'Delta', 'Vector', 'Theta', 'Omega'];

function persona(level = 'casual') {
  if (level === 'pro' || level === 'reg') return { level: 'pro', profile: 'reg', loose: 1, aggro: 1 };
  if (Profiles.PROFILES[level]) return { level: 'profile', profile: level, loose: 1, aggro: 1 };
  return {
    level: 'casual',
    loose: 0.85 + Math.random() * 0.3,       // >1 plays more hands
    aggro: 0.8 + Math.random() * 0.5,        // >1 bets and raises more, bluffs more
  };
}

// Chance of winning against `nOpp` random hands, given my cards and the board so far.
function strength(hole, board, nOpp, iters) {
  const used = new Set([...hole, ...board]);
  const deck = FULL.filter(c => !used.has(c)).map(toInt);
  const H = hole.map(toInt), B = board.map(toInt);
  const need = 5 - B.length, take = need + nOpp * 2;
  let win = 0;
  for (let k = 0; k < iters; k++) {
    for (let i = 0; i < take; i++) {
      const j = i + Math.floor(Math.random() * (deck.length - i));
      const x = deck[i]; deck[i] = deck[j]; deck[j] = x;
    }
    const full = B.concat(deck.slice(0, need));
    const me = eval7(H.concat(full));
    let ties = 0, lost = false;
    for (let o = 0; o < nOpp; o++) {
      const v = eval7([deck[need + o * 2], deck[need + o * 2 + 1]].concat(full));
      if (v > me) { lost = true; break; }
      if (v === me) ties++;
    }
    if (!lost) win += 1 / (ties + 1);
  }
  return win / iters;
}

// Work out the bot's move. Returns { type, amount? } for Table.act().
function decide(t, id) {
  const pl = t.player(id);
  if (pl && pl.persona && pl.persona.level === 'pro') return GTO.decide(t, id);
  if (pl && pl.persona && pl.persona.level === 'profile') return Profiles.decide(t, id, pl.persona.profile);
  return decideCasual(t, id);
}

function decideCasual(t, id) {
  const h = t.hand, hp = h.ps[id], p = t.player(id), L = t.legalActions(id);
  const me = p.persona || persona();
  const R = Math.random;
  const bb = t.bb;
  const opps = h.order.filter(x => x !== id && !h.ps[x].folded);
  const nOpp = Math.max(1, Math.min(opps.length, 4));
  const pot = L.pot;                                    // everything in, including this street's bets
  const toCall = L.toCall;
  const odds = toCall > 0 ? toCall / (pot + toCall) : 0;
  const stack = p.stack;

  const check = () => (L.canCheck ? { type: 'check' } : { type: 'fold' });
  const call = () => (toCall >= stack ? { type: 'allin' } : L.canCheck ? { type: 'check' } : { type: 'call' });
  // raise or bet to `to` (total for the street); go all-in when it would commit most of the stack anyway
  const raiseTo = to => {
    if (!L.canRaise) return call();
    to = Math.round(Math.max(L.minRaiseTo, Math.min(L.maxRaiseTo, to)));
    if (to >= L.maxRaiseTo || (to - hp.bet) >= stack * 0.7) return { type: 'allin' };
    return { type: 'raise', amount: to };
  };

  // ---------- before the flop: rank the hand by its heads-up equity ----------
  if (!h.board.length) {
    const eq = strength(hp.cards, [], 1, 500);          // ~0.85 for AA, ~0.65 for AK, ~0.35 for 72o
    const loose = (me.loose - 1) * 0.08;
    const raised = L.currentBet > bb * (h.straddleId ? 2 : 1);
    const limpers = h.order.filter(x => x !== id && h.ps[x].bet >= L.currentBet && L.currentBet > 0).length;
    if (!raised) {
      if (eq >= 0.555 + 0.01 * nOpp - loose - (me.aggro - 1) * 0.05) return raiseTo(L.currentBet * (2.4 + R() * 0.6) + limpers * bb);
      if (L.canCheck) return { type: 'check' };
      if (eq >= 0.48 - loose && toCall <= bb && R() < 0.65 * me.loose) return call();
      return { type: 'fold' };
    }
    // facing a raise
    const big = toCall >= stack * 0.45;
    if (eq >= 0.72 && R() < 0.75 * me.aggro) return big ? { type: 'allin' } : raiseTo(L.currentBet * (2.8 + R() * 0.5));
    if (big) return eq >= 0.63 - loose || (odds > 0.42 && eq >= 0.5) ? call() : check();
    if (eq >= 0.58 - loose + Math.min(0.06, (L.currentBet / bb) * 0.004) && toCall <= stack * 0.2) return call();
    if (eq >= 0.64 - loose && toCall <= stack * 0.35) return call();
    return check();
  }

  // ---------- after the flop ----------
  const raw = strength(hp.cards, h.board, nOpp, 650);
  // someone betting into us usually has something: knock our equity down the bigger the bet is
  const eq = toCall > 0 ? raw * (1 - 0.3 * Math.min(1, toCall / Math.max(1, pot - toCall))) : raw;
  const committed = stack - toCall < pot * 0.25;      // calling would leave us with next to nothing behind

  if (L.canCheck) {
    if (eq >= 0.78) return R() < 0.15 ? { type: 'check' } : raiseTo(pot * (0.6 + R() * 0.25));   // sometimes slow-play
    if (eq >= 0.58) return R() < 0.65 * me.aggro ? raiseTo(pot * (0.4 + R() * 0.2)) : { type: 'check' };
    if (nOpp <= 2 && R() < 0.12 * me.aggro) return raiseTo(pot * (0.35 + R() * 0.2));             // a bluff
    return { type: 'check' };
  }
  if (eq >= 0.8 && R() < 0.55 * me.aggro) return raiseTo(L.currentBet * 2.5 + pot * 0.3);
  if (committed && eq >= odds) return call();
  if (eq >= odds + 0.07) return call();
  if (toCall <= pot * 0.3 && R() < 0.07 * me.loose) return call();                                 // a float
  return { type: 'fold' };
}

// A small pause so the bot feels like it's thinking: quicker for easy decisions.
function thinkMs(t, id) {
  const L = t.legalActions(id);
  const pl = t.player(id);
  const pro = pl && pl.persona && pl.persona.level !== 'casual' && pl.persona.profile === 'reg';
  // quick for checks, a beat longer when chips are at stake; the GTO regular takes a touch longer again
  const base = !L || L.toCall <= 0 ? 250 : 420;
  return base + (pro ? 150 : 0) + Math.floor(Math.random() * (L && L.toCall > 0 ? 650 : 400));
}

module.exports = { NAMES, PRO_NAMES, PROFILES: Profiles.PROFILES, PROFILE_KEYS: Profiles.KEYS, persona, decide, decideCasual, thinkMs, strength };
