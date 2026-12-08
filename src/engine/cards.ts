import type {
  Card,
  Deal,
  HandFeatures,
  Rank,
  Seat,
  Side,
  Suit,
  Vulnerability
} from './types';
import { RANK_NAMES, SEATS, SUITS, SUIT_SYMBOLS } from './types';

export type Rng = () => number;

export function defaultRng(): Rng {
  // crypto is available in browsers and Node 18+.
  const cryptoObj = globalThis.crypto;
  return () => {
    if (cryptoObj?.getRandomValues) {
      const values = new Uint32Array(1);
      cryptoObj.getRandomValues(values);
      return values[0]! / 0x100000000;
    }
    return Math.random();
  };
}

export function makeDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (let rank = 2; rank <= 14; rank++) {
      deck.push({ suit, rank });
    }
  }
  return deck;
}

export function shuffle<T>(items: T[], rng: Rng = defaultRng()): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

export function sortHand(hand: Card[]): Card[] {
  return [...hand].sort((a, b) => {
    const suitDiff = SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit);
    if (suitDiff !== 0) return suitDiff;
    return b.rank - a.rank;
  });
}

export function dealHands(rng: Rng = defaultRng()): Record<Seat, Card[]> {
  const deck = shuffle(makeDeck(), rng);
  const hands: Record<Seat, Card[]> = { N: [], E: [], S: [], W: [] };
  for (let i = 0; i < 52; i++) {
    hands[SEATS[i % 4]!].push(deck[i]!);
  }
  for (const seat of SEATS) hands[seat] = sortHand(hands[seat]);
  return hands;
}

export function createDeal(
  boardNumber: number,
  dealer: Seat,
  vulnerability: Vulnerability,
  rng: Rng = defaultRng()
): Deal {
  return {
    boardNumber,
    dealer,
    vulnerability,
    hands: dealHands(rng)
  };
}

export function nextSeat(seat: Seat): Seat {
  const index = SEATS.indexOf(seat);
  return SEATS[(index + 1) % 4]!;
}

export function previousSeat(seat: Seat): Seat {
  const index = SEATS.indexOf(seat);
  return SEATS[(index + 3) % 4]!;
}

export function partnerOf(seat: Seat): Seat {
  const map: Record<Seat, Seat> = { N: 'S', S: 'N', E: 'W', W: 'E' };
  return map[seat];
}

export function sideOf(seat: Seat): Side {
  return seat === 'N' || seat === 'S' ? 'NS' : 'EW';
}

export function otherSide(side: Side): Side {
  return side === 'NS' ? 'EW' : 'NS';
}

export function opponentsOf(seat: Seat): [Seat, Seat] {
  const partner = partnerOf(seat);
  return SEATS.filter((s) => s !== seat && s !== partner) as [Seat, Seat];
}

export function isSameSide(a: Seat, b: Seat): boolean {
  return sideOf(a) === sideOf(b);
}

export function isVulnerable(vulnerability: Vulnerability, side: Side): boolean {
  return vulnerability === 'both' || vulnerability === side;
}

export function vulnerabilityForChicago(index: number, startDealer: Seat): Vulnerability {
  const dealer = boardDealer(startDealer, index);
  if (index === 0) return 'none';
  if (index === 3) return 'both';
  return sideOf(dealer);
}

export function vulnerabilityForRubber(games: Record<Side, number>): Vulnerability {
  const ns = games.NS > 0;
  const ew = games.EW > 0;
  if (ns && ew) return 'both';
  if (ns) return 'NS';
  if (ew) return 'EW';
  return 'none';
}

export function boardDealer(startDealer: Seat, index: number): Seat {
  return SEATS[(SEATS.indexOf(startDealer) + index) % 4]!;
}

export function hcp(hand: Card[]): number {
  return hand.reduce((total, card) => {
    if (card.rank === 14) return total + 4;
    if (card.rank === 13) return total + 3;
    if (card.rank === 12) return total + 2;
    if (card.rank === 11) return total + 1;
    return total;
  }, 0);
}

export function controls(hand: Card[]): number {
  return hand.reduce((total, card) => {
    if (card.rank === 14) return total + 2;
    if (card.rank === 13) return total + 1;
    return total;
  }, 0);
}

export function suitLength(hand: Card[], suit: Suit): number {
  return hand.filter((card) => card.suit === suit).length;
}

export function suitHonors(hand: Card[], suit: Suit): number {
  return hand.filter((card) => card.suit === suit && card.rank >= 10).length;
}

export function shapeOf(hand: Card[]): Record<Suit, number> {
  return {
    S: suitLength(hand, 'S'),
    H: suitLength(hand, 'H'),
    D: suitLength(hand, 'D'),
    C: suitLength(hand, 'C')
  };
}

export function isBalanced(hand: Card[]): boolean {
  const shape = shapeOf(hand);
  const lengths = Object.values(shape).sort((a, b) => b - a);
  const [a, b, c, d] = lengths as [number, number, number, number];
  if (a === 4 && b === 3 && c === 3 && d === 3) return true;
  if (a === 4 && b === 4 && c === 3 && d === 2) return true;
  if (a === 5 && b === 3 && c === 3 && d === 2) return true;
  return false;
}

export function isSemiBalanced(hand: Card[]): boolean {
  if (isBalanced(hand)) return true;
  const shape = shapeOf(hand);
  const lengths = Object.values(shape).sort((a, b) => b - a);
  const [a, b, c, d] = lengths as [number, number, number, number];
  if (a === 5 && b === 4 && c === 2 && d === 2) return true;
  if (a === 6 && b === 3 && c === 2 && d === 2) return true;
  if (a === 4 && b === 4 && c === 4 && d === 1) return true;
  return false;
}

export function hasStopper(hand: Card[], suit: Suit): boolean {
  const cards = hand.filter((card) => card.suit === suit);
  if (cards.some((card) => card.rank === 14)) return true;
  if (cards.some((card) => card.rank === 13)) return true;
  if (cards.some((card) => card.rank === 12) && cards.length >= 2) return true;
  if (cards.some((card) => card.rank === 11) && cards.length >= 3) return true;
  return false;
}

export function handFeatures(hand: Card[]): HandFeatures {
  const shape = shapeOf(hand);
  const lengths = shape;
  const longest = SUITS.filter((suit) => shape[suit] === Math.max(...Object.values(shape)));
  const shortness = SUITS.filter((suit) => shape[suit] <= 1);
  const honors: Record<Suit, number> = {
    S: suitHonors(hand, 'S'),
    H: suitHonors(hand, 'H'),
    D: suitHonors(hand, 'D'),
    C: suitHonors(hand, 'C')
  };
  const stoppers: Partial<Record<Suit, boolean>> = {};
  for (const suit of SUITS) stoppers[suit] = hasStopper(hand, suit);
  return {
    hcp: hcp(hand),
    controls: controls(hand),
    shape,
    lengths,
    longest,
    balanced: isBalanced(hand),
    semibalanced: isSemiBalanced(hand),
    shortness,
    honors,
    stoppers,
    hasVoid: Object.values(shape).some((length) => length === 0),
    singleton: Object.values(shape).some((length) => length === 1)
  };
}

export function hasSuit(hand: Card[], suit: Suit): boolean {
  return hand.some((card) => card.suit === suit);
}

export function cardsInSuit(hand: Card[], suit: Suit): Card[] {
  return hand.filter((card) => card.suit === suit);
}

export function removeCard(hand: Card[], card: Card): Card[] {
  return hand.filter((c) => !(c.suit === card.suit && c.rank === card.rank));
}

export function cardKey(card: Card): string {
  return `${card.suit}${card.rank}`;
}

export function cardName(card: Card, locale: 'en' | 'pl' = 'en'): string {
  return locale === 'pl'
    ? `${RANK_NAMES[card.rank]}${SUIT_SYMBOLS[card.suit]}`
    : `${RANK_NAMES[card.rank]}${SUIT_SYMBOLS[card.suit]}`;
}

export function handToString(hand: Card[]): string {
  return sortHand(hand)
    .map((card) => `${RANK_NAMES[card.rank]}${card.suit}`)
    .join(' ');
}

export function rankName(rank: Rank): string {
  return RANK_NAMES[rank] ?? String(rank);
}

export function highestCard(cards: Card[], strain: Suit | 'NT', ledSuit?: Suit): Card | null {
  if (cards.length === 0) return null;
  const trump = strain === 'NT' ? null : strain;
  const suit = ledSuit ?? cards[0]!.suit;
  const candidates = cards.filter((card) => card.suit === suit);
  if (trump) {
    const trumps = cards.filter((card) => card.suit === trump);
    if (trumps.length > 0) return trumps.reduce((best, card) => (card.rank > best.rank ? card : best));
  }
  if (candidates.length === 0) return null;
  return candidates.reduce((best, card) => (card.rank > best.rank ? card : best));
}

export function sideHasVulnerability(vulnerability: Vulnerability, side: Side): boolean {
  return isVulnerable(vulnerability, side);
}
