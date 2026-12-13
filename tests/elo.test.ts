import { describe, expect, it } from 'vitest';
import { computeTeamElo, expectedScore, kFactor, type RatedPlayer } from '../server/elo';

function players(gamesRated = 20): RatedPlayer[] {
  return [
    { id: 'n', rating: 1000, gamesRated, side: 'NS' },
    { id: 's', rating: 1000, gamesRated, side: 'NS' },
    { id: 'e', rating: 1000, gamesRated, side: 'EW' },
    { id: 'w', rating: 1000, gamesRated, side: 'EW' }
  ];
}

describe('Elo', () => {
  it('uses the logistic expected score and K-factor schedule', () => {
    expect(expectedScore(1000, 1000)).toBe(0.5);
    expect(expectedScore(1200, 1000)).toBeGreaterThan(0.5);
    expect(kFactor(0)).toBe(40);
    expect(kFactor(19)).toBe(40);
    expect(kFactor(20)).toBe(24);
  });

  it('awards points to the winning side and subtracts from the losers', () => {
    const nsWin = computeTeamElo(players(), 'NS');
    expect(nsWin.map((update) => update.delta)).toEqual([12, 12, -12, -12]);

    const ewWin = computeTeamElo(players(), 'EW');
    expect(ewWin.map((update) => update.delta)).toEqual([-12, -12, 12, 12]);
  });

  it('leaves both sides unchanged on a tie', () => {
    expect(computeTeamElo(players(), 'tie').every((update) => update.delta === 0)).toBe(true);
  });

  it('applies the provisional K-factor to new players', () => {
    const updates = computeTeamElo(players(0), 'NS');
    expect(updates.map((update) => update.delta)).toEqual([20, 20, -20, -20]);
  });

  it('carries the pre-game rating and game count so retries are idempotent', () => {
    const updates = computeTeamElo(players(7), 'EW');
    expect(updates.map(({ beforeRating, beforeGamesRated }) => [beforeRating, beforeGamesRated])).toEqual([
      [1000, 7],
      [1000, 7],
      [1000, 7],
      [1000, 7]
    ]);
  });
});
