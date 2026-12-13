import { describe, expect, it } from 'vitest';
import type { Card, Suit } from '../src/engine/types';
import { isBoss } from '../src/bots/play';

function card(suit: Suit, rank: number): Card {
  return { suit, rank };
}

function trumps(count: number): Card[] {
  const ranks = [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
  return ranks.slice(0, count).map((rank) => card('H', rank));
}

describe('boss-card detection', () => {
  it('does not call a card boss while a higher honour is unseen', () => {
    expect(isBoss(card('S', 13), [], [card('S', 13)], null)).toBe(false);
    expect(isBoss(card('S', 13), [card('S', 14)], [card('S', 13)], null)).toBe(true);
  });

  it('does not call a lower honour boss while this hand holds a higher one', () => {
    expect(isBoss(card('S', 12), [card('S', 14), card('S', 13)], [card('S', 13), card('S', 12)], null)).toBe(false);
  });

  it('treats a side-suit ace as boss only once every trump is gone', () => {
    expect(isBoss(card('S', 14), [], [card('S', 14)], 'H')).toBe(false);
    expect(isBoss(card('S', 14), trumps(12), [card('S', 14)], 'H')).toBe(false);
    expect(isBoss(card('S', 14), trumps(13), [card('S', 14)], 'H')).toBe(true);
  });
});
