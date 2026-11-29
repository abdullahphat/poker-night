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
const ANIM = { start: 300, blind: 580, dealBase: 800, dealCard: 170, fold: 500, check: 500, chips: 720,
  collect: 850, flop: 2300, street: 1300, runoutPause: 800, reveal: 900, refund: 650, win: 1800, showdown: 3600, show: 1100 };

// End-of-hand emotes (key -> emoji). One per player per hand.
const EMOTES = { confused: '😕', angry: '😡', laughing: '😂', freezing: '🥶', fire: '🔥', exploding: '🤯', fighting: '🥊' };

class Table {
  constructor({ id, smallBlind, bigBlind, buyIn, turnSeconds = 30 }) {
    this.id = id;
    this.sb = smallBlind;
    this.bb = bigBlind;
    this.buyIn = buyIn;
    this.turnSeconds = turnSeconds;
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
    this.events = [];       // public, ordered list of things that happened (drives animations)
    this.seq = 0;
    this.animMs = 0;        // animation time queued by the current action
  }

  emit(t, data, ms = 0) {
    this.events.push({ seq: ++this.seq, t, ...data });
    if (this.events.length > 300) this.events.splice(0, this.events.length - 300);
    this.animMs += ms;
  }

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
    this.addLog(`${name} sat down with ${money(this.buyIn)}`);
    return p;
  }

  player(id) { return this.players.find(p => p.id === id); }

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
    this.players = this.players.filter(x => x !== p);
    // keep their result so the results table still adds up for settling up
    this.departed.push({ name: p.name, bought: p.bought, stack: p.stack, net: p.stack - p.bought });
    this.addLog(`${p.name} left the table`);
    if (p.isHost && this.players.length) this.players[0].isHost = true;
  }

  setSittingOut(id, value) {
    const p = this.player(id);
    if (p) p.sittingOut = !!value;
  }

  // Rebuy: add 100 big blinds, any time you're not still playing a hand.
  rebuy(id) {
    const p = this.player(id);
    if (!p) throw new Error('Not at this table');
    const hp = this.hand && this.hand.ps[id];
    if (hp && !hp.folded && this.hand.street !== 'done') throw new Error('You can rebuy once this hand is over (or after you fold)');
    const add = this.bb * 100;
    p.stack += add;
    p.bought += add;
    p.sittingOut = false;
    this.addLog(`${p.name} rebought for ${money(add)}`);
  }

  // After a hand ends, a player may turn their cards face up for everyone (until the next hand starts).
  showCards(id) {
    const h = this.hand, p = this.player(id);
    if (!p || !h || h.street !== 'done' || !h.ps[id]) throw new Error('You can show your cards when a hand ends');
    h.shownAfter = h.shownAfter || {};
    if ((h.results && h.results.shown[id]) || h.shownAfter[id]) throw new Error('Your cards are already face up');
    h.shownAfter[id] = h.ps[id].cards;
    this.addLog(`${p.name} shows ${h.ps[id].cards.join(' ')}`);
    this.animMs = 0;
    this.emit('show', { id, cards: h.ps[id].cards }, ANIM.show);
  }

  emote(id, key) {
    const p = this.player(id);
    if (!p) throw new Error('Not at this table');
    if (!EMOTES[key]) throw new Error('Unknown emote');
    const handKey = this.hand ? this.hand.no : 0;
    if (p.lastEmote === handKey) throw new Error('One emote per hand');
    p.lastEmote = handKey;
    this.emotes.push({ seq: ++this.emoteSeq, id, key, at: Date.now() });
    if (this.emotes.length > 20) this.emotes.shift();
  }

  addLog(msg) {
    this.log.push(msg);
    if (this.log.length > 40) this.log.shift();
  }

  eligible() {
    return this.players.filter(p => !p.sittingOut && !p.leaving && p.stack > 0)
      .sort((a, b) => a.seat - b.seat);
  }

  canStartHand() { return !this.handActive() && this.eligible().length >= 2; }
  handActive() { return !!this.hand && this.hand.street !== 'done'; }

  // ---------- hand flow ----------
  startHand() {
    if (this.handActive()) throw new Error('A hand is already in progress');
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

    const h = this.hand = {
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
    this.emit('start', { no: this.handNo, dealerId: dealer.id, order, stacks }, ANIM.start);
    this.postBlind(sbId, this.sb, 'SB');
    this.postBlind(bbId, this.bb, 'BB');
    h.currentBet = this.bb;
    h.minRaise = this.bb;

    for (let r = 0; r < 2; r++) for (const id of order) h.ps[id].cards.push(h.deck.pop());
    this.emit('deal', { no: this.handNo, order }, ANIM.dealBase + ANIM.dealCard * order.length * 2);

    for (const id of order) if (!h.ps[id].allIn) h.needsToAct.add(id);
    // Preflop: heads-up the dealer (SB) acts first; otherwise the player after the BB.
    const firstIdx = n === 2 ? order.indexOf(dealer.id) : 2 % n;
    this.advanceFrom(firstIdx);
  }

  postBlind(id, amount, label) {
    const p = this.player(id), hp = this.hand.ps[id];
    const pay = Math.min(amount, p.stack);
    p.stack -= pay; hp.bet += pay; hp.total += pay;
    if (p.stack === 0) hp.allIn = true;
    hp.last = label;
    this.addLog(`${p.name} posts ${label} ${money(pay)}`);
    this.emit('blind', { id, label, add: pay, bet: hp.bet, stack: p.stack, allIn: hp.allIn }, ANIM.blind);
  }

  // Find the next player (starting at order index i) who still needs to act.
  advanceFrom(i) {
    const h = this.hand, n = h.order.length;
    for (let k = 0; k < n; k++) {
      const id = h.order[(i + k) % n];
      const hp = h.ps[id];
      if (h.needsToAct.has(id) && !hp.folded && !hp.allIn) {
        h.toAct = id;
        h.deadline = Date.now() + this.turnSeconds * 1000 + this.animMs;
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
      this.emit('act', { id, action: 'fold', label: 'Fold', add: 0, bet: hp.bet, stack: p.stack }, ANIM.fold);
    } else if (type === 'check') {
      if (toCall > 0) throw new Error('You cannot check, there is a bet to call');
      hp.last = 'Check';
      this.addLog(`${p.name} checks`);
      this.emit('act', { id, action: 'check', label: 'Check', add: 0, bet: hp.bet, stack: p.stack }, ANIM.check);
    } else if (type === 'call') {
      const pay = Math.min(toCall, p.stack);
      this.putIn(p, hp, pay);
      hp.last = hp.allIn ? 'All-in' : `Call ${money(pay)}`;
      this.addLog(`${p.name} calls ${money(pay)}${hp.allIn ? ' (all-in)' : ''}`);
      this.emit('act', { id, action: hp.allIn ? 'allin' : 'call', label: hp.last, add: pay, bet: hp.bet,
        stack: p.stack, allIn: hp.allIn }, ANIM.chips);
    } else if (type === 'raise') {
      if (!legal.canRaise) throw new Error('You cannot raise here');
      amount = Math.floor(Number(amount));
      if (!Number.isFinite(amount)) throw new Error('Enter an amount');
      if (amount > legal.maxRaiseTo) amount = legal.maxRaiseTo;
      if (amount < legal.minRaiseTo) throw new Error(`Minimum is ${money(legal.minRaiseTo)}`);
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
      hp.last = hp.allIn ? 'All-in' : `${prevBet === 0 ? 'Bet' : 'Raise'} ${money(amount)}`;
      this.addLog(`${p.name} ${verb} ${money(amount)}${hp.allIn ? ' (all-in)' : ''}`);
      this.emit('act', { id, action: hp.allIn ? 'allin' : (prevBet === 0 ? 'bet' : 'raise'), label: hp.last,
        add: hp.bet - betBefore, bet: hp.bet, stack: p.stack, allIn: hp.allIn }, ANIM.chips);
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
    this.emit('act', { id, action: 'fold', label: 'Fold', add: 0, bet: hp.bet, stack: this.player(id).stack }, ANIM.fold);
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
    this.returnUncalled();
    if (h.order.some(id => h.ps[id].bet > 0)) this.emit('collect', { collected: this.potTotal() }, ANIM.collect);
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
    else if (h.street === 'turn') { deal(1); h.street = 'river'; }
    this.addLog(`${h.street[0].toUpperCase() + h.street.slice(1)}: ${h.board.join(' ')}`);
    this.emit('board', { street: h.street, cards: [...h.board], runout: !!h.allInRunout },
      (h.street === 'flop' ? ANIM.flop : ANIM.street) + (h.allInRunout ? ANIM.runoutPause : 0));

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

  revealLive() {
    const h = this.hand;
    if (h.revealed) return;
    h.revealed = true;
    const cards = {};
    for (const id of h.order) if (!h.ps[id].folded) cards[id] = h.ps[id].cards;
    this.emit('reveal', { cards }, ANIM.reveal);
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
    this.emit('refund', { id: topId, amount: refund, fromBet, stack: this.player(topId).stack }, ANIM.refund);
  }

  // Settle the hand: return uncalled chips, split into side pots, pay winners.
  finish(live) {
    const h = this.hand;
    h.toAct = null;
    const all = h.order;
    this.returnUncalled();

    if (all.some(id => h.ps[id].bet > 0)) this.emit('collect', { collected: this.potTotal() }, ANIM.collect);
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
      this.addLog(`${p.name} wins ${money(amount)}${handName ? ` with ${handName}` : ''}`);
    }
    const stacks = {};
    for (const w of results.winners) stacks[w.id] = this.player(w.id).stack;
    this.emit('win', { no: h.no, result: results, stacks }, showdown ? ANIM.showdown : ANIM.win);
    h.street = 'done';
    h.results = results;
    this.lastResult = results;

    for (const p of [...this.players]) if (p.leaving) this.dropPlayer(p);
    this.onHandEnd();
  }

  // ---------- per-player view (never leaks hidden cards) ----------
  view(forId) {
    const h = this.hand;
    const me = this.player(forId);
    const seats = this.players.map(p => {
      const hp = h && h.ps[p.id];
      let cards = null;
      if (hp && h.shownAfter && h.shownAfter[p.id]) cards = hp.cards;
      else if (hp && !hp.folded) {
        if (p.id === forId) cards = hp.cards;
        else if ((h.results && h.results.shown[p.id]) || h.revealed) cards = hp.cards;
        else cards = ['??', '??'];
      } else if (hp && p.id === forId) cards = hp.cards; // you can still see your folded cards
      return {
        id: p.id, name: p.name, seat: p.seat, stack: p.stack, bought: p.bought,
        net: p.stack + (hp && this.handActive() ? hp.total : 0) - p.bought,
        sittingOut: p.sittingOut, connected: p.connected > 0, isHost: p.isHost,
        inHand: !!hp, folded: hp ? hp.folded : false, allIn: hp ? hp.allIn : false,
        bet: hp ? hp.bet : 0, last: hp ? hp.last : '', cards,
        isDealer: h ? h.dealerId === p.id : false,
        isTurn: h ? h.toAct === p.id : false,
      };
    });
    let myHand = null;
    if (h && h.ps[forId] && h.board.length >= 3) myHand = bestHand([...h.ps[forId].cards, ...h.board]).name;
    return {
      table: { id: this.id, sb: this.sb, bb: this.bb, buyIn: this.buyIn, started: this.started,
        handNo: this.handNo, turnSeconds: this.turnSeconds, maxSeats: MAX_SEATS },
      you: me ? { id: me.id, seat: me.seat, isHost: me.isHost, stack: me.stack, sittingOut: me.sittingOut,
        inHand: !!(h && h.ps[forId] && this.handActive()) } : null,
      seats,
      hand: h ? {
        no: h.no, street: h.street, board: h.board,
        pot: this.handActive() ? this.potTotal() : 0,
        collected: this.handActive() ? this.potTotal() - h.order.reduce((s, id) => s + h.ps[id].bet, 0) : 0,
        currentBet: h.currentBet, toAct: h.toAct, deadline: h.deadline,
      } : null,
      events: this.events.slice(-150),
      actions: me ? this.legalActions(forId) : null,
      myHand,
      result: h && h.results ? h.results : null,
      canDeal: !!(me && me.isHost && !this.handActive() && this.eligible().length >= 2),
      log: this.log.slice(-15),
      departed: this.departed,
      emotes: this.emotes.slice(-10),
      shownAfter: h && h.shownAfter ? Object.keys(h.shownAfter) : [],
      now: Date.now(),
    };
  }
}

module.exports = { Table, bestHand, rank5, compareRanks, newDeck, money, MAX_SEATS, ANIM, EMOTES };
