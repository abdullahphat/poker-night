// Player profiles for practising exploits. Each one plays a recognisable style with deliberate leaks:
//   REG     the GTO-style Pro (gto.js): balanced, hard to exploit
//   TAG     tight-aggressive: tighter than GTO, bets value and strong draws hard, few pure bluffs, folds marginal
//           hands to pressure
//   NIT     tight-passive: plays very few hands, mostly calls, bets only the nuts-ish, folds to aggression
//   LAG     loose-aggressive: wide opens, light 3-bets, lots of semi-bluffs and bluffs
//   FISH    loose-passive: limps and calls far too wide, rarely raises, hates folding any pair or draw
//   MANIAC  very loose, very aggressive: raises almost everything, overbets, bluffs constantly
// They read the same things a real player could (their cards, the board, the betting) and use the same range
// estimates as the Pro, then apply their own (flawed) thresholds.
const G = require('./gto');
const { eval7, toInt } = require('./game');

const PROFILES = {
  reg:    { key: 'reg', label: 'REG', icon: '🧠', names: ['Nash', 'Pio', 'Sigma', 'Vector'], blurb: 'GTO-style regular' },
  tag:    { key: 'tag', label: 'TAG', icon: '🦈', names: ['Tom', 'Tess', 'Ty'], blurb: 'tight-aggressive',
    open: 0.78, limp: 0, threeBet: 1.0, callWidth: 0.65, contWidth: 0.8, allinAdj: 0.03,
    valueCut: 0.66, passive: 0.05, semi: 0.75, bluff: 0.05, callFactor: 1.15, raiseCut: 0.78, raiseVal: 0.6, bluffRaise: 0.02, size: [0.6, 0.75] },
  nit:    { key: 'nit', label: 'NIT', icon: '🪨', names: ['Rocky', 'Nora', 'Ned'], blurb: 'tight-passive',
    open: 0.45, limp: 0.03, threeBet: 0.35, callWidth: 0.7, contWidth: 0.45, allinAdj: 0.1,
    valueCut: 0.8, passive: 0.45, semi: 0.1, bluff: 0.01, callFactor: 1.4, raiseCut: 0.9, raiseVal: 0.25, bluffRaise: 0, size: [0.4, 0.55] },
  lag:    { key: 'lag', label: 'LAG', icon: '🔥', names: ['Leo', 'Lola', 'Lars'], blurb: 'loose-aggressive',
    open: 1.5, limp: 0, threeBet: 2.0, callWidth: 1.25, contWidth: 1.3, allinAdj: -0.01,
    valueCut: 0.55, passive: 0.05, semi: 0.85, bluff: 0.3, callFactor: 0.95, raiseCut: 0.7, raiseVal: 0.55, bluffRaise: 0.1, size: [0.55, 0.85] },
  fish:   { key: 'fish', label: 'FISH', icon: '🐟', names: ['Phil', 'Gill', 'Finn'], blurb: 'loose-passive',
    open: 0.3, limp: 0.5, threeBet: 0.25, callWidth: 2.6, contWidth: 2.2, allinAdj: -0.07, station: true,
    valueCut: 0.78, passive: 0.5, semi: 0.12, bluff: 0.03, callFactor: 0.55, raiseCut: 0.92, raiseVal: 0.15, bluffRaise: 0, size: [0.25, 0.45] },
  maniac: { key: 'maniac', label: 'MANIAC', icon: '🤪', names: ['Max', 'Mo', 'Mia'], blurb: 'very loose, very aggressive',
    open: 2.4, limp: 0, threeBet: 4.5, callWidth: 1.6, contWidth: 2.2, allinAdj: -0.08,
    valueCut: 0.42, passive: 0, semi: 1, bluff: 0.55, callFactor: 0.8, raiseCut: 0.6, raiseVal: 0.8, bluffRaise: 0.25, size: [0.9, 1.6], shove: 0.08 },
};
const KEYS = ['reg', 'tag', 'nit', 'lag', 'fish', 'maniac'];

// ---- post-flop aggression with good hands ----
// How strong a "top pair or better" hand is, 0..1, for deciding how often to bet or raise with it; null if it isn't
// top pair or better (made with your own cards).
//   top pair: by kicker, from the best possible kicker (1: AK on a K-high board) to the worst (0: K2)
//   overpair: 0.6 for the lowest overpair up to 1 for aces
//   two pair with both cards, sets, trips, straights, flushes and better (using your cards): 1
const RK = c => '23456789TJQKA'.indexOf(c[0]) + 2;
function madeStrength(hole, board) {
  const h = hole.map(RK), b = board.map(RK), top = Math.max(...b);
  const cat = c => Math.floor(c / 16 ** 5);
  const ev = cs => eval7(cs.map(toInt));
  // a straight or better that your cards improve on the board's own
  if (board.length >= 5 ? cat(ev([...hole, ...board])) >= 4 && ev([...hole, ...board]) > ev(board) : cat(ev([...hole, ...board])) >= 4) return 1;
  if (h[0] === h[1]) {
    if (b.includes(h[0])) return 1;                                       // a set
    if (h[0] > top) return 0.6 + 0.4 * (h[0] - top - 1) / Math.max(1, 14 - top - 1);   // an overpair
    return null;
  }
  const hits = h.filter(r => b.includes(r));
  if (hits.length === 2) return 1;                                        // two pair with both cards
  if (hits.length === 1 && b.filter(r => r === hits[0]).length >= 2) return 1;   // trips
  if (h.includes(top)) {                                                  // top pair: how good is the kicker?
    const kick = h[0] === top ? h[1] : h[0];
    const kickers = [];
    for (let r = 14; r >= 2; r--) if (r !== top) kickers.push(r);
    return 1 - kickers.indexOf(kick) / (kickers.length - 1);
  }
  return null;
}
// How often this player type goes for the aggressive line (bet, or raise a bet) after the flop with a top pair or
// better hand or a draw of 8+ outs; null when the hand is neither (they play it their usual way).
//   FISH and MANIAC: every time.
//   TAG and LAG: about half the time overall, tapering with strength: AK on a K-high board 100%, K2 about 5%;
//   draws from about 25% (8 outs) up to 90% (big combo draws).
function aggroFreq(key, hole, board, outs) {
  if (!['fish', 'maniac', 'tag', 'lag'].includes(key)) return null;
  const m = madeStrength(hole, board);
  const draw = board.length < 5 && outs >= 8;
  if (m === null && !draw) return null;
  if (key === 'fish' || key === 'maniac') return 1;
  const fm = m === null ? 0 : 0.05 + 0.95 * m;
  const fd = draw ? Math.min(0.9, 0.25 + (outs - 8) * 0.12) : 0;
  return Math.max(fm, fd);
}

function decide(t, id, prof) {
  const P = PROFILES[prof] || PROFILES.tag;
  const h = t.hand, hp = h.ps[id], p = t.player(id), L = t.legalActions(id);
  const R = Math.random, bb = t.bb, stack = p.stack, pot = L.pot, toCall = L.toCall;
  const odds = toCall > 0 ? toCall / (pot + toCall) : 0;
  const check = () => (L.canCheck ? { type: 'check' } : { type: 'fold' });
  const call = () => (toCall >= stack ? { type: 'allin' } : L.canCheck ? { type: 'check' } : { type: 'call' });
  const raiseTo = to => {
    if (!L.canRaise) return call();
    to = Math.round(Math.max(L.minRaiseTo, Math.min(L.maxRaiseTo, to)));
    if (to >= L.maxRaiseTo || (to - hp.bet) >= stack * 0.6) return { type: 'allin' };
    return { type: 'raise', amount: to };
  };
  const read = G.preflopRead(t, h);
  const opps = h.order.filter(x => x !== id && !h.ps[x].folded);
  const jitter = () => (R() - 0.5) * 0.04;

  // ===== pre-flop =====
  if (!h.board.length) {
    const me = G.pctOf(hp.cards) + jitter();
    const pos = G.position(h, id);
    const lastAgg = read.aggressor;
    // the maniac just shoves some hands
    if (P.shove && L.canRaise && me < 0.6 && R() < P.shove) return { type: 'allin' };
    // facing an all-in / a call for most of the stack
    if (toCall > 0 && (toCall >= stack * 0.5 || (lastAgg && h.ps[lastAgg].allIn))) {
      const shoveBB = (h.ps[lastAgg] ? h.ps[lastAgg].bet : L.currentBet) / bb;
      const width = read.raises >= 2 ? Math.max(0.025, Math.min(0.12, 2.2 / shoveBB)) : Math.max(0.03, Math.min(0.5, 3.5 / shoveBB));
      const eq = G.equityVs(hp.cards, [], d => [G.sampleHand(0, width, d)], 400);
      return eq >= odds + P.allinAdj ? (toCall >= stack ? { type: 'allin' } : call()) : check();
    }
    if (read.raises === 0) {
      if (read.limpers === 0 && !L.canCheck) {
        // every type scales its opens from the GTO baseline (UTG 13% ... SB 65%)
        const range = Math.min(0.92, G.openPct(pos) * P.open);
        if (me < range) return raiseTo(bb * (P.key === 'maniac' ? 3 + R() * 3 : P.key === 'fish' ? 3 : 2.5));
        if (P.limp && me < Math.min(0.92, range + P.limp + (pos === 1 ? 0.2 : 0))) return call();
        return { type: 'fold' };
      }
      // limped pot
      const iso = Math.min(0.9, 0.12 * P.open * (P.key === 'maniac' ? 2 : 1));
      if (me < iso) return raiseTo(L.currentBet * (3.5 + read.limpers) + (L.canCheck ? 0 : bb));
      if (L.canCheck) return { type: 'check' };
      if (me < Math.min(0.9, 0.3 * P.callWidth) && toCall <= bb * 2) return call();
      return { type: 'fold' };
    }
    if (read.raises === 1) {
      const po = G.openPct(read.openerPos);
      const v3 = Math.min(0.45, Math.max(0.02, po * 0.13) * P.threeBet);
      let callHi = pos === 0 ? Math.min(0.85, (po + 0.08) * P.callWidth) : Math.min(0.75, Math.max(0.05, po * 0.45) * P.callWidth);
      if (read.callers > 0 && P.key !== 'fish') callHi *= 0.8;
      // TAG and LAG 3-bet the shared range (ATs+ KJs+ QJs JTs AQo+ ½KQo TT+ against the earliest open, widening
      // to 20% for the big blind against a small-blind open); the others keep their own style
      const shared = P.key === 'tag' || P.key === 'lag';
      if (shared) {
        if (R() < G.threeBetFreq(hp.cards, h, read.opener)) return raiseTo(L.currentBet * 3.2);
        if (me < v3 + callHi) return toCall <= stack * 0.3 ? call() : check();
        return check();
      }
      if (me < v3) return raiseTo(L.currentBet * (P.key === 'maniac' ? 4 + R() * 2 : 3.2));
      if (me < v3 + callHi) return toCall <= stack * (P.key === 'nit' ? 0.12 : 0.3) ? call() : check();
      if (P.bluff > 0.2 && me < v3 + callHi + 0.1 && R() < P.bluff) return raiseTo(L.currentBet * 3.2);   // light 3-bets
      return check();
    }
    // facing a 3-bet or more
    const top = (read.raises === 2 ? 0.025 : 0.012) * P.threeBet;
    const cont = (read.raises === 2 ? 0.08 : 0.03) * P.contWidth;
    if (me < Math.min(0.3, top)) return read.raises >= 3 ? { type: 'allin' } : raiseTo(L.currentBet * 2.4);
    if (me < Math.min(0.6, top + cont)) return toCall <= stack * 0.4 ? call() : (P.allinAdj < 0 ? call() : check());
    if (P.key === 'maniac' && R() < 0.25) return { type: 'allin' };
    return check();
  }

  // ===== post-flop =====
  const board = h.board, street = board.length;
  const dead = new Set([...hp.cards, ...board]);
  const oppRanges = opps.map(o => read.ranges[o] || [0, 1]);
  const outs = street < 5 ? G.drawOuts(hp.cards, board) : 0;
  const multi = opps.length;
  // how good my hand is right now against what they're likely to hold
  const eqAll = G.equityVs(hp.cards, board, d => oppRanges.map(r => { const s = G.sampleHand(r[0], r[1], d); s.forEach(c => d.add(c)); return s; }), 260);
  const eq = Math.pow(eqAll, 1 / multi);            // per-opponent strength, so multiway pots aren't all "weak"
  const size = () => P.size[0] + R() * (P.size[1] - P.size[0]);

  // top pair or better, or a big draw: fish and maniacs always bet or raise it; TAGs and LAGs some of the time,
  // more the stronger it is (when they don't, they just check or call)
  const ag = aggroFreq(P.key, hp.cards, board, outs);
  if (ag !== null) {
    if (L.canRaise && R() < ag) return L.canCheck ? raiseTo(pot * size()) : raiseTo(L.currentBet * (P.key === 'maniac' ? 3.5 : 2.8) + (pot - toCall) * 0.2);
    if (L.canCheck) return { type: 'check' };
    const eqB = eqAll;
    if (P.key === 'fish' || eqB >= odds * P.callFactor || outs >= 8 && odds < 0.35) return call();
    return { type: 'fold' };
  }

  if (L.canCheck) {
    if (eq >= P.valueCut + (multi - 1) * 0.04 + jitter()) {
      if (R() < P.passive) return { type: 'check' };                     // passive players slow-play / check-call
      return raiseTo(pot * size());
    }
    if (outs >= 8 && R() < P.semi) return raiseTo(pot * size());
    if (eq < 0.4 && R() < P.bluff / multi) return raiseTo(pot * size());
    return { type: 'check' };
  }

  // facing a bet: how they judge it is where the leaks are
  const betFrac = toCall / Math.max(1, pot - toCall);
  const lastBet = (h.actions || []).filter(a => a.street === h.street && a.t === 'act' && ['bet', 'raise', 'allin'].includes(a.action)).slice(-1)[0];
  const bettorId = lastBet && opps.includes(lastBet.id) ? lastBet.id : opps[0];
  // good players credit the bettor with a betting range; fish and maniacs don't
  const eqBet = P.key === 'fish' || P.key === 'maniac' ? eqAll : (() => {
    const sampler = G.bettingRange(read.ranges[bettorId] || [0, 1], board, dead, betFrac);
    const rest = opps.filter(o => o !== bettorId).map(o => read.ranges[o] || [0, 1]);
    return G.equityVs(hp.cards, board, d => { const hs = [sampler(d)]; for (const r of rest) { const s = G.sampleHand(r[0], r[1], new Set([...d, ...hs.flat()])); hs.push(s); } return hs; }, 260);
  })();
  if (eqBet >= P.raiseCut && R() < P.raiseVal) return raiseTo(L.currentBet * (P.key === 'maniac' ? 3.5 : 2.8) + (pot - toCall) * 0.2);
  if (outs >= 8 && R() < P.semi * 0.3) return raiseTo(L.currentBet * 3);
  if (R() < P.bluffRaise / multi && eqBet < 0.3) return raiseTo(L.currentBet * 3);
  if (eqBet >= odds * P.callFactor) return call();
  // the fish calls down with any pair or any draw
  if (P.station && (outs >= 4 || eqAll > 0.3) && toCall <= stack * 0.6) return call();
  return { type: 'fold' };
}

module.exports = { PROFILES, KEYS, decide, madeStrength, aggroFreq };
