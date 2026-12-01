// "Pro" AI: an estimated GTO (game-theory optimal) style.
// Real GTO strategies come from solvers that need hours per spot, so this approximates the principles they find:
//  - Pre-flop: position-based opening ranges taken from a 169-hand ranking, mixed (randomised) frequencies at the
//    edge of each range, 3-bets and 4-bets made of value hands plus a band of bluffs, and a wide big-blind defence.
//  - Post-flop it thinks in ranges, not just its own hand. It estimates every player's range from the pre-flop
//    betting, then compares hands on this board:
//      * bets more often when its range is ahead ("range advantage"), small on dry boards, bigger on wet ones;
//      * value-bets the top of its range and bluffs the bottom in the GTO ratio for the bet size
//        (a bet of b × pot carries b / (1 + 2b) bluffs);
//      * facing a bet of b × pot it defends at least the "minimum defence frequency" 1 / (1 + b) of its range,
//        checked against its real equity against the bettor's likely value-and-bluff range.
// Like a real player it only knows its own cards, the board and the betting.
const { eval7, toInt } = require('./game');

const RANKING = (
  'AA KK QQ JJ TT 99 AKs 88 AQs KQs 77 66 KJs AJs AKo QJs AQo ATs 55 QTs AJo JTs A9s KTs ATo A5s KQo A8s 44 A7s ' +
  'KJo A4s A3s J9s A6s A8o A9o K9s KTo T9s A2s QJo K8s Q9s A7o QTo 33 K9o T8s A6o 98s A5o K7s Q8s K6s JTo A4o K5s ' +
  'K8o A3o Q9o 22 K4s K7o J8s 87s K6o Q6s A2o Q7s J9o K3s 97s Q8o K2s K5o T9o Q5s K4o J7s 76s Q4s Q7o 86s J8o T7s ' +
  'J6s Q6o K3o Q2s T8o 65s Q3s K2o J7o J5s Q5o T6s 75s 98o J4s 54s T7o Q4o 96s J3s Q3o T5s J2s J6o 64s J5o Q2o ' +
  'T4s 95s 97o 87o J4o T6o 85s T3s 96o J3o T2s 94s T5o 93s 86o 84s J2o 76o 74s T4o T3o 95o 92s 83s 85o 65o 53s ' +
  '75o T2o 73s 82s 63s 94o 43s 84o 93o 52s 54o 64o 74o 72s 92o 62s 42s 32s 53o 83o 63o 73o 82o 43o 62o 52o 72o ' +
  '42o 32o ').trim().split(' ');
const RS = '23456789TJQKA';
const combos = c => (c.length === 2 ? 6 : c[2] === 's' ? 4 : 12);
// each hand class -> [start, end] as a fraction of all 1326 starting hands, strongest first
const BAND = {};
{
  let acc = 0;
  for (const c of RANKING) { const n = combos(c); BAND[c] = [acc / 1326, (acc + n) / 1326]; acc += n; }
}
function classOf(a, b) {
  let r1 = RS.indexOf(a[0]), r2 = RS.indexOf(b[0]);
  if (r1 < r2) [r1, r2] = [r2, r1];
  if (r1 === r2) return RS[r1] + RS[r2];
  return RS[r1] + RS[r2] + (a[1] === b[1] ? 's' : 'o');
}
// where a hand sits in the ranking: 0 = aces, 1 = the worst hand
const pctOf = cards => { const b = BAND[classOf(cards[0], cards[1])]; return (b[0] + b[1]) / 2; };

const FULL = [];
for (const r of RS) for (const s of 'shdc') FULL.push(r + s);

// a random hand from the slice [lo, hi] of the ranking, avoiding dead cards
function sampleHand(lo, hi, dead) {
  for (let tries = 0; tries < 4000; tries++) {
    const a = FULL[Math.floor(Math.random() * 52)], b = FULL[Math.floor(Math.random() * 52)];
    if (a === b || dead.has(a) || dead.has(b)) continue;
    const [s, e] = BAND[classOf(a, b)];
    const overlap = Math.min(e, hi) - Math.max(s, lo);
    if (overlap > 0 && Math.random() < overlap / (e - s)) return [a, b];
  }
  // tiny slice and unlucky: fall back to any live hand
  let a, b;
  do { a = FULL[Math.floor(Math.random() * 52)]; b = FULL[Math.floor(Math.random() * 52)]; } while (a === b || dead.has(a) || dead.has(b));
  return [a, b];
}

// ---------- positions and pre-flop ranges ----------
// how many players act after `id` pre-flop (SB = 1, BB = 0, button = 2, cut-off = 3 …); heads-up the button is 'hu'
function position(h, id) {
  const n = h.order.length, i = h.order.indexOf(id);
  if (n === 2) return id === h.sbId ? 'hu' : 0;
  if (i === 0) return 1;
  if (i === 1) return 0;
  return n - 1 - i + 2;
}
// Opening ranges (linear: the top x% of the ranking), the baseline every profile scales from. Under the gun opens
// 13%, rising 13% a seat to 65% in the small blind (6-handed: UTG 13, HJ 26, CO 39, BTN 52, SB 65); at a bigger
// table every seat four or more from the button opens 13%. Heads-up the button (small blind) opens 80%.
const OPEN_EARLY = 0.13, OPEN_SB = 0.65, OPEN_STEP = 0.13, OPEN_HU = 0.8;
function openPct(pos) {
  if (pos === 'hu') return OPEN_HU;
  if (!pos) return 0.15;                       // the big blind only "opens" by raising limpers
  return Math.max(OPEN_EARLY, OPEN_SB - OPEN_STEP * (pos - 1));
}

// ---------- 3-betting (REG, TAG and LAG) ----------
// The core 3-bet range, from any position: ATs+ KJs+ QJs JTs, AQo+, half of KQo, TT+ (92 combos, about 7%).
// That's what's used against the earliest possible open. The later the opener sits, the wider it gets, up to 20%
// of hands for the big blind against a small-blind open; extra hands come in strength order (the rest of KQo first),
// mixed at the edge.
const THREE_BET_CORE = { AA: 1, KK: 1, QQ: 1, JJ: 1, TT: 1, AKs: 1, AQs: 1, AJs: 1, ATs: 1, KQs: 1, KJs: 1, QJs: 1, JTs: 1, AKo: 1, AQo: 1, KQo: 0.5 };
const THREE_BET_ORDER = (() => {
  const list = Object.entries(THREE_BET_CORE);
  list.push(['KQo', 0.5]);
  for (const c of RANKING) if (!THREE_BET_CORE[c]) list.push([c, 1]);
  return list;
})();
const THREE_BET_CORE_PCT = Object.entries(THREE_BET_CORE).reduce((s, [c, w]) => s + combos(c) * w, 0) / 1326;
const THREE_BET_MAX_PCT = 0.2;
// how wide to 3-bet against this opener: 0 = the earliest open (under the gun) ... 1 = the small blind's open
function openerLateness(h, openerId) {
  const n = h.order.length, i = h.order.indexOf(openerId);
  if (n <= 2) return 1;                              // heads-up: the button/small blind opens into the big blind
  if (n === 3) return i === 0 ? 1 : 0.5;             // three-handed: the button is the first to open
  const r = i >= 2 ? i - 2 : n - 2;                  // under the gun = 0 ... button = n - 3, small blind = n - 2
  return r / (n - 2);
}
function threeBetPct(h, openerId) {
  return THREE_BET_CORE_PCT + (THREE_BET_MAX_PCT - THREE_BET_CORE_PCT) * openerLateness(h, openerId);
}
// the chance of 3-betting these two cards against that opener
function threeBetFreq(cards, h, openerId) {
  const target = threeBetPct(h, openerId) * 1326, hand = classOf(cards[0], cards[1]);
  let cum = 0, f = 0;
  for (const [c, w] of THREE_BET_ORDER) {
    const n = combos(c) * w;
    if (c === hand) f += Math.max(0, Math.min(1, (target - cum) / n)) * w;
    cum += n;
    if (cum >= target && f === 0 && c !== hand && cum > target + 400) break;
  }
  return Math.min(1, f);
}

// Read the pre-flop betting: who opened / 3-bet / called, and a [lo, hi] slice of the ranking for each player.
function preflopRead(t, h) {
  const acts = (h.actions || []).filter(a => a.street === 'preflop' && a.t === 'act');
  const read = { ranges: {}, raises: 0, aggressor: null, opener: null, openerPos: null, limpers: 0, callers: 0 };
  let top = t.bb;
  for (const id of h.order) read.ranges[id] = id === h.bbId ? [0.1, 1] : [0, 1];
  for (const a of acts) {
    const raised = a.bet > top && (a.action === 'raise' || a.action === 'bet' || a.action === 'allin');
    if (raised) {
      top = a.bet;
      if (read.raises === 0) { read.opener = a.id; read.openerPos = position(h, a.id); read.ranges[a.id] = [0, openPct(read.openerPos)]; }
      // a 3-bet: the shared 3-bet range, wider against a later opener; a 4-bet+: the very top
      else read.ranges[a.id] = read.raises === 1 ? [0, Math.max(0.075, threeBetPct(h, read.opener))] : [0, 0.03];
      read.raises++; read.aggressor = a.id; read.callers = 0;
    } else if (a.action === 'call' || (a.action === 'allin' && a.bet <= top)) {
      if (read.raises === 0) { read.limpers++; read.ranges[a.id] = a.id === h.sbId ? [0.12, 0.75] : [0.1, 0.55]; }
      else if (read.raises === 1) { read.callers++; read.ranges[a.id] = a.id === h.bbId ? [0.05, 0.55] : [0.03, 0.24]; }
      else if (read.raises === 2) read.ranges[a.id] = [0.015, 0.1];
      else read.ranges[a.id] = [0, 0.04];
    } else if (a.action === 'check' && a.id === h.bbId) read.ranges[a.id] = [0.1, 1];
  }
  return read;
}

// ---------- hand strength on a board ----------
// outs from flush and straight draws (only counted for hands that aren't already strong)
function drawOuts(hole, board) {
  const all = hole.concat(board);
  let outs = 0;
  for (const su of 'shdc') {
    const n = all.filter(c => c[1] === su).length;
    if (n === 4 && hole.some(c => c[1] === su)) { outs += 9; break; }
  }
  const val = c => RS.indexOf(c[0]) + 2;
  const have = new Set(all.map(val)), mine = new Set(hole.map(val));
  if (have.has(14)) have.add(1);
  if (mine.has(14)) mine.add(1);
  const missing = new Set();
  let made = false;
  for (let lo = 1; lo <= 10; lo++) {
    const win = [lo, lo + 1, lo + 2, lo + 3, lo + 4];
    const got = win.filter(r => have.has(r));
    if (got.length === 5) made = true;
    if (got.length === 4 && win.some(r => mine.has(r) && have.has(r))) missing.add(win.find(r => !have.has(r)));
  }
  if (!made) outs += Math.min(8, missing.size * 4);
  return Math.min(15, outs);
}
// score hands on the current board: made-hand value, plus draw equity for the streets still to come
function scoreHands(hands, board) {
  const B = board.map(toInt), left = 5 - board.length;
  const made = hands.map(h => eval7(h.map(toInt).concat(B)));
  const order = made.map((v, i) => i).sort((a, b) => made[a] - made[b]);
  const pct = new Array(hands.length);
  order.forEach((idx, k) => { pct[idx] = (k + 0.5) / hands.length; });
  return hands.map((h, i) => {
    let u = pct[i];
    if (left > 0 && u < 0.65) {
      const outs = drawOuts(h, board);
      if (outs) u = Math.max(u, u + (1 - u) * Math.min(0.6, outs * (left === 2 ? 0.04 : 0.022)));
    }
    return { made: made[i], u };
  });
}
// my hand's percentile (0..1, 1 = best) within a sample of my own range
function percentileInRange(hole, board, range, dead, n = 220) {
  const samples = [];
  for (let i = 0; i < n; i++) samples.push(sampleHand(range[0], range[1], dead));
  const scored = scoreHands(samples.concat([hole]), board);
  const me = scored[scored.length - 1];
  let below = 0;
  for (let i = 0; i < n; i++) below += scored[i].u < me.u ? 1 : scored[i].u === me.u ? 0.5 : 0;
  return below / n;
}
// how often a hand from range A is ahead of a hand from range B on this board (draws included)
function rangeAdvantage(rangeA, rangeB, board, dead, n = 200) {
  const A = [], Bh = [];
  for (let i = 0; i < n; i++) {
    const a = sampleHand(rangeA[0], rangeA[1], dead);
    const d2 = new Set([...dead, ...a]);
    A.push(a); Bh.push(sampleHand(rangeB[0], rangeB[1], d2));
  }
  const sa = scoreHands(A, board), sb = scoreHands(Bh, board);
  let w = 0;
  for (let i = 0; i < n; i++) w += sa[i].made > sb[i].made ? 1 : sa[i].made === sb[i].made ? 0.5 : 0;
  // draws: blend in the draw-adjusted view
  let w2 = 0;
  for (let i = 0; i < n; i++) w2 += sa[i].u > sb[i].u ? 1 : 0.5 * (sa[i].u === sb[i].u);
  return 0.5 * (w / n) + 0.5 * (w2 / n);
}
// my real chance of winning at showdown against opponents' hands (each a function returning a hand)
function equityVs(hole, board, makeOpps, iters = 320) {
  const B = board.map(toInt), H = hole.map(toInt), need = 5 - board.length;
  let win = 0;
  for (let k = 0; k < iters; k++) {
    const dead = new Set([...hole, ...board]);
    const opps = makeOpps(dead);
    for (const o of opps) for (const c of o) dead.add(c);
    const rest = [];
    while (rest.length < need) { const c = FULL[Math.floor(Math.random() * 52)]; if (!dead.has(c)) { dead.add(c); rest.push(c); } }
    const full = B.concat(rest.map(toInt));
    const me = eval7(H.concat(full));
    let ties = 0, lost = false;
    for (const o of opps) { const v = eval7(o.map(toInt).concat(full)); if (v > me) { lost = true; break; } if (v === me) ties++; }
    if (!lost) win += 1 / (ties + 1);
  }
  return win / iters;
}
// a bettor's range splits into value (the top of their range on this board) and bluffs (the bottom):
// returns a sampler for that betting range
function bettingRange(range, board, dead, betFrac) {
  const pool = [];
  for (let i = 0; i < 260; i++) pool.push(sampleHand(range[0], range[1], dead));
  const sc = scoreHands(pool, board).map((s, i) => ({ h: pool[i], u: s.u })).sort((a, b) => b.u - a.u);
  const bluffShare = betFrac / (1 + 2 * betFrac);
  const F = 0.55;                                       // how much of their range they bet with, roughly
  const nv = Math.max(8, Math.round(pool.length * F * (1 - bluffShare)));
  const nb = Math.max(2, Math.round(pool.length * F * bluffShare));
  const value = sc.slice(0, nv).map(x => x.h), bluffs = sc.slice(-nb).map(x => x.h);
  const all = value.concat(bluffs);
  return d => { for (let k = 0; k < 30; k++) { const h = all[Math.floor(Math.random() * all.length)]; if (!d.has(h[0]) && !d.has(h[1])) return h; } return sampleHand(range[0], range[1], d); };
}

function texture(board) {
  const suits = {}, ranks = board.map(c => RS.indexOf(c[0]));
  for (const c of board) suits[c[1]] = (suits[c[1]] || 0) + 1;
  const maxSuit = Math.max(...Object.values(suits));
  const sorted = [...new Set(ranks)].sort((a, b) => a - b);
  let connected = 0;
  for (let i = 1; i < sorted.length; i++) if (sorted[i] - sorted[i - 1] <= 2) connected++;
  const paired = sorted.length < board.length;
  const wet = maxSuit >= 2 && board.length < 5 || maxSuit >= 3 || connected >= 2;
  return { wet: wet && !paired, paired, maxSuit };
}

// ---------- the decision ----------
function decide(t, id) {
  const h = t.hand, hp = h.ps[id], p = t.player(id), L = t.legalActions(id);
  const R = Math.random, bb = t.bb, stack = p.stack, pot = L.pot, toCall = L.toCall;
  const jitter = () => (R() - 0.5) * 0.03;
  const check = () => (L.canCheck ? { type: 'check' } : { type: 'fold' });
  const call = () => (toCall >= stack ? { type: 'allin' } : L.canCheck ? { type: 'check' } : { type: 'call' });
  const raiseTo = to => {
    if (!L.canRaise) return call();
    to = Math.round(Math.max(L.minRaiseTo, Math.min(L.maxRaiseTo, to)));
    // commit: if this puts in most of the stack, or leaves too little behind to play, just shove
    if (to >= L.maxRaiseTo || (to - hp.bet) >= stack * 0.45 || stack - (to - hp.bet) < (pot + to) * 0.3) return { type: 'allin' };
    return { type: 'raise', amount: to };
  };
  const read = preflopRead(t, h);
  const opps = h.order.filter(x => x !== id && !h.ps[x].folded);
  const dead = new Set([...hp.cards, ...h.board]);

  // ===== pre-flop =====
  if (!h.board.length) {
    const me = pctOf(hp.cards) + jitter();
    const pos = position(h, id);
    const odds = toCall / (pot + toCall);
    const effBB = Math.min(stack + hp.bet, ...opps.map(o => t.player(o).stack + h.ps[o].bet)) / bb;
    // facing an all-in (or a call that would put us all-in): it's an equity question against their likely range
    const lastAgg = read.aggressor;
    if (toCall > 0 && (toCall >= stack * 0.5 || (lastAgg && h.ps[lastAgg].allIn))) {
      const shoveBB = (h.ps[lastAgg] ? h.ps[lastAgg].bet : L.currentBet) / bb;
      const width = read.raises >= 2 ? Math.max(0.025, Math.min(0.1, 2.2 / shoveBB)) : Math.max(0.03, Math.min(0.5, 3.5 / shoveBB));
      const eq = equityVs(hp.cards, [], d => [sampleHand(0, width, d)], 500);
      if (eq >= odds + 0.01) return toCall >= stack ? { type: 'allin' } : (me < 0.012 && L.canRaise ? { type: 'allin' } : call());
      return check();
    }
    if (read.raises === 0) {
      if (read.limpers === 0 && !L.canCheck) {
        // open-raise (or fold): mixed at the edge of the range
        const op = openPct(pos);
        const edge = 0.025;
        if (me < op - edge || (me < op + edge && R() < (op + edge - me) / (2 * edge))) {
          const size = pos === 'hu' ? 2.5 : pos === 1 ? 3 : effBB < 25 ? 2.1 : 2.3;
          return raiseTo(bb * size);
        }
        // the small blind completes some extra hands against the big blind
        if (pos === 1 && me < 0.6 && R() < 0.3) return call();
        return { type: 'fold' };
      }
      // limped pot: raise (isolate) strong hands, otherwise check the option / over-limp playable ones
      const iso = L.canCheck ? 0.14 : 0.1;
      if (me < iso) return raiseTo(L.currentBet * (3 + read.limpers) + (L.canCheck ? 0 : bb));
      if (L.canCheck) return { type: 'check' };
      if (me < 0.3 && toCall <= bb) return call();
      return { type: 'fold' };
    }
    if (read.raises === 1) {
      // facing an open
      const po = openPct(read.openerPos);
      const v3 = Math.max(0.025, Math.min(0.065, po * 0.13));
      let callHi;
      if (pos === 0) callHi = Math.max(0.15, Math.min(0.58, po * 1.05 + 0.08 - (L.currentBet / bb - 2.5) * 0.05));
      else if (pos === 1) callHi = v3 + 0.03;
      else callHi = Math.max(0.05, Math.min(0.2, po * 0.5));
      if (read.callers > 0) { callHi *= 0.75; }
      const ip = pos !== 0 && pos !== 1;
      const threeTo = L.currentBet * (ip ? 3 : 3.8) + read.callers * L.currentBet;
      // 3-bet: the shared range, wider the later the opener sits
      if (R() < threeBetFreq(hp.cards, h, read.opener)) return raiseTo(threeTo);
      if (me < callHi) return toCall <= stack * 0.25 ? call() : (me < 0.08 ? call() : { type: 'fold' });
      return check();
    }
    if (read.raises === 2) {
      // facing a 3-bet: 4-bet value (and a few bluffs), call a band, fold the rest
      const wasOpener = read.opener === id;
      const v4 = 0.025, cont = wasOpener ? Math.max(0.05, Math.min(0.15, openPct(pos) * 0.4)) : 0.035;
      if (me < v4) return raiseTo(L.currentBet * 2.3);
      if (me < cont) return toCall <= stack * 0.3 ? call() : (me < 0.045 ? call() : { type: 'fold' });
      if (wasOpener && me < cont + 0.02 && R() < 0.3) return raiseTo(L.currentBet * 2.3);
      return check();
    }
    // facing a 4-bet or more: only the very top continues (shoving the best)
    if (me < 0.012) return { type: 'allin' };
    if (me < 0.03) return toCall <= stack * 0.35 ? call() : { type: 'allin' };
    return check();
  }

  // ===== post-flop =====
  const board = h.board, street = board.length, tex = texture(board);
  const myRange = read.ranges[id] || [0, 1];
  const u = Math.min(1, Math.max(0, percentileInRange(hp.cards, board, myRange, new Set(board)) + jitter()));
  // the strongest-looking opponent range is the one that matters most
  const oppRanges = opps.map(o => read.ranges[o] || [0, 1]);
  const villain = oppRanges.reduce((a, r) => (r[1] < a[1] ? r : a), oppRanges[0] || [0, 1]);
  const multi = opps.length;
  const aggressor = read.aggressor === id;

  if (L.canCheck) {
    // betting decision
    const adv = rangeAdvantage(myRange, villain, board, new Set(board));
    let size = street === 5 ? 0.75 : street === 4 ? (tex.wet ? 0.7 : 0.5) : (tex.wet ? 0.66 : 0.33);
    if (street === 5 && u > 0.96 && adv > 0.55 && R() < 0.3) size = 1.25;           // river overbets with the nuts…
    let F = Math.max(0.12, Math.min(0.85, 0.5 + 2.2 * (adv - 0.5)));
    if (size <= 0.4) F = Math.min(0.9, F * 1.25);                                     // small bets go in more often
    if (!aggressor) F *= adv > 0.6 ? 0.7 : 0.35;                                       // rarely lead into the aggressor
    if (multi > 1) F *= Math.pow(0.6, multi - 1);
    const bluffShare = size / (1 + 2 * size);
    const valueCut = 1 - F * (1 - bluffShare), bluffCut = F * bluffShare;
    const betTo = pot * size;
    if (u >= valueCut) {
      if (street === 3 && u > 0.97 && R() < 0.12) return { type: 'check' };         // the odd slow-play
      return raiseTo(betTo);
    }
    // bluffs come from the bottom of the range: draws on the flop/turn, pure air on the river
    if (street < 5) {
      const outs = drawOuts(hp.cards, board);
      if (outs >= 8 && R() < Math.min(0.85, bluffCut * 4)) return raiseTo(betTo);
      if (u < 0.3 && R() < bluffCut * 0.9) return raiseTo(betTo);
    } else if (u < Math.max(0.12, bluffCut * 1.4) && R() < 0.7) return raiseTo(betTo);
    return { type: 'check' };
  }

  // facing a bet: defend by minimum defence frequency, sanity-checked against real equity
  const betFrac = toCall / Math.max(1, pot - toCall);
  const odds = toCall / (pot + toCall);
  const mdf = 1 / (1 + betFrac);
  // who bet (or raised) on this street: their range is now value + bluffs; the others are still in with theirs
  const lastBet = (h.actions || []).filter(a => a.street === h.street && a.t === 'act' && ['bet', 'raise', 'allin'].includes(a.action)).slice(-1)[0];
  const bettorId = lastBet && opps.includes(lastBet.id) ? lastBet.id : opps[0];
  const sampler = bettingRange(read.ranges[bettorId] || villain, board, dead, betFrac);
  const rest = opps.filter(o => o !== bettorId).map(o => read.ranges[o] || [0, 1]);
  const eq = equityVs(hp.cards, board, d => {
    const hs = [sampler(d)];
    for (const r of rest) { const dd = new Set([...d, ...hs.flat()]); hs.push(sampleHand(r[0], r[1], dd)); }
    return hs;
  }, 300);
  const committed = stack - toCall < (pot + toCall) * 0.25;
  // raise: the very top for value, plus some strong draws as bluffs (not on the river)
  if (u >= 1 - mdf * 0.16 && eq > 0.6) return raiseTo(L.currentBet * 3 + (pot - toCall) * 0.25);
  if (street < 5 && drawOuts(hp.cards, board) >= 12 && R() < 0.3 && !committed) return raiseTo(L.currentBet * 3);
  if (committed && eq >= odds) return call();
  const defend = multi > 1 ? Math.pow(mdf, 1.6) : mdf;
  if (u >= 1 - defend && eq >= odds * 0.75) return call();
  if (eq >= odds + 0.04) return call();
  return { type: 'fold' };
}

module.exports = { threeBetFreq, threeBetPct, openerLateness, THREE_BET_CORE_PCT, decide, pctOf, preflopRead, position, openPct, drawOuts, RANKING, BAND, sampleHand, equityVs, bettingRange, texture, percentileInRange };
