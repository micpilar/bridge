import { describe, expect, it } from 'vitest';
import type { Card, Contract, PlayState, Suit } from '../src/engine/types';
import { chooseCard, isBoss, rankLegalCards } from '../src/bots/play';
import { hintCards, trickSummary } from '../src/bots/hints';

function card(suit: Suit, rank: number): Card {
  return { suit, rank };
}

function playState(contract: Contract, partial: Partial<PlayState> = {}): PlayState {
  return {
    contract,
    hands: partial.hands ?? { N: [], E: [], S: [], W: [] },
    declarer: partial.declarer ?? 'S',
    dummy: partial.dummy ?? 'N',
    openingLeader: partial.openingLeader ?? 'W',
    currentPlayer: partial.currentPlayer ?? 'S',
    currentTrick: partial.currentTrick ?? [],
    tricks: partial.tricks ?? [],
    tricksWon: partial.tricksWon ?? { NS: 0, EW: 0 },
    status: partial.status ?? 'playing',
    claim: partial.claim
  };
}

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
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

function contract(strain: Contract['strain'], declarer: Contract['declarer'] = 'S'): Contract {
  return { level: 4, strain, declarer, doubled: 0 };
}

describe('follow-play ranking', () => {
  it('ranks a card that wins the trick above one that cannot beat the current winner', () => {
    const state = playState(contract('NT'), {
      hands: {
        N: [card('S', 2)],
        E: [card('S', 4)],
        S: [card('S', 10), card('S', 2)],
        W: [card('S', 9)]
      },
      currentPlayer: 'S',
      currentTrick: [
        { seat: 'W', card: card('S', 9) },
        { seat: 'N', card: card('S', 2) },
        { seat: 'E', card: card('S', 4) }
      ]
    });
    const ranked = rankLegalCards(state, 'S', 'club');
    expect(ranked.map(({ card }) => card)).toEqual([card('S', 10), card('S', 2)]);
    expect(ranked[0]!.score).toBeGreaterThan(ranked[1]!.score);
  });

  it('keeps the low card under partner’s ace instead of overtaking', () => {
    const state = playState(contract('NT'), {
      hands: {
        N: [card('S', 14)],
        E: [card('S', 3)],
        S: [card('S', 13), card('S', 2)],
        W: [card('S', 5)]
      },
      currentPlayer: 'S',
      currentTrick: [
        { seat: 'W', card: card('S', 5) },
        { seat: 'N', card: card('S', 14) },
        { seat: 'E', card: card('S', 3) }
      ]
    });
    const ranked = rankLegalCards(state, 'S', 'club');
    expect(ranked.map(({ card }) => card)).toEqual([card('S', 2), card('S', 13)]);
  });

  it('keeps the trump ace when partner’s king is already winning', () => {
    const state = playState(contract('H', 'W'), {
      declarer: 'W',
      dummy: 'E',
      openingLeader: 'N',
      hands: {
        N: [card('H', 13)],
        E: [card('H', 4)],
        S: [card('H', 14), card('H', 2)],
        W: [card('H', 3)]
      },
      currentPlayer: 'S',
      currentTrick: [
        { seat: 'N', card: card('H', 13) },
        { seat: 'E', card: card('H', 4) }
      ]
    });
    const ranked = rankLegalCards(state, 'S', 'club');
    expect(ranked.map(({ card }) => card)).toEqual([card('H', 2), card('H', 14)]);
  });
});

describe('follow hints', () => {
  it('sees the partial-trick winner and explains partner is winning', () => {
    const state = playState(contract('H', 'W'), {
      declarer: 'W',
      dummy: 'E',
      openingLeader: 'N',
      hands: {
        N: [card('H', 13)],
        E: [card('H', 4)],
        S: [card('H', 14), card('H', 2)],
        W: [card('H', 3)]
      },
      currentPlayer: 'S',
      currentTrick: [
        { seat: 'N', card: card('H', 13) },
        { seat: 'E', card: card('H', 4) }
      ]
    });
    const hints = hintCards(state, 'S');
    expect(hints[0]!.rule).toBe('follow-partner');
    expect(hints[0]!.explanation).toContain('Partner is winning');
    expect(trickSummary(state)).toBe('N wins the trick');
  });

  it('does not describe a losing trump as a winning ruff', () => {
    const state = playState(contract('H'), {
      hands: {
        N: [card('S', 2)],
        E: [card('H', 13)],
        S: [card('H', 12), card('H', 2)],
        W: [card('S', 13)]
      },
      currentPlayer: 'S',
      currentTrick: [
        { seat: 'W', card: card('S', 13) },
        { seat: 'N', card: card('S', 2) },
        { seat: 'E', card: card('H', 13) }
      ]
    });
    const hints = hintCards(state, 'S');
    expect(hints).toHaveLength(2);
    expect(hints.every((hint) => hint.rule === 'follow-ruff-losing')).toBe(true);
    expect(hints[0]!.explanation).toContain('would not beat');
  });

  it('describes a trump that beats the current winner as a ruff', () => {
    const state = playState(contract('H'), {
      hands: {
        N: [card('S', 2)],
        E: [card('S', 12)],
        S: [card('H', 2), card('C', 3)],
        W: [card('S', 13)]
      },
      currentPlayer: 'S',
      currentTrick: [
        { seat: 'W', card: card('S', 13) },
        { seat: 'N', card: card('S', 2) },
        { seat: 'E', card: card('S', 12) }
      ]
    });
    const hints = hintCards(state, 'S');
    expect(hints[0]!.card).toEqual(card('H', 2));
    expect(hints[0]!.rule).toBe('follow-ruff');
  });
});

describe('seeded friendly play', () => {
  it('threads the injected rng through every friendly noise roll', () => {
    const state = playState(contract('NT'), {
      hands: {
        N: [],
        E: [],
        S: [card('S', 14), card('S', 13), card('S', 2)],
        W: []
      },
      currentPlayer: 'S'
    });
    const original = Math.random;
    Math.random = () => {
      throw new Error('friendly noise used Math.random');
    };
    try {
      const first = rankLegalCards(state, 'S', 'friendly', seeded(7));
      const second = rankLegalCards(state, 'S', 'friendly', seeded(7));
      expect(first).toEqual(second);
      expect(() => chooseCard(state, 'S', { level: 'friendly', rng: seeded(11) })).not.toThrow();
    } finally {
      Math.random = original;
    }
  });
});
