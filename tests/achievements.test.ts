import { describe, expect, it } from 'vitest';
import type { BoardResult, Contract, MatchState, ScoringMode, Seat, Side, Vulnerability } from '../src/engine/types';
import { achievementCodesForMatch } from '../src/shared/achievements';

function contract(level: number, strain: Contract['strain'], declarer: Seat, doubled: Contract['doubled'] = 0): Contract {
  return { level, strain, declarer, doubled };
}

function result(
  contractValue: Contract | null,
  score: number,
  made = score > 0
): BoardResult {
  return {
    contract: contractValue,
    tricksTaken: contractValue ? contractValue.level + 6 : 0,
    made,
    score,
    scoringSide: contractValue ? (contractValue.declarer === 'N' || contractValue.declarer === 'S' ? 'NS' : 'EW') : null,
    breakdown: []
  };
}

function match(input: {
  mode: ScoringMode;
  winner: Side | 'tie' | null;
  results: BoardResult[];
  scores?: Record<Side, number>;
}): MatchState {
  const boards = input.results.map((boardResult, index) => ({
    index,
    deal: {
      boardNumber: index + 1,
      dealer: 'N' as Seat,
      vulnerability: 'none' as Vulnerability,
      hands: { N: [], E: [], S: [], W: [] }
    },
    auction: { dealer: 'N' as Seat, vulnerability: 'none' as Vulnerability, calls: [] },
    play: null,
    result: boardResult,
    status: 'scored' as const
  }));
  return {
    id: 'test',
    mode: input.mode,
    boards,
    currentBoardIndex: boards.length - 1,
    scores: input.scores ?? { NS: 0, EW: 0 },
    legs: { NS: 0, EW: 0 },
    games: { NS: 0, EW: 0 },
    dealer: 'N',
    vulnerability: 'none',
    status: 'finished',
    winner: input.winner,
    startedAt: 0
  };
}

describe('match achievements', () => {
  it('awards slam and doubled-game badges for the declaring side', () => {
    const state = match({
      mode: 'chicago',
      winner: 'NS',
      results: [result(contract(6, 'H', 'N'), 980), result(contract(4, 'S', 'S', 1), 590)]
    });
    expect(achievementCodesForMatch(state, 'NS')).toEqual(expect.arrayContaining(['slam', 'doubled_game']));
    expect(achievementCodesForMatch(state, 'EW')).not.toEqual(expect.arrayContaining(['slam', 'doubled_game']));
  });

  it('does not treat a single-deal win as a clean sheet', () => {
    const state = match({
      mode: 'single',
      winner: 'NS',
      scores: { NS: 420, EW: 0 },
      results: [result(contract(4, 'S', 'S'), 420)]
    });
    expect(achievementCodesForMatch(state, 'NS')).not.toContain('shutout');
  });

  it('detects a clean sheet from board results, not a net-zero total', () => {
    const conceded = match({
      mode: 'chicago',
      winner: 'NS',
      scores: { NS: 100, EW: 0 },
      results: [result(contract(2, 'H', 'E'), 110), result(contract(4, 'S', 'S'), 620)]
    });
    expect(achievementCodesForMatch(conceded, 'NS')).not.toContain('shutout');

    const clean = match({
      mode: 'chicago',
      winner: 'NS',
      scores: { NS: 620, EW: 0 },
      results: [result(contract(4, 'S', 'S'), 620), result(contract(3, 'NT', 'E'), -100, false)]
    });
    expect(achievementCodesForMatch(clean, 'NS')).toContain('shutout');
  });
});
