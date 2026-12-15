import type { BotLevel, Card, PlayState, Seat, Suit } from '../engine/types';
import { SEATS, SUITS, RANK_NAMES } from '../engine/types';
import { nextSeat, partnerOf, sideOf, suitLength } from '../engine/cards';
import {
  cardsPlayed,
  clonePlayState,
  currentTrickLeader,
  legalCards,
  trickWinner,
  trumpSuit,
  tricksRemaining
} from '../engine/play';

export type Rng = () => number;

const HONOR = 10;
const SUIT_ORDER: Suit[] = ['S', 'H', 'D', 'C'];

function rank(card: Card): number {
  return card.rank;
}

function isHonor(card: Card): boolean {
  return card.rank >= HONOR;
}

function lowest(cards: Card[], suit?: Suit): Card {
  const pool = suit ? cards.filter((card) => card.suit === suit) : cards;
  return [...(pool.length ? pool : cards)].sort((a, b) => a.rank - b.rank)[0]!;
}

function highest(cards: Card[], suit?: Suit): Card {
  const pool = suit ? cards.filter((card) => card.suit === suit) : cards;
  return [...(pool.length ? pool : cards)].sort((a, b) => b.rank - a.rank)[0]!;
}

function currentWinner(state: PlayState): { seat: Seat; card: Card } | null {
  if (state.currentTrick.length === 0) return null;
  const cards = state.currentTrick;
  const ledSuit = cards[0]!.card.suit;
  const trump = trumpSuit(state.contract);
  let best = cards[0]!;
  for (const entry of cards.slice(1)) {
    const bestTrump = trump !== null && best.card.suit === trump;
    const candidateTrump = trump !== null && entry.card.suit === trump;
    if (candidateTrump && !bestTrump) {
      best = entry;
    } else if (candidateTrump && bestTrump) {
      if (entry.card.rank > best.card.rank) best = entry;
    } else if (!bestTrump && entry.card.suit === ledSuit) {
      if (best.card.suit !== ledSuit || entry.card.rank > best.card.rank) best = entry;
    }
  }
  return { seat: best.seat, card: best.card };
}

function isBoss(card: Card, seen: Card[], hand: Card[], trump: Suit | null): boolean {
  // A card is boss only when every higher card in the suit has already been
  // played and this hand does not hold one itself. Hidden higher honours stay
  // unaccounted, so the card is not a sure winner.
  if (hand.some((c) => c.suit === card.suit && c.rank > card.rank)) return false;
  for (let rank = card.rank + 1; rank <= 14; rank++) {
    if (!seen.some((c) => c.suit === card.suit && c.rank === rank)) return false;
  }
  if (trump && card.suit !== trump && card.rank === 14) {
    // A side-suit ace can still be ruffed. Treat it as a sure boss only once
    // every trump has already appeared.
    return seen.filter((c) => c.suit === trump).length >= 13;
  }
  return true;
}

function auctionSuitHint(state: PlayState): Suit | null {
  // The contract suit is the strongest hint; the opening leader often leads it
  // against a suit contract when holding length.
  if (state.contract.strain !== 'NT') return state.contract.strain;
  return null;
}

function leadScore(state: PlayState, seat: Seat, card: Card, level: BotLevel, rng: Rng = Math.random): number {
  const trump = trumpSuit(state.contract);
  const hand = state.hands[seat];
  const dummy = state.hands[state.dummy] ?? [];
  const seen = cardsPlayed(state);
  const partner = partnerOf(seat);
  const declarerSide = sideOf(state.declarer);
  const weAreDeclarer = sideOf(seat) === declarerSide;
  let score = 0;

  if (trump && card.suit === trump) {
    score += 6;
  }
  if (card.rank === 14) score += 12;
  if (card.rank === 13) score += 8;
  if (card.rank === 12) score += 5;
  if (isBoss(card, seen, hand, trump)) score += 10;

  const length = suitLength(hand, card.suit);
  if (length >= 4) score += 4;
  if (length >= 5) score += 3;

  if (weAreDeclarer) {
    if (trump && card.suit === trump) score += 8;
    if (suitLength(dummy, card.suit) >= 3) score += 4;
  } else {
    // Lead through dummy's weakness, not into its strength.
    if (suitLength(dummy, card.suit) <= 2) score += 3;
    if (suitLength(dummy, card.suit) >= 4 && card.rank < 12) score -= 2;
    if (auctionSuitHint(state) === card.suit) score += 2;
    const partnerSuit = state.tricks
      .flatMap((trick) => trick.cards)
      .filter((entry) => entry.seat === partner)
      .map((entry) => entry.card.suit);
    if (partnerSuit.includes(card.suit)) score += 1;
  }

  // Prefer leading low from length, but cash sure winners.
  if (isBoss(card, seen, hand, trump)) score += 4;
  else score += Math.max(0, 10 - card.rank) * 0.4;

  if (level === 'friendly') score += rng() * 2;
  return score;
}

function followScore(state: PlayState, seat: Seat, card: Card, level: BotLevel, rng: Rng = Math.random): number {
  const trump = trumpSuit(state.contract);
  const winner = currentWinner(state);
  const hand = state.hands[seat];
  const partner = partnerOf(seat);
  const dummy = state.dummy;
  const seen = cardsPlayed(state);
  const ledSuit = state.currentTrick[0]!.card.suit;
  const cardsInTrick = state.currentTrick.length;
  const partnerWinning = winner?.seat === partner;
  const opponentWinning = winner != null && winner.seat !== seat && winner.seat !== partner;
  const isLast = cardsInTrick === 3;
  const isSecond = cardsInTrick === 1;
  const isThird = cardsInTrick === 2;
  const canBeat = winner == null || cardBeats(state, card, winner.card);
  const follow = card.suit === ledSuit;
  const ruffs = !follow && trump != null && card.suit === trump;
  let score = 0;

  if (partnerWinning) {
    // Do not overtake partner with boss/ace bonuses. Keep the trick safe and
    // conserve high cards for later.
    if (ruffs) score -= 8;
    if (card.rank >= 12 && cardsInTrick < 3) score -= 1;
    score += Math.max(0, 10 - card.rank) * 0.3;
    if (isLast) score += 2;
    return score;
  }

  if (opponentWinning) {
    if (canBeat) {
      if (isBoss(card, seen, hand, trump)) score += 6;
      if (card.rank === 14) score += 4;
      if (card.rank === 13) score += 2;
      score += 10;
      // Win as cheaply as possible, except third hand high.
      score += Math.max(0, 12 - card.rank) * 0.4;
      if (isThird) score += 2;
      if (isLast) score += 3;
      if (card.rank === 14) score -= 1;
      if (ruffs) {
        const value = Math.max(1, 13 - state.tricks.length);
        score += 6 + value * 0.4;
        score += Math.max(0, 10 - card.rank) * 0.2;
      }
    } else {
      // Losing cards must never outrank a card that can win the trick. Among
      // them, prefer the cheapest discard; a losing ruff only wastes a trump.
      score -= 5 + card.rank * 0.2;
      if (ruffs) score -= 3;
    }
    return score;
  }

  if (isBoss(card, seen, hand, trump)) score += 6;
  if (card.rank === 14) score += 4;
  if (card.rank === 13) score += 2;

  // Leading into the trick (should not happen for current actor unless leading).
  if (isSecond) {
    score += card.rank < 11 ? 4 : 0;
    if (card.rank === 14) score -= 3;
  }
  if (isThird) score += card.rank >= 11 ? 4 : 0;
  if (isLast) score += canBeat ? 4 : 100 - card.rank;
  if (!follow && !ruffs) score += 2;
  if (level === 'friendly') score += rng() * 2;
  return score;
}

function cardBeats(state: PlayState, card: Card, current: Card): boolean {
  const trump = trumpSuit(state.contract);
  const ledSuit = state.currentTrick[0]!.card.suit;
  const currentTrump = trump != null && current.suit === trump;
  const cardTrump = trump != null && card.suit === trump;
  if (cardTrump && !currentTrump) return true;
  if (!cardTrump && currentTrump) return false;
  if (cardTrump && currentTrump) return card.rank > current.rank;
  if (card.suit !== ledSuit) return false;
  if (current.suit !== ledSuit) return true;
  return card.rank > current.rank;
}

function chooseHeuristic(state: PlayState, seat: Seat, level: BotLevel, rng: Rng = Math.random): Card {
  const cards = legalCards(state, seat);
  if (cards.length === 1) return cards[0]!;
  const leader = state.currentTrick.length === 0;
  const scored = cards.map((card) => ({
    card,
    score: leader ? leadScore(state, seat, card, level, rng) : followScore(state, seat, card, level, rng)
  }));
  scored.sort((a, b) => b.score - a.score || a.card.rank - b.card.rank);
  return scored[0]!.card;
}

/** A quick, legal approximation of the unseen cards for Monte Carlo. */
function sampleHiddenHands(
  state: PlayState,
  seat: Seat,
  rng: Rng
): Record<Seat, Card[]> | null {
  const seen = new Set(cardsPlayed(state).map((card) => `${card.suit}${card.rank}`));
  const own = new Set(state.hands[seat].map((card) => `${card.suit}${card.rank}`));
  const dummySeat = state.dummy;
  const dummyVisible = new Set(state.hands[dummySeat].map((card) => `${card.suit}${card.rank}`));
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (let rankValue = 2; rankValue <= 14; rankValue++) {
      const key = `${suit}${rankValue}`;
      if (seen.has(key) || own.has(key) || dummyVisible.has(key)) continue;
      deck.push({ suit, rank: rankValue });
    }
  }
  const hiddenSeats = SEATS.filter((s) => s !== seat && s !== dummySeat);
  const counts = hiddenSeats.map((s) => state.hands[s].length);
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total !== deck.length) return null;
  // Fisher–Yates.
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = deck[i]!;
    deck[i] = deck[j]!;
    deck[j] = tmp;
  }
  const hands: Record<Seat, Card[]> = {
    N: [...state.hands.N],
    E: [...state.hands.E],
    S: [...state.hands.S],
    W: [...state.hands.W]
  };
  let offset = 0;
  for (let i = 0; i < hiddenSeats.length; i++) {
    hands[hiddenSeats[i]!] = deck.slice(offset, offset + counts[i]!);
    offset += counts[i]!;
  }
  return hands;
}

function playout(state: PlayState, startSeat: Seat, samples: number, rng: Rng): number {
  const clone = clonePlayState(state);
  let current = clone;
  const startSide = sideOf(startSeat);
  let guard = 0;
  while (current.status === 'playing' && guard < 60) {
    const seat = current.currentPlayer;
    const card = chooseHeuristic(current, seat, 'club', rng);
    current = applyCard(current, seat, card);
    guard++;
  }
  return current.tricksWon[startSide];
}

function applyCard(state: PlayState, seat: Seat, card: Card): PlayState {
  const hands = { ...state.hands, [seat]: state.hands[seat].filter((c) => !(c.suit === card.suit && c.rank === card.rank)) };
  const currentTrick = [...state.currentTrick, { seat, card }];
  if (currentTrick.length < 4) {
    return { ...state, hands, currentTrick, currentPlayer: nextSeat(seat) };
  }
  const winner = trickWinner(currentTrick, state.contract.strain);
  if (!winner) return state;
  const tricks = [...state.tricks, { leader: currentTrick[0]!.seat, cards: currentTrick, winner }];
  const winnerSide = sideOf(winner);
  const tricksWon = { ...state.tricksWon, [winnerSide]: state.tricksWon[winnerSide] + 1 };
  return {
    ...state,
    hands,
    currentTrick: [],
    tricks,
    tricksWon,
    currentPlayer: winner,
    status: tricks.length === 13 ? 'complete' : state.status
  };
}

function chooseExpert(state: PlayState, seat: Seat, rng: Rng): Card {
  const legal = legalCards(state, seat);
  if (legal.length === 1) return legal[0]!;
  if (state.tricks.length < 3) return chooseHeuristic(state, seat, 'expert', rng);
  const samples = 24;
  const worlds: Array<Record<Seat, Card[]>> = [];
  for (let i = 0; i < samples; i++) {
    const hands = sampleHiddenHands(state, seat, rng);
    if (!hands) return chooseHeuristic(state, seat, 'expert', rng);
    worlds.push(hands);
  }
  let best = legal[0]!;
  let bestValue = -Infinity;
  for (const card of legal) {
    let total = 0;
    for (const hands of worlds) {
      const sampled: PlayState = { ...state, hands };
      let current = applyCard(sampled, seat, card);
      if (current.status !== 'playing') {
        total += current.tricksWon[sideOf(seat)];
        continue;
      }
      total += playout(current, seat, 1, rng);
    }
    const value = total / worlds.length;
    if (value > bestValue) {
      bestValue = value;
      best = card;
    }
  }
  return best;
}

/** Rank every legal card with the same heuristic the bots use. */
export function rankLegalCards(
  state: PlayState,
  seat: Seat,
  level: BotLevel = 'club',
  rng: Rng = Math.random
): Array<{ card: Card; score: number }> {
  const cards = legalCards(state, seat);
  const leader = state.currentTrick.length === 0;
  return cards
    .map((card) => ({
      card,
      score: leader ? leadScore(state, seat, card, level, rng) : followScore(state, seat, card, level, rng)
    }))
    .sort((a, b) => b.score - a.score || a.card.rank - b.card.rank);
}

export interface BotPlayOptions {
  level?: BotLevel;
  rng?: Rng;
}

export function chooseCard(state: PlayState, seat: Seat, options: BotPlayOptions = {}): Card {
  if (state.status !== 'playing') throw new Error('Play is not active');
  if (state.currentPlayer !== seat) throw new Error('Not this seat’s turn');
  const level = options.level ?? 'club';
  const rng = options.rng ?? Math.random;
  const legal = legalCards(state, seat);
  if (legal.length === 0) throw new Error('No legal cards');
  if (legal.length === 1) return legal[0]!;
  if (level === 'friendly') {
    const heuristic = chooseHeuristic(state, seat, 'friendly', rng);
    if (rng() < 0.2) {
      const alternatives = legal.filter((card) => !(card.suit === heuristic.suit && card.rank === heuristic.rank));
      return alternatives[Math.floor(rng() * alternatives.length)] ?? heuristic;
    }
    return heuristic;
  }
  if (level === 'expert' && state.tricks.length >= 3 && tricksRemaining(state) >= 2) {
    return chooseExpert(state, seat, rng);
  }
  return chooseHeuristic(state, seat, level, rng);
}

export function cardLabel(card: Card): string {
  return `${RANK_NAMES[card.rank]}${card.suit}`;
}

export { currentWinner, isBoss, cardBeats };
