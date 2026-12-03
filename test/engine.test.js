'use strict';
// Run with: node test/engine.test.js
const assert = require('assert');
const { Table, bestHand, compareRanks } = require('../game');

let passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok -', name); }

const H = cards => bestHand(cards.split(' '));

test('hand names', () => {
  assert.strictEqual(H('Ah Kh Qh Jh Th 2c 3d').name, 'Royal flush');
  assert.strictEqual(H('5h 4h 3h 2h Ah Kc Kd').name, 'Straight flush, Five high');
  assert.strictEqual(H('9c 9d 9h 9s 2c 3d 4h').name, 'Four Nines');
  assert.strictEqual(H('Kc Kd Kh 2s 2c 3d 4h').name, 'Full house, Kings full of Twos');
  assert.strictEqual(H('Ac 9c 7c 4c 2c Kd Qh').name, 'Flush, Ace high');
  assert.strictEqual(H('Ac 2d 3h 4s 5c Kd Kh').name, 'Straight, Five high');
  assert.strictEqual(H('Tc Jd Qh Ks Ac 2d 2h').name, 'Straight, Ace high');
  assert.strictEqual(H('7c 7d 7h As Kc 2d 3h').name, 'Three Sevens');
  assert.strictEqual(H('Jc Jd 4h 4s Ac 2d 3h').name, 'Two pair, Jacks and Fours');
  assert.strictEqual(H('Qc Qd 9h 7s 5c 3d 2h').name, 'Pair of Queens');
  assert.strictEqual(H('Ac Jd 9h 7s 5c 3d 2h').name, 'Ace high');
});

test('hand comparisons and kickers', () => {
  const c = (a, b) => Math.sign(compareRanks(H(a).rank, H(b).rank));
  assert.strictEqual(c('Ac Ad Kh 7s 5c 3d 2h', 'As Ah Qh 7s 5c 3d 2h'), 1);  // kicker
  assert.strictEqual(c('Ac Ad Kh Ks 5c 3d 2h', 'As Ah Kc Kd 4c 3d 2h'), 1);  // 5th card
  assert.strictEqual(c('6c 2d 3h 4s 5c Kd Kh', 'Ac 2d 3h 4s 5c Kd Kh'), 1);  // 6-high beats wheel
  assert.strictEqual(c('Ac Kc 2h 3s 9d 9h 9s', 'Ad Kd 2c 3c 9d 9h 9s'), 0);  // split
  assert.strictEqual(c('2c 2d 2h 3s 3c Ad Kh', 'Ac Ad Ah Ks Qc 3d 2h'), 1);  // boat > trips
});

function makeTable(stacks, sb = 1, bb = 2, opts = {}) {
  const t = new Table({ id: 'TEST', smallBlind: sb, bigBlind: bb, buyIn: 100, ...opts });
  const ps = stacks.map((s, i) => { const p = t.addPlayer('P' + i, 'tok' + i); p.stack = s; p.bought = s; return p; });
  return { t, ps };
}
const chips = t => t.players.reduce((s, p) => s + p.stack, 0) + (t.handActive() ? t.potTotal() : 0);

test('blinds and action order, 3 players', () => {
  const { t, ps } = makeTable([100, 100, 100]);
  t.startHand();
  const h = t.hand;
  // Dealer is seat 0, SB seat 1, BB seat 2, first to act is the dealer.
  assert.strictEqual(h.dealerId, ps[0].id);
  assert.strictEqual(h.ps[ps[1].id].bet, 1);
  assert.strictEqual(h.ps[ps[2].id].bet, 2);
  assert.strictEqual(h.toAct, ps[0].id);
  t.act(ps[0].id, 'call');
  t.act(ps[1].id, 'call');
  assert.strictEqual(h.toAct, ps[2].id); // big blind gets the option
  t.act(ps[2].id, 'check');
  assert.strictEqual(h.street, 'flop');
  assert.strictEqual(h.board.length, 3);
  assert.strictEqual(h.toAct, ps[1].id); // SB acts first post-flop
});

test('heads-up: dealer posts SB and acts first preflop, last postflop', () => {
  const { t, ps } = makeTable([100, 100]);
  t.startHand();
  const h = t.hand;
  assert.strictEqual(h.dealerId, ps[0].id);
  assert.strictEqual(h.ps[ps[0].id].bet, 1);
  assert.strictEqual(h.toAct, ps[0].id);
  t.act(ps[0].id, 'call');
  t.act(ps[1].id, 'check');
  assert.strictEqual(h.street, 'flop');
  assert.strictEqual(h.toAct, ps[1].id);
});

test('min-raise rules', () => {
  const { t, ps } = makeTable([100, 100, 100]);
  t.startHand();
  assert.throws(() => t.act(ps[0].id, 'raise', 3), /Minimum is £0.04/);
  t.act(ps[0].id, 'raise', 10);              // raise of 8
  const legal = t.legalActions(ps[1].id);
  assert.strictEqual(legal.minRaiseTo, 18);  // must raise by at least 8 more
  assert.strictEqual(legal.toCall, 9);
});

test('fold to a raise wins uncontested and returns uncalled bet', () => {
  const { t, ps } = makeTable([100, 100, 100]);
  t.startHand();
  t.act(ps[0].id, 'raise', 20);
  t.act(ps[1].id, 'fold');
  t.act(ps[2].id, 'fold');
  assert.strictEqual(t.hand.street, 'done');
  assert.strictEqual(ps[0].stack, 103);
  assert.strictEqual(chips(t), 300);
});

test('side pots with three all-ins', () => {
  // P0 has 20, P1 has 50, P2 has 100. All go all-in preflop.
  const { t, ps } = makeTable([20, 50, 100]);
  t.startHand();
  const h = t.hand;
  // Rig the cards: P0 best, P1 second, P2 worst.
  h.ps[ps[0].id].cards = ['Ah', 'Ad'];
  h.ps[ps[1].id].cards = ['Kh', 'Kd'];
  h.ps[ps[2].id].cards = ['7c', '2d'];
  h.deck = h.deck.filter(c => !['Ah', 'Ad', 'Kh', 'Kd', '7c', '2d', 'As', 'Ks', 'Ac', 'Kc'].includes(c));
  h.deck.push('3s', '9c', '8h', 'Jd', 'Qs', '4c', '5d', '6h', 'Td'); // burns + board from the end
  t.act(ps[0].id, 'allin');
  t.act(ps[1].id, 'allin');
  t.act(ps[2].id, 'call');
  assert.strictEqual(h.street, 'done');
  const r = h.results;
  assert.strictEqual(r.pots.length, 2);
  assert.strictEqual(r.pots[0].amount, 60);  // 20 x 3
  assert.strictEqual(r.pots[1].amount, 60);  // 30 x 2
  assert.strictEqual(ps[0].stack, 60);
  assert.strictEqual(ps[1].stack, 60);
  assert.strictEqual(ps[2].stack, 50);       // uncalled 50 returned
  assert.strictEqual(chips(t), 170);
});

test('view never leaks other players cards', () => {
  const { t, ps } = makeTable([100, 100, 100]);
  t.startHand();
  const v = t.view(ps[0].id);
  for (const s of v.seats) {
    if (s.id === ps[0].id) assert.notDeepStrictEqual(s.cards, ['??', '??']);
    else assert.deepStrictEqual(s.cards, ['??', '??']);
  }
  const json = JSON.stringify(v);
  for (const p of ps.slice(1)) for (const c of t.hand.ps[p.id].cards) {
    assert.ok(!json.includes(`"${c}"`) || t.hand.ps[ps[0].id].cards.includes(c), 'leaked ' + c);
  }
  assert.ok(!json.includes('deck'));
});

test('player leaving mid-hand folds them', () => {
  const { t, ps } = makeTable([100, 100, 100]);
  t.startHand();
  t.removePlayer(ps[2].id); // BB leaves while it's P0's turn
  t.act(ps[0].id, 'call');
  t.act(ps[1].id, 'fold');
  assert.strictEqual(t.hand.street, 'done');
  assert.strictEqual(t.players.length, 2);
});

test('turn timer: checks if free, otherwise folds, then sits player out', () => {
  const { t, ps } = makeTable([100, 100, 100]);
  t.startHand();
  t.hand.deadline = Date.now() - 1;
  assert.ok(t.timeout());
  assert.ok(t.hand.ps[ps[0].id].folded);
  assert.ok(ps[0].sittingOut);
  t.act(ps[1].id, 'call');
  t.hand.deadline = Date.now() - 1;
  t.timeout(); // BB could check for free
  assert.ok(!t.hand.ps[ps[2].id].folded);
  assert.strictEqual(t.hand.street, 'flop');
});

test('money formatting', () => {
  const { money } = require('../game');
  assert.strictEqual(money(1), '£0.01');
  assert.strictEqual(money(150), '£1.50');
  assert.strictEqual(money(2500), '£25');
  assert.strictEqual(money(123456789), '£1,234,567.89');
});

test('events tell the story of a hand in order, without leaking cards', () => {
  const { t, ps } = makeTable([100, 100, 100]);
  t.startHand();
  t.act(ps[0].id, 'call'); t.act(ps[1].id, 'call'); t.act(ps[2].id, 'check');
  const types = t.events.map(e => e.t);
  assert.deepStrictEqual(types, ['start', 'blind', 'blind', 'deal', 'act', 'act', 'act', 'collect', 'board']);
  assert.strictEqual(t.events.at(-1).cards.length, 3);
  const json = JSON.stringify(t.events);
  for (const p of ps) for (const c of t.hand.ps[p.id].cards) if (!t.hand.board.includes(c)) assert.ok(!json.includes(`"${c}"`));
  assert.ok(t.hand.deadline > Date.now() + 30000, 'turn timer includes animation time');
});

test('all-in preflop reveals hands before the board runs out', () => {
  const { t, ps } = makeTable([100, 100]);
  t.startHand();
  t.act(ps[0].id, 'allin'); t.act(ps[1].id, 'call');
  const types = t.events.map(e => e.t);
  assert.deepStrictEqual(types.slice(-6), ['collect', 'reveal', 'board', 'board', 'board', 'win']);
  const i = types.indexOf('reveal');
  assert.ok(i > 0 && i < types.indexOf('board'));
  assert.ok(t.events.filter(e => e.t === 'board').every(e => e.runout));
});

test('uncalled part of a big all-in comes back before the board runs out', () => {
  const { t, ps } = makeTable([300, 100]);
  t.startHand();                       // P0 is dealer/SB heads-up
  t.act(ps[0].id, 'allin');            // 300 in
  t.act(ps[1].id, 'call');             // all-in for 100
  const types = t.events.map(e => e.t);
  const iRefund = types.indexOf('refund');
  assert.ok(iRefund > 0 && iRefund < types.indexOf('collect') && iRefund < types.indexOf('board'), types.join());
  const ref = t.events[iRefund];
  assert.strictEqual(ref.amount, 200);
  assert.ok(ref.fromBet);
  assert.strictEqual(t.events.find(e => e.t === 'collect').collected, 200);
  assert.strictEqual(types.filter(x => x === 'refund').length, 1);
  assert.strictEqual(ps[0].stack + ps[1].stack, 400);
});

test('rebuy adds 100 big blinds between hands, not mid-hand', () => {
  const { t, ps } = makeTable([1000, 100], 1, 2);
  t.startHand();
  const inHand = ps.find(p => t.hand.toAct === p.id);
  const other = ps.find(p => p !== inHand);
  assert.throws(() => t.rebuy(inHand.id), /once this hand is over/);
  t.act(inHand.id, 'fold');
  const before = other.stack;
  if (other.stack < inHand.stack) { t.rebuy(other.id); assert.strictEqual(other.stack, before + 200); }
  else { t.rebuy(inHand.id); assert.strictEqual(inHand.bought, 1000 + 200); }
});

test('when bust: rebuy a fresh 100 BB or match the chip leader', () => {
  const { t, ps } = makeTable([0, 750, 300], 1, 2);
  assert.strictEqual(t.view(ps[0].id).you.matchLeader, 750);
  assert.strictEqual(t.rebuy(ps[0].id, 'leader'), 750);
  assert.strictEqual(ps[0].stack, 750);
  assert.throws(() => t.rebuy(ps[0].id, '100'), /no chips left/, 'only when bust');
  assert.strictEqual(t.view(ps[0].id).you.matchLeader, 0);
  ps[2].stack = 0;
  assert.strictEqual(t.rebuy(ps[2].id, '100'), 200);
});

test('rebuys never take you past the chip leader', () => {
  const { t, ps } = makeTable([150, 100, 40], 1, 2);
  assert.strictEqual(t.rebuyMax(ps[0].id), 0);                       // the chip leader can't top up
  assert.throws(() => t.rebuy(ps[0].id), /chip leader/);
  assert.strictEqual(t.rebuy(ps[1].id), 50);                         // 100 -> 150, level with the leader
  assert.strictEqual(ps[1].stack, 150);
  assert.strictEqual(t.rebuy(ps[2].id), 110);                        // 40 -> 150
  const { t: t2, ps: q } = makeTable([5000, 0], 1, 2);
  assert.strictEqual(t2.rebuy(q[1].id), 200);                        // still capped at 100 BB
  assert.strictEqual(t2.view(q[1].id).you.rebuyMax, 200);
  // the chip leader leaves and everyone left is bust: they can still rebuy a full 100 BB
  const { t: t3, ps: r } = makeTable([0, 0, 500], 1, 2);
  t3.removePlayer(r[2].id);
  assert.strictEqual(t3.rebuyMax(r[0].id), 200);
});

test('getting stacked lets the loser pick one revenge, aimed at whoever stacked them', () => {
  let done = false;
  for (let i = 0; i < 200 && !done; i++) {
    const { t, ps } = makeTable([100, 300, 300], 1, 2, { showEquity: false });
    ps.forEach(p => { p.connected = 1; });
    t.startHand();
    while (t.handActive()) t.act(t.hand.toAct, ps[0].id === t.hand.toAct || ps[1].id === t.hand.toAct ? 'allin' : 'fold');
    if (ps[0].stack !== 0) { assert.ok(!t.hand.stacked.some(x => x.id === ps[0].id)); continue; }
    done = true;
    const s = t.hand.stacked.find(x => x.id === ps[0].id);
    assert.ok(s, 'busted player is listed as stacked');
    assert.strictEqual(s.by, ps[1].id);
    assert.ok(!t.revengePending(), 'the next hand never waits for the pick (revenge plays over the game)');
    assert.ok(t.revengeFor(ps[0].id), 'but the offer is open');
    assert.throws(() => t.revenge(ps[1].id, 'poo'), /only for the player/);
    assert.throws(() => t.revenge(ps[0].id, 'banana'), /Unknown revenge/);
    t.revenge(ps[0].id, 'gun');
    const ev = t.events.at(-1);
    assert.deepStrictEqual([ev.t, ev.from, ev.to, ev.kind], ['revenge', ps[0].id, ps[1].id, 'gun']);
    assert.throws(() => t.revenge(ps[0].id, 'hose'), /only for the player/);   // one revenge per bust
    assert.ok(!t.revengePending());
    assert.strictEqual(t.view(ps[2].id).hand.stacked[0].kind, 'gun');
  }
  assert.ok(done, 'saw a bust');
});

test('losing a 100 BB+ pot (with 10 BB+ of your own in it) also earns a revenge', () => {
  let done = false;
  for (let i = 0; i < 300 && !done; i++) {
    // deep stacks so nobody busts: Alex and Sam each put 60 BB in, Jo folds
    const { t, ps } = makeTable([2000, 2000, 2000], 1, 2, { showEquity: false });
    ps.forEach(p => { p.connected = 1; });
    const [a, b, c] = ps;
    t.startHand();
    while (t.handActive()) {
      const id = t.hand.toAct, L = t.legalActions(id);
      if (id === c.id) t.act(id, L.canCheck ? 'check' : 'fold');
      else if (L.currentBet < 120 && L.canRaise) t.act(id, 'raise', Math.max(L.minRaiseTo, 120));
      else t.act(id, L.canCheck ? 'check' : 'call');
    }
    const res = t.hand.results || { winners: [] };
    if (res.winners.length !== 1) continue;                    // skip chops
    done = true;
    const loser = res.winners[0].id === a.id ? b : a;
    assert.ok(loser.stack > 0, 'not bust');
    const r = t.revenges[loser.id];
    assert.ok(r && r.why === 'pot' && r.by === res.winners[0].id, 'big-pot loser gets a revenge on the winner');
    assert.ok(!t.revenges[c.id], 'the player who folded small gets none');
    assert.ok(!t.revenges[res.winners[0].id], 'the winner gets none');
  }
  assert.ok(done);
});

test('the revenge offer survives a slow phone and the next hand starting', () => {
  let done = false;
  for (let i = 0; i < 300 && !done; i++) {
    const { t, ps } = makeTable([100, 300, 300], 1, 2, { showEquity: false });
    ps.forEach(p => { p.connected = 1; });
    t.startHand();
    while (t.handActive()) t.act(t.hand.toAct, ps[0].id === t.hand.toAct || ps[1].id === t.hand.toAct ? 'allin' : 'fold');
    if (ps[0].stack !== 0) continue;
    done = true;
    const r = t.revenges[ps[0].id];
    assert.ok(r && r.by === ps[1].id);
    // the phone finishes the hand late: the window restarts from then
    assert.ok(r.until - Date.now() > 100000, 'the offer lasts a couple of minutes'); 
    assert.ok(t.revengeHold() - Date.now() <= t.animMs + 30050, 'but the next hand only waits ~30 s after the animations');
    assert.ok(t.revengeSeen(ps[0].id));
    assert.ok(t.revenges[ps[0].id].until >= Date.now() + 11000);
    assert.ok(!t.revengeSeen(ps[0].id), 'only once');
    assert.ok(t.view(ps[0].id).you.revenge.left > 10000);
    assert.strictEqual(t.view(ps[2].id).you.revenge, null);
    // the next hand starts anyway (e.g. they went offline): they can still take it
    t.startHand();
    assert.ok(t.handActive());
    const before = t.hand.deadline;
    t.revenge(ps[0].id, 'hose');
    assert.strictEqual(t.events.at(-1).t, 'revenge');
    assert.strictEqual(t.hand.deadline, before + 4300, 'turn clock paused for the revenge');
    assert.strictEqual(t.view(ps[0].id).you.revenge, null);
  }
  assert.ok(done, 'saw a bust');
});

test('AI players only ever make legal moves, and chips are never created or lost', () => {
  const Bot = require('../bot');
  const t = new Table({ id: 'BOTS', smallBlind: 1, bigBlind: 2, buyIn: 200, showEquity: false });
  const bots = Bot.NAMES.slice(0, 5).map(n => t.addBot(n, Bot.persona()));
  const counts = {};
  for (let hand = 0; hand < 250; hand++) {
    for (const b of bots) if (b.stack === 0) t.rebuy(b.id);
    if (!t.canStartHand()) break;
    t.startHand();
    let guard = 0;
    while (t.handActive() && guard++ < 200) {
      const id = t.hand.toAct, a = Bot.decide(t, id);
      counts[a.type] = (counts[a.type] || 0) + 1;
      t.act(id, a.type, a.amount);        // throws if the move were illegal
    }
    assert.ok(!t.handActive(), 'hand finished');
    const inPlay = t.players.reduce((s, p) => s + p.stack, 0);
    assert.strictEqual(inPlay, t.players.reduce((s, p) => s + p.bought, 0), 'chips conserved');
  }
  for (const k of ['fold', 'call', 'raise', 'check']) assert.ok(counts[k] > 0, 'bots ' + k);
});

test('Pro (GTO-style) AIs only make legal moves, mixed with Casual ones', () => {
  const Bot = require('../bot');
  const t = new Table({ id: 'PRO', smallBlind: 1, bigBlind: 2, buyIn: 200, showEquity: false, sevenTwo: true, squid: true });
  const bots = [0, 1, 2, 3].map(i => t.addBot('P' + i, Bot.persona('pro'))).concat([0, 1].map(i => t.addBot('C' + i, Bot.persona('casual'))));
  const counts = {};
  for (let hand = 0; hand < 200; hand++) {
    for (const b of bots) if (b.stack === 0) t.rebuy(b.id);
    if (!t.canStartHand()) break;
    t.startHand();
    let guard = 0;
    while (t.handActive() && guard++ < 200) {
      const id = t.hand.toAct, a = Bot.decide(t, id);
      if (t.player(id).persona.level === 'pro') counts[a.type] = (counts[a.type] || 0) + 1;
      t.act(id, a.type, a.amount);
    }
    assert.ok(!t.handActive());
    assert.strictEqual(t.players.reduce((s, p) => s + p.stack, 0), t.players.reduce((s, p) => s + p.bought, 0), 'chips conserved');
  }
  for (const k of ['fold', 'call', 'raise', 'check']) assert.ok(counts[k] > 0, 'pro ' + k);
});

test('every player profile (REG, TAG, NIT, LAG, FISH, MANIAC) only makes legal moves', () => {
  const Bot = require('../bot');
  const t = new Table({ id: 'PROF', smallBlind: 1, bigBlind: 2, buyIn: 200, showEquity: false });
  const bots = Bot.PROFILE_KEYS.map(k => t.addBot(k, Bot.persona(k)));
  const raised = {};
  for (let hand = 0; hand < 150; hand++) {
    for (const b of bots) if (b.stack < 20) t.rebuy(b.id);
    t.startHand();
    let guard = 0;
    while (t.handActive() && guard++ < 200) {
      const id = t.hand.toAct, a = Bot.decide(t, id);
      if (a.type === 'raise' || a.type === 'allin') raised[t.player(id).name] = (raised[t.player(id).name] || 0) + 1;
      t.act(id, a.type, a.amount);
    }
    assert.strictEqual(t.players.reduce((s, p) => s + p.stack, 0), t.players.reduce((s, p) => s + p.bought, 0));
  }
  assert.ok((raised.maniac || 0) > (raised.nit || 0) * 3, 'the maniac raises far more than the nit');
  assert.ok((raised.lag || 0) > (raised.fish || 0), 'the LAG raises more than the fish');
});

test('Pro pre-flop ranges: tight up front, wide on the button, aces always raised', () => {
  const G = require('../gto');
  assert.ok(G.pctOf(['As', 'Ad']) < 0.01 && G.pctOf(['7c', '2d']) > 0.9);
  assert.ok(G.openPct(6) < G.openPct(3) && G.openPct(3) < G.openPct(2));
  assert.strictEqual(G.drawOuts(['As', '5s'], ['Ks', '7s', '2d']), 9, 'flush draw');
  assert.strictEqual(G.drawOuts(['9h', '8c'], ['7d', '6s', '2c']), 8, 'open-ended straight draw');
});

test('a strong bot hand bets and a weak one folds to a big bet', () => {
  const Bot = require('../bot');
  assert.ok(Bot.strength(['As', 'Ah'], [], 1, 2000) > 0.8);
  assert.ok(Bot.strength(['7c', '2d'], [], 1, 2000) < 0.4);
  assert.ok(Bot.strength(['As', 'Ks'], ['Qs', 'Js', 'Ts'], 3, 300) === 1, 'royal flush never loses');
});

test('squid game: buttons for wins in a row, doubling penalties from 3, reset when someone else wins', () => {
  const { t, ps } = makeTable([1000, 1000, 1000], 1, 2, { showEquity: false, squid: true });
  const win = id => {   // everyone folds to `id` (or it wins the blinds)
    t.startHand();
    while (t.handActive()) t.act(t.hand.toAct, t.hand.toAct === id ? (t.legalActions(id).canCheck ? 'check' : 'call') : 'fold');
  };
  const [a, b] = ps;
  const stacksBefore = () => Object.fromEntries(ps.map(p => [p.id, p.stack]));
  win(a.id); win(a.id);
  assert.strictEqual(a.streak, 2);
  assert.ok(!t.events.some(e => e.t === 'squid'), 'no penalty below 3');
  let before = stacksBefore(); win(a.id);
  let ev = t.events.filter(e => e.t === 'squid').at(-1);
  assert.strictEqual(a.streak, 3); assert.strictEqual(ev.per, 2);                 // 1 BB
  assert.strictEqual(ev.payments.length, 2);
  win(a.id); ev = t.events.filter(e => e.t === 'squid').at(-1);
  assert.strictEqual(ev.per, 4);                                                    // 2 BB at 4
  win(a.id); ev = t.events.filter(e => e.t === 'squid').at(-1);
  assert.strictEqual(ev.per, 8);                                                    // 4 BB at 5
  win(a.id); ev = t.events.filter(e => e.t === 'squid').at(-1);
  assert.strictEqual(ev.per, 16);                                                   // 8 BB at 6
  assert.strictEqual(t.view(b.id).seats.find(s => s.id === a.id).streak, 6);
  win(b.id);
  assert.strictEqual(a.streak, 0); assert.strictEqual(b.streak, 1);
  assert.strictEqual(t.players.reduce((s, p) => s + p.stack, 0), 3000, 'chips conserved');
  assert.deepStrictEqual(t.events.filter(e => e.t === 'streak').at(-1).streaks[b.id], 1);
  // a chopped pot resets everyone
  win(b.id); assert.strictEqual(b.streak, 2);
  t.paySquid({ winners: [{ id: a.id, amount: 5 }, { id: b.id, amount: 5 }] });
  assert.ok(ps.every(p => p.streak === 0), 'chop resets all buttons');
});

test('show cards after the hand, and one emote per hand', () => {
  const { t, ps } = makeTable([100, 100, 100]);
  t.startHand();
  assert.throws(() => t.showCards(ps[0].id), /when a hand ends/);
  t.act(ps[0].id, 'fold'); t.act(ps[1].id, 'fold');           // BB wins uncontested
  t.showCards(ps[0].id);                                      // a folded player can still show
  assert.throws(() => t.showCards(ps[0].id), /already face up/);
  const v = t.view(ps[2].id);
  assert.deepStrictEqual(v.seats.find(x => x.id === ps[0].id).cards, t.hand.ps[ps[0].id].cards);
  assert.strictEqual(v.seats.find(x => x.id === ps[1].id).cards, null);   // others stay hidden
  assert.strictEqual(t.events.at(-1).t, 'show');
  t.emote(ps[1].id, 'laughing');
  t.emote(ps[1].id, 'angry');                                // as many emotes as you like
  assert.throws(() => t.emote(ps[2].id, 'nope'), /Unknown emote/);
  assert.strictEqual(t.view(ps[0].id).emotes.at(-1).key, 'angry');
});

test('rabbit hunt deals the real remaining cards once; chat is limited', () => {
  const { t, ps } = makeTable([100, 100]);
  t.startHand();
  const deckCopy = t.hand.deck.slice();
  t.act(ps[0].id, 'fold');
  t.rabbit(ps[1].id);
  const want = [deckCopy[deckCopy.length - 2], deckCopy[deckCopy.length - 3], deckCopy[deckCopy.length - 4],
    deckCopy[deckCopy.length - 6], deckCopy[deckCopy.length - 8]];
  assert.deepStrictEqual(t.hand.rabbit, want);
  assert.throws(() => t.rabbit(ps[0].id), /Already/);
  t.say(ps[0].id, '  nice   hand  ');
  assert.strictEqual(t.chat.at(-1).text, 'nice hand');
  assert.throws(() => t.say(ps[0].id, 'again'), /Slow down/);
  assert.throws(() => t.say(ps[1].id, '   '), /Type a message/);
});

test('equity shows during an all-in run-out', () => {
  const { t, ps } = makeTable([100, 100]);
  t.startHand();
  t.act(ps[0].id, 'allin'); t.act(ps[1].id, 'call');
  const rev = t.events.find(e => e.t === 'reveal');
  assert.ok(Math.abs(Object.values(rev.equity).reduce((a, b) => a + b, 0) - 100) < 0.5);
  const boards = t.events.filter(e => e.t === 'board');
  assert.ok(boards.every(e => e.equity));
  const last = boards.at(-1).equity;
  assert.ok(Object.values(last).every(v => [0, 50, 100].includes(v)));
});

test('straddle: UTG posts 2 BB, next player acts first, straddler acts last pre-flop', () => {
  const { t, ps } = makeTable([100, 100, 100, 100]);
  // seats 0..3; dealer = seat 0 -> SB seat 1, BB seat 2, UTG seat 3
  ps[3].straddle = true;
  t.startHand();
  const h = t.hand;
  assert.strictEqual(h.ps[ps[3].id].bet, 4);
  assert.strictEqual(h.currentBet, 4);
  assert.strictEqual(h.toAct, ps[0].id);                 // dealer acts first (left of the straddle)
  assert.strictEqual(t.legalActions(ps[0].id).minRaiseTo, 8);
  t.act(ps[0].id, 'call'); t.act(ps[1].id, 'call'); t.act(ps[2].id, 'call');
  assert.strictEqual(h.toAct, ps[3].id);                 // straddler has the option
  assert.ok(t.legalActions(ps[3].id).canCheck);
  t.act(ps[3].id, 'check');
  assert.strictEqual(h.street, 'flop');
  assert.ok(t.events.some(e => e.t === 'blind' && e.label === 'Straddle'));
});

test('no straddle heads-up', () => {
  const { t, ps } = makeTable([100, 100]);
  ps[0].straddle = ps[1].straddle = true;
  t.startHand();
  assert.strictEqual(t.hand.currentBet, 2);
});

test('7-2 game: winning with seven-deuce collects 5 BB from everyone dealt in', () => {
  const { t, ps } = makeTable([100, 100, 100], 1, 2, { sevenTwo: true });
  t.startHand();
  const h = t.hand;
  h.ps[ps[1].id].cards = ['7c', '2d'];                    // SB holds 7-2
  t.act(ps[0].id, 'fold');
  t.act(ps[1].id, 'raise', 10);
  t.act(ps[2].id, 'fold');                                 // SB wins uncontested
  const b = t.events.find(e => e.t === 'bounty');
  assert.ok(b, 'bounty paid');
  assert.strictEqual(b.total, 20);                         // 2 players x 5 BB
  assert.strictEqual(ps[0].stack, 100 - 10);
  assert.strictEqual(ps[2].stack, 100 - 2 - 10);
  assert.strictEqual(ps[1].stack, 100 + 2 + 20);
  assert.deepStrictEqual(t.view(ps[0].id).seats.find(x => x.id === ps[1].id).cards, ['7c', '2d']);   // shown to all
  assert.strictEqual(ps.reduce((a, p) => a + p.stack, 0), 300);
});

test('no bounty without the 7-2 option', () => {
  const { t, ps } = makeTable([100, 100, 100]);
  t.startHand();
  t.hand.ps[ps[1].id].cards = ['7c', '2d'];
  t.act(ps[0].id, 'fold'); t.act(ps[1].id, 'raise', 10); t.act(ps[2].id, 'fold');
  assert.ok(!t.events.some(e => e.t === 'bounty'));
});

test('all-in run-out: the river is peeled and the server knows when everyone has', () => {
  const { t, ps } = makeTable([100, 100]);
  ps.forEach(p => { p.connected = 1; });
  t.startHand();
  const h = t.hand;
  // AK vs QQ on 2-7-9-3: both still live going to the river
  h.ps[ps[0].id].cards = ['As', 'Kd'];
  h.ps[ps[1].id].cards = ['Qh', 'Qc'];
  const used = ['As', 'Kd', 'Qh', 'Qc', 'Js', '4c', '3h', '5d', '9s', '7d', '2c', '6c'];
  h.deck = h.deck.filter(c => !used.includes(c));
  h.deck.push('Js', '4c', '3h', '5d', '9s', '7d', '2c', '6c');
  t.act(ps[0].id, 'allin'); t.act(ps[1].id, 'call');
  const river = t.events.filter(e => e.t === 'board').at(-1);
  assert.ok(river.peel && river.street === 'river');
  assert.strictEqual(t.peeled(ps[0].id), false);
  assert.strictEqual(t.peeled(ps[1].id), true);
  assert.ok(t.hand.afterPeelMs > 0);
});

test('no river peel when someone is drawing dead', () => {
  const { t, ps } = makeTable([100, 100]);
  t.startHand();
  const h = t.hand;
  // rig: P0 has quads already on the turn, P1 can't catch up
  h.ps[ps[0].id].cards = ['As', 'Ah'];
  h.ps[ps[1].id].cards = ['2c', '7d'];
  const used = ['As', 'Ah', '2c', '7d', 'Ad', 'Ac', 'Ks', '9h'];
  h.deck = h.deck.filter(c => !used.includes(c));
  // pops from the end: burn, flop x3, burn, turn, burn, river
  h.deck.push('5s', 'Th', 'Jd', '6h', '9h', 'Ks', 'Ac', 'Ad', '4d');
  t.act(ps[0].id, 'allin'); t.act(ps[1].id, 'call');
  const river = t.events.filter(e => e.t === 'board').at(-1);
  assert.strictEqual(river.street, 'river');
  assert.ok(!river.peel, 'drawing dead: no peel');
});

test('fuzz: thousands of random hands keep chips conserved', () => {
  let hands = 0, sidePots = 0;
  for (let game = 0; game < 400; game++) {
    const n = 2 + Math.floor(Math.random() * 8);
    const { t } = makeTable(Array.from({ length: n }, () => 20 + Math.floor(Math.random() * 300)), 1, 2, { showEquity: false, sevenTwo: Math.random() < 0.5, squid: Math.random() < 0.5 });
    let total = chips(t);
    for (let k = 0; k < 50 && t.canStartHand(); k++) {
      for (const p of t.players) p.straddle = Math.random() < 0.3;
      t.startHand(); hands++;
      let guard = 0;
      while (t.handActive()) {
        assert.ok(guard++ < 500, 'hand did not finish');
        const id = t.hand.toAct;
        const L = t.legalActions(id);
        const r = Math.random();
        if (r < 0.15) t.act(id, 'fold');
        else if (r < 0.6) t.act(id, L.canCheck ? 'check' : 'call');
        else if (r < 0.9 && L.canRaise) t.act(id, 'raise', L.minRaiseTo + Math.floor(Math.random() * (L.maxRaiseTo - L.minRaiseTo + 1)));
        else if (L.canRaise) t.act(id, 'allin');
        else t.act(id, L.canCheck ? 'check' : 'call');
        assert.strictEqual(chips(t), total, 'chips changed mid-hand');
      }
      assert.strictEqual(chips(t), total, 'chips changed after hand');
      assert.ok(t.players.every(p => p.stack >= 0 && Number.isInteger(p.stack)));
      if (Object.keys(t.hand.results.shown).length > 1) assert.strictEqual(t.hand.board.length, 5);
      if (t.hand.results.pots.length > 1) sidePots++;
      for (const p of t.players) if (p.stack === 0 && Math.random() < 0.5) t.rebuy(p.id);
      total = chips(t); // rebuys add chips on purpose
    }
  }
  console.log(`   simulated ${hands} hands (${sidePots} with side pots)`);
});

test('rebuying always sits you back in (also after the turn timer sat you out)', () => {
  const t = new Table({ id: 'RB', smallBlind: 1, bigBlind: 2, buyIn: 200 });
  const a = t.addPlayer('A', 'ta'), b = t.addPlayer('B', 'tb'), c = t.addPlayer('C', 'tc');
  // sat out by the timer, then busts: a fresh 100 BB puts them straight back in
  a.sittingOut = true; a.stack = 0;
  t.rebuy(a.id, '100');
  assert.strictEqual(a.sittingOut, false);
  assert.ok(t.eligible().includes(a));
  // matching the chip leader too
  b.sittingOut = true; b.stack = 0;
  t.rebuy(b.id, 'leader');
  assert.strictEqual(b.sittingOut, false);
  // and a top-up
  c.sittingOut = true; c.stack = 50;
  t.rebuy(c.id);
  assert.strictEqual(c.sittingOut, false);
  assert.strictEqual(t.eligible().length, 3);
});

test('show one card: only that card is face up for everyone else; the other can be shown later; never mid-hand', () => {
  const t = new Table({ id: 'SH', smallBlind: 1, bigBlind: 2, buyIn: 200 });
  const a = t.addPlayer('A', 'ta'), b = t.addPlayer('B', 'tb');
  t.startHand();
  const [c1, c2] = t.hand.ps[a.id].cards;
  assert.throws(() => t.showCards(a.id, c1), /when a hand ends/);          // not during the hand
  t.act(t.hand.toAct, 'fold');                                             // hand over
  assert.throws(() => t.showCards(a.id, 'Zz'), /isn't one of your cards/);
  t.showCards(a.id, c1);
  const seen = t.view(b.id).seats.find(p => p.id === a.id).cards;
  assert.deepStrictEqual(seen, [c1, '??']);
  assert.deepStrictEqual(t.view(a.id).seats.find(p => p.id === a.id).cards, [c1, c2]);   // you still see both of yours
  assert.deepStrictEqual(t.view(a.id).you.shown, [c1, '??']);
  assert.throws(() => t.showCards(a.id, c1), /already face up/);
  t.showCards(a.id, c2);
  assert.deepStrictEqual(t.view(b.id).seats.find(p => p.id === a.id).cards, [c1, c2]);
  assert.throws(() => t.showCards(a.id), /already face up/);
  // showing both at once still works
  t.startHand(); t.act(t.hand.toAct, 'fold');
  t.showCards(b.id);
  assert.deepStrictEqual(t.view(a.id).seats.find(p => p.id === b.id).cards, t.hand.ps[b.id].cards);
});

test('REG/TAG/LAG 3-bet range: ATs+ KJs+ QJs JTs AQo+ ½KQo TT+ vs the earliest open, widening to 20% for BB vs SB', () => {
  const G = require('../gto');
  const h = { order: ['sb', 'bb', 'utg', 'mp', 'co', 'btn'] };
  const f = (a, b, o) => G.threeBetFreq([a, b], h, o);
  assert.ok(Math.abs(G.THREE_BET_CORE_PCT * 1326 - 92) < 1e-9);
  assert.ok(Math.abs(G.threeBetPct(h, 'utg') - 92 / 1326) < 1e-9);
  assert.ok(Math.abs(G.threeBetPct(h, 'sb') - 0.2) < 1e-9);
  // wider and wider the later the opener
  const order = ['utg', 'mp', 'co', 'btn', 'sb'].map(o => G.threeBetPct(h, o));
  for (let i = 1; i < order.length; i++) assert.ok(order[i] > order[i - 1]);
  // the core range against under the gun
  for (const [a, b] of [['As', 'Ts'], ['Ah', 'Kh'], ['Kd', 'Jd'], ['Qc', 'Jc'], ['Jh', 'Th'], ['Ah', 'Qd'], ['Ah', 'Kd'], ['Th', 'Td'], ['As', 'Ah']]) assert.strictEqual(f(a, b, 'utg'), 1, a + b);
  assert.strictEqual(f('Kh', 'Qd', 'utg'), 0.5);                                        // half of KQo
  for (const [a, b] of [['9s', '9h'], ['Ah', 'Td'], ['Ah', 'Jd'], ['Ks', 'Ts'], ['7h', '2d']]) assert.strictEqual(f(a, b, 'utg'), 0, a + b);
  // big blind against a small-blind open: much wider
  for (const [a, b] of [['Kh', 'Qd'], ['9s', '9h'], ['Ah', 'Jd'], ['As', '5s']]) assert.strictEqual(f(a, b, 'sb'), 1, a + b);
  assert.strictEqual(f('7h', '2d', 'sb'), 0);
});

// ---------- tournament ----------
const LEVEL = require('../game').TOURNEY_LEVEL_MS;
function tourneyTable(n) {
  const t = new Table({ id: 'TT', tournament: true });
  for (let i = 0; i < n; i++) t.addPlayer('P' + i, 'tok' + i);
  return t;
}
const playOut = t => { let g = 0; while (t.handActive()) { assert.ok(g++ < 500); const L = t.legalActions(t.hand.toAct); t.act(t.hand.toAct, L.canCheck ? 'check' : 'call'); } };

test('tournament: 10,000 chips each, 50/100 blinds, no rebuys', () => {
  const t = tourneyTable(9);
  assert.ok(t.players.every(p => p.stack === 10000));
  assert.strictEqual(t.sb, 50); assert.strictEqual(t.bb, 100);
  assert.strictEqual(t.rebuyMax(t.players[0].id), 0);
  assert.throws(() => t.rebuy(t.players[0].id, '100'), /no rebuys/);
});

test('tournament: everyone antes 0.1 BB into the pot before the blinds (not a bet); cash games have no ante', () => {
  const t = tourneyTable(4);
  t.startHand();
  const h = t.hand;
  assert.strictEqual(h.ante, 10);
  for (const id of h.order) assert.strictEqual(h.ps[id].total - h.ps[id].bet, 10);
  assert.strictEqual(t.potTotal(), 4 * 10 + 50 + 100);
  const L = t.legalActions(h.toAct);
  assert.strictEqual(L.toCall, 100);                                    // the ante doesn't count towards calling
  assert.ok(t.events.some(e => e.t === 'ante' && e.collected === 40));
  playOut(t);
  assert.strictEqual(t.players.reduce((a, p) => a + p.stack, 0), 40000);   // no chips made or lost
  // the ante follows the big blind
  t.tourney.startedAt -= 99 * LEVEL; t.startHand();
  assert.strictEqual(t.bb, 16000); assert.strictEqual(t.hand.ante, 1600);
  // cash game: nothing
  const c = new Table({ id: 'C', smallBlind: 1, bigBlind: 2, buyIn: 200 });
  c.addPlayer('a', '1'); c.addPlayer('b', '2'); c.startHand();
  assert.ok(!c.hand.ante); assert.strictEqual(c.potTotal(), 3);
});

test('tournament: a player who can only cover part of the ante is all in, and the hand still plays out', () => {
  const t = tourneyTable(3);
  const [a, b, c] = t.players;
  a.stack = 4; b.stack = 6;                      // less than the 10-chip ante
  t.startHand();
  assert.ok(t.hand.ps[a.id].allIn && t.hand.ps[b.id].allIn);
  let g = 0;
  while (t.handActive()) { assert.ok(g++ < 20); const id = t.hand.toAct; const L = t.legalActions(id); t.act(id, L.canCheck ? 'check' : 'call'); }
  assert.strictEqual(t.players.reduce((s, p) => s + p.stack, 0), 4 + 6 + 10000);
  // heads-up, both all in from the antes: runs straight out
  const u = tourneyTable(2);
  u.players[0].stack = 5; u.players[1].stack = 7;
  u.startHand();
  assert.ok(!u.handActive());
  assert.strictEqual(u.players.reduce((s, p) => s + p.stack, 0), 12);
});

test('tournament: blinds go up every 90 seconds through the levels, then stay at 16,000', () => {
  assert.strictEqual(require('../game').TOURNEY_LEVEL_MS, 90e3);
  const { TOURNEY_BBS } = require('../game');
  assert.deepStrictEqual(TOURNEY_BBS, [100, 150, 200, 300, 400, 600, 800, 1000, 1200, 1600, 2000, 3000, 4000, 6000, 8000, 10000, 12000, 16000]);
  const t = tourneyTable(3);
  t.startHand(); playOut(t);
  const t0 = t.tourney.startedAt;
  t.tourneyBeforeHand(t0 + LEVEL - 1); assert.strictEqual(t.bb, 100);
  t.tourneyBeforeHand(t0 + LEVEL);     assert.strictEqual(t.bb, 150); assert.strictEqual(t.sb, 75);
  assert.strictEqual(t.levelUp.bb, 150);   // announced with the next hand's start
  t.tourneyBeforeHand(t0 + 7 * LEVEL); assert.strictEqual(t.bb, 1000);
  t.tourneyBeforeHand(t0 + 99 * LEVEL); assert.strictEqual(t.bb, 16000); assert.strictEqual(t.sb, 8000);
  assert.strictEqual(t.tourneyNextIn(t0 + 99 * LEVEL), null);
});

test('tournament: the clock stops while paused', () => {
  const t = tourneyTable(2);
  t.startHand(); playOut(t);
  const t0 = t.tourney.startedAt;
  t.tourneyPause(t0 + 60e3);
  assert.strictEqual(t.tourneyLevel(t0 + 10 * 60e3), 0);
  t.tourneyResume(t0 + 10 * 60e3);
  assert.strictEqual(t.tourneyNextIn(t0 + 10 * 60e3), LEVEL - 60e3);   // paused 60 s in: the rest of the level is still to come
});

test('tournament: knocked-out players get their place, sit out of hands, and the last one standing wins', () => {
  const t = tourneyTable(4);
  const [a, b, c, d] = t.players;
  b.stack = 300; c.stack = 200;          // two short stacks
  // everyone all in (again, in the rare case a split pot means nobody busts): places are handed out from the bottom
  for (let tries = 0; tries < 20 && !t.tourney.out.length; tries++) {
    t.startHand();
    let g = 0;
    while (t.handActive()) { assert.ok(g++ < 50); const id = t.hand.toAct; const L = t.legalActions(id); t.act(id, L.canRaise ? 'allin' : 'call'); }
  }
  const out = t.tourney.out;
  assert.ok(out.length >= 1);
  for (const o of out) assert.ok(o.place >= 2 && o.place <= 4 || (o.place === 1 && t.tourney.over));   // one player can win it all in one hand
  if (out.filter(o => o.place > 1).length > 1) {
    // two out in the same hand: whoever started with more finishes higher
    const [x, y] = out.filter(o => o.place > 1).sort((m, n) => m.place - n.place);
    assert.ok(t.hand.startStacks[x.id] >= t.hand.startStacks[y.id]);
  }
  const busted = t.players.filter(p => p.out && p.out > 1);
  assert.ok(busted.every(p => !t.eligible().includes(p)));
  assert.ok(busted.every(p => t.view(p.id).table.tourney.place === p.out));
  // play on until one is left
  let k = 0;
  while (!t.tourney.over && k++ < 2000) {
    t.startHand();
    while (t.handActive()) { const id = t.hand.toAct; const L = t.legalActions(id); t.act(id, L.canRaise && Math.random() < 0.5 ? 'allin' : L.canCheck ? 'check' : 'call'); }
  }
  assert.ok(t.tourney.over);
  assert.deepStrictEqual(t.tourney.out.map(o => o.place).sort(), [1, 2, 3, 4]);
  assert.deepStrictEqual(t.tourney.podium.map(o => o.place), [1, 2, 3]);
  const w = t.players.find(p => p.out === 1);
  assert.strictEqual(w.stack, 20500);   // every chip at the table (two stacks were cut to 300 and 200)
  assert.ok(!t.canStartHand());
  assert.ok(t.events.some(e => e.t === 'podium'));
});

test('tournament: leaving while still in knocks you out; sitting out still deals you in', () => {
  const t = tourneyTable(3);
  t.startHand(); playOut(t);
  const [a, b, c] = t.players;
  t.setSittingOut(a.id, true);
  assert.ok(t.eligible().includes(a));
  t.removePlayer(b.id);
  assert.strictEqual(t.tourney.out.find(o => o.id === b.id).place, 3);
  t.removePlayer(c.id);
  assert.ok(t.tourney.over);
  assert.strictEqual(t.tourney.podium[0].id, a.id);
});

test('tournament: down to the last three is announced once (final3), and stays marked for the rest of it', () => {
  const Bot = require('../bot');
  const t = new Table({ id: 'F3', tournament: true });
  for (let i = 0; i < 6; i++) t.addBot('B' + i, Bot.persona(Bot.PROFILE_KEYS[i % Bot.PROFILE_KEYS.length]));
  t.startHand(); playOut(t);
  t.simulateRest(Bot.decide);
  // simulateRest clears the replayed events, so check the log and the flag
  // (rarely three go out in one hand, straight from 4 to 1: then there's no final three to announce;
  // and the log only keeps recent lines, so the flag is what's checked)
  assert.strictEqual(t.view(t.players[0].id).table.tourney.final3, !!t.tourney.final3);
  // and it's announced when the third-last player goes out, not before
  const u = tourneyTable(4);
  u.startHand(); playOut(u);
  assert.ok(!u.tourney.final3);
  u.removePlayer(u.players[3].id);               // 4 -> 3
  assert.ok(u.tourney.final3);
  assert.ok(u.events.some(e => e.t === 'final3' && e.n === 3));
  const before = u.events.filter(e => e.t === 'final3').length;
  u.removePlayer(u.players[2].id);               // 3 -> 2: no second announcement
  assert.strictEqual(u.events.filter(e => e.t === 'final3').length, before);
});

test('tournament: with nobody left in, the AIs play the rest out instantly to a podium', () => {
  const Bot = require('../bot');
  const t = new Table({ id: 'TS', tournament: true });
  for (let i = 0; i < 9; i++) t.addBot('B' + i, Bot.persona(Bot.PROFILE_KEYS[i % Bot.PROFILE_KEYS.length]));
  t.startHand(); playOut(t);
  t.simulateRest(Bot.decide);
  assert.ok(t.tourney.over);
  assert.deepStrictEqual(t.tourney.out.map(o => o.place).sort((x, y) => x - y), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.strictEqual(t.players.find(p => p.out === 1).stack, 90000);
  assert.deepStrictEqual(t.events.map(e => e.t), ['podium']);   // phones skip straight to the result
});

test('tournament: once every person is out, it just ends (no AIs playing it out, no podium)', () => {
  const Bot = require('../bot');
  const t = new Table({ id: 'TL', tournament: true });
  const me = t.addPlayer('Me', 'tokme');
  for (let i = 0; i < 4; i++) t.addBot('B' + i, Bot.persona(Bot.PROFILE_KEYS[i % Bot.PROFILE_KEYS.length]));
  t.startHand(); playOut(t);
  const p = t.player(me.id || me);
  p.stack = 0; t.tourneyAfterHand();
  assert.ok(p.out >= 2 && !t.tourney.over);
  t.endNoPeople();
  assert.ok(t.tourney.over && t.tourney.lost);
  assert.ok(!t.canStartHand());
  assert.ok(t.view(p.id).table.tourney.lost);
  assert.ok(!t.tourney.podium);
  // and when an AI wins it outright, it's a loss for the people too: no podium screen for them
  const u = new Table({ id: 'TW', tournament: true });
  const me2 = u.addPlayer('Me', 'tok2');
  u.addBot('B', Bot.persona(Bot.PROFILE_KEYS[0]));
  u.startHand(); playOut(u);
  const q = u.player(me2.id || me2); q.stack = 0; u.tourneyAfterHand();
  assert.ok(u.tourney.over && u.tourney.lost);
});

test('developer table: the chosen cards are dealt, anything left out is random, stacks refill', () => {
  const t = new Table({ id: 'DV', smallBlind: 1, bigBlind: 2, buyIn: 200, dev: true });
  const me = t.addPlayer('Me', 'a'), bot = t.addPlayer('Bot', 'b');
  const mid = me.id || me, bid = bot.id || bot;
  t.setRig(mid, { mine: ['As', 'Ad'], theirs: ['Kc', 'Kh'], board: ['2c', '7d', '9s', 'Ks', null] });
  assert.throws(() => t.setRig(mid, { mine: ['As', 'As'] }));
  for (let k = 0; k < 3; k++) {
    t.startHand();
    assert.deepStrictEqual(t.hand.ps[mid].cards, ['As', 'Ad']);
    assert.deepStrictEqual(t.hand.ps[bid].cards, ['Kc', 'Kh']);
    let g = 0;
    while (t.handActive() && g++ < 50) { const L = t.legalActions(t.hand.toAct); t.act(t.hand.toAct, t.hand.toAct === mid ? 'allin' : (L.canCheck ? 'check' : 'call')); }
    assert.deepStrictEqual(t.hand.board.slice(0, 4), ['2c', '7d', '9s', 'Ks']);
    assert.ok(!['As', 'Ad', 'Kc', 'Kh', '2c', '7d', '9s', 'Ks'].includes(t.hand.board[4]));
    assert.ok(t.canStartHand());
    assert.strictEqual(t.player(mid).stack, 200);
  }
});

console.log(`\n${passed} tests passed`);

test('a revenge never holds up play; only the target (a person, on their turn) gets their clock paused', () => {
  let done = false;
  for (let i = 0; i < 200 && !done; i++) {
    const { t, ps } = makeTable([100, 300, 300], 1, 2, { showEquity: false });
    ps.forEach(p => { p.connected = 1; });
    t.startHand();
    while (t.handActive()) t.act(t.hand.toAct, ps[0].id === t.hand.toAct || ps[1].id === t.hand.toAct ? 'allin' : 'fold');
    if (ps[0].stack !== 0) continue;
    done = true;
    ps[0].stack = 100;                                   // they rebuy and the next hand deals at once
    assert.ok(t.canStartHand());
    t.startHand();
    const anim = t.animMs;
    const dl = t.hand.deadline, toAct = t.hand.toAct;
    t.revenge(ps[0].id, 'slap');                         // picked during the next hand
    assert.strictEqual(t.animMs, anim, 'adds no animation time');
    assert.strictEqual(t.hand.deadline, toAct === ps[1].id ? dl + 4300 : dl, 'only the target\'s own clock pauses');
  }
  assert.ok(done, 'saw a bust');
});

test('the check that closes a betting round only gets a 0.1 s beat before the next street', () => {
  const { t, ps } = makeTable([200, 200], 1, 2, { showEquity: false });
  t.startHand();
  while (t.hand.street === 'preflop') { const L = t.legalActions(t.hand.toAct); t.act(t.hand.toAct, L.canCheck ? 'check' : 'call'); }
  // flop: first player checks (normal beat), the second check closes the round
  t.act(t.hand.toAct, 'check');
  const first = t.events.filter(e => e.t === 'act' && e.action === 'check').at(-1);
  t.act(t.hand.toAct, 'check');
  const acts = t.events.filter(e => e.t === 'act' && e.action === 'check');
  assert.ok(!first.closing, 'a check that leaves someone to act is normal');
  assert.ok(acts.at(-1).closing, 'the closing check is marked');
  assert.strictEqual(t.hand.street, 'turn');
});
