import type { Card, HandFeatures, Suit } from '../engine/types';
import { SUITS } from '../engine/types';
import { handFeatures, suitLength } from '../engine/cards';

export interface EvaluatedHand extends HandFeatures {
  fit3: Partial<Record<Suit, boolean>>;
  fit4: Partial<Record<Suit, boolean>>;
  quickTricks: number;
  losers: number;
  topHonors: Record<Suit, number>;
  hasTopTwo: Partial<Record<Suit, boolean>>;
  solidMinor: Suit | null;
  twoSuited: boolean;
  threeSuited: boolean;
  majorLength: number;
  minorLength: number;
}

export function evaluateHand(hand: Card[]): EvaluatedHand {
  const features = handFeatures(hand);
  const fit3: Partial<Record<Suit, boolean>> = {};
  const fit4: Partial<Record<Suit, boolean>> = {};
  const topHonors: Record<Suit, number> = { S: 0, H: 0, D: 0, C: 0 };
  for (const suit of SUITS) {
    const length = suitLength(hand, suit);
    fit3[suit] = length >= 3;
    fit4[suit] = length >= 4;
    topHonors[suit] = hand.filter((card) => card.suit === suit && card.rank >= 12).length;
  }
  const hasTopTwo: Partial<Record<Suit, boolean>> = {};
  for (const suit of SUITS) {
    hasTopTwo[suit] = hand.filter((card) => card.suit === suit && card.rank >= 13).length >= 2;
  }
  const quickTricks =
    hand.filter((card) => card.rank === 14).length +
    hand.filter((card) => card.rank === 13 && suitLength(hand, card.suit) >= 2).length +
    hand.filter((card) => card.rank === 12 && suitLength(hand, card.suit) >= 3).length * 0.5;
  let losers = 0;
  for (const suit of SUITS) {
    const length = suitLength(hand, suit);
    if (length === 0) {
      losers += 0;
      continue;
    }
    const honors = hand
      .filter((card) => card.suit === suit)
      .sort((a, b) => b.rank - a.rank)
      .slice(0, 3)
      .filter((card) => card.rank >= 12).length;
    const suitLosers = Math.max(0, 3 - honors);
    losers += Math.min(suitLosers, length);
  }
  let solidMinor: Suit | null = null;
  for (const suit of ['C', 'D'] as Suit[]) {
    const cards = hand.filter((card) => card.suit === suit).sort((a, b) => b.rank - a.rank);
    if (cards.length >= 7 && cards[0]?.rank === 14 && cards[1]?.rank === 13 && cards[2]?.rank === 12) {
      const sideAceOrKing = hand.some((card) => card.suit !== suit && (card.rank === 14 || card.rank === 13));
      if (!sideAceOrKing) solidMinor = suit;
    }
  }
  const lengths = SUITS.map((suit) => suitLength(hand, suit)).sort((a, b) => b - a);
  const twoSuited = (lengths[0] ?? 0) >= 5 && (lengths[1] ?? 0) >= 4;
  const threeSuited = (lengths[0] ?? 0) >= 4 && (lengths[1] ?? 0) >= 4 && (lengths[2] ?? 0) >= 4;
  return {
    ...features,
    fit3,
    fit4,
    quickTricks,
    losers,
    topHonors,
    hasTopTwo,
    solidMinor,
    twoSuited,
    threeSuited,
    majorLength: features.lengths.S + features.lengths.H,
    minorLength: features.lengths.D + features.lengths.C
  };
}

export function fitLength(hand: Card[], suit: Suit): number {
  return suitLength(hand, suit);
}

export function hasFit(hand: Card[], suit: Suit, minimum = 3): boolean {
  return suitLength(hand, suit) >= minimum;
}

export function longestSuit(hand: Card[]): Suit {
  let best: Suit = 'C';
  let bestLength = 0;
  for (const suit of ['S', 'H', 'D', 'C'] as Suit[]) {
    const length = suitLength(hand, suit);
    if (length > bestLength) {
      best = suit;
      bestLength = length;
    }
  }
  return best;
}

export function longestMajor(hand: Card[]): Suit | null {
  const spades = suitLength(hand, 'S');
  const hearts = suitLength(hand, 'H');
  if (spades >= 5 && spades >= hearts) return 'S';
  if (hearts >= 5) return 'H';
  return null;
}

export function bestMinor(hand: Card[]): Suit | null {
  const clubs = suitLength(hand, 'C');
  const diamonds = suitLength(hand, 'D');
  if (clubs >= 5 || diamonds >= 5) return clubs >= diamonds ? 'C' : 'D';
  return null;
}

export function isMajor(suit: Suit): boolean {
  return suit === 'S' || suit === 'H';
}

export function isMinor(suit: Suit): boolean {
  return suit === 'C' || suit === 'D';
}

export function hasVoid(hand: Card[], exclude?: Suit): boolean {
  return SUITS.some((suit) => suit !== exclude && suitLength(hand, suit) === 0);
}

export function shortnessSuits(hand: Card[], exclude?: Suit): Suit[] {
  return SUITS.filter((suit) => suit !== exclude && suitLength(hand, suit) <= 1);
}

export function stopperCount(hand: Card[]): number {
  return SUITS.filter((suit) => {
    const cards = hand.filter((card) => card.suit === suit);
    return (
      cards.some((card) => card.rank === 14) ||
      cards.some((card) => card.rank === 13) ||
      (cards.some((card) => card.rank === 12) && cards.length >= 2) ||
      (cards.some((card) => card.rank === 11) && cards.length >= 3)
    );
  }).length;
}

export function honorCount(hand: Card[], suit: Suit): number {
  return hand.filter((card) => card.suit === suit && card.rank >= 11).length;
}

export function hasHonor(hand: Card[], suit: Suit, minimumRank = 12): boolean {
  return hand.some((card) => card.suit === suit && card.rank >= minimumRank);
}

export function balancedShape(hand: Card[]): boolean {
  return evaluateHand(hand).balanced;
}

export function describeShape(hand: Card[]): string {
  const features = evaluateHand(hand);
  return `${features.lengths.S}-${features.lengths.H}-${features.lengths.D}-${features.lengths.C}`;
}
