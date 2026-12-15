import { describe, expect, it } from 'vitest';
import {
  computeTeamElo,
  expectedScore,
  kFactor,
  refreshEloBeforeValues,
  type RatedPlayer
} from '../server/elo';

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

  it('rebases stale updates but leaves match-marked ones alone', () => {
    const updates = computeTeamElo(players(), 'NS');
    const appliedProfiles = updates.map((update) => ({
      id: update.id,
      rating: (update.beforeRating ?? 1000) + update.delta,
      gamesRated: (update.beforeGamesRated ?? 20) + 1
    }));
    // Matching values alone are not proof this match was applied: another
    // rated game may legitimately leave the same rating and game count.
    const noMarker = refreshEloBeforeValues(updates, appliedProfiles);
    expect(noMarker.find((update) => update.id === 'n')).toMatchObject({
      beforeRating: 1012,
      beforeGamesRated: 21
    });

    const shifted = appliedProfiles.map((profile) =>
      profile.id === 'n' ? { ...profile, rating: profile.rating + 10 } : profile
    );
    const refreshed = refreshEloBeforeValues(updates, shifted, new Set(['s', 'e', 'w']));
    expect(refreshed.find((update) => update.id === 'n')).toMatchObject({
      beforeRating: 1022,
      beforeGamesRated: 21,
      delta: 12
    });
    // Players already written by this match's retry must not be applied twice.
    expect(refreshed.filter((update) => update.id !== 'n')).toEqual(
      updates.filter((update) => update.id !== 'n')
    );
  });

  it('refuses to rebase an update whose profile is missing', () => {
    const updates = computeTeamElo(players(), 'NS');
    expect(() => refreshEloBeforeValues(updates, [])).toThrow('Missing profile');
  });
});
