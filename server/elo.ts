import type { Side } from '../src/engine/types';

export interface RatedPlayer {
  id: string;
  rating: number;
  gamesRated: number;
  side: Side;
}

export interface EloUpdate {
  id: string;
  delta: number;
  rated: boolean;
  /** Rating before this match; lets the fallback writer detect retries. */
  beforeRating?: number;
  /** Rated games before this match; lets the fallback writer detect retries. */
  beforeGamesRated?: number;
}

export function expectedScore(rating: number, opponent: number): number {
  return 1 / (1 + Math.pow(10, (opponent - rating) / 400));
}

export function kFactor(gamesRated: number): number {
  return gamesRated < 20 ? 40 : 24;
}

/**
 * Rebase a cached plan on the profiles as they are now. An update whose after
 * values are already present was applied by an earlier attempt and is kept as
 * is (the writer skips it). Anything else gets fresh conditional-write bases,
 * so a concurrent rated game does not make every retry fail on stale values.
 */
export function refreshEloBeforeValues(
  updates: EloUpdate[],
  profiles: readonly Pick<RatedPlayer, 'id' | 'rating' | 'gamesRated'>[]
): EloUpdate[] {
  const byId = new Map(profiles.map((profile) => [profile.id, profile]));
  return updates.map((update) => {
    const profile = byId.get(update.id);
    if (!profile) throw new Error(`Missing profile ${update.id}`);
    const beforeRating = update.beforeRating ?? profile.rating;
    const beforeGames = update.beforeGamesRated ?? profile.gamesRated;
    const afterRating = Math.max(100, beforeRating + update.delta);
    const afterGames = beforeGames + (update.rated ? 1 : 0);
    if (profile.rating === afterRating && profile.gamesRated === afterGames) return update;
    return {
      ...update,
      beforeRating: profile.rating,
      beforeGamesRated: profile.gamesRated
    };
  });
}

export function computeTeamElo(players: RatedPlayer[], winner: Side | 'tie' | null): EloUpdate[] {
  if (players.length !== 4) return [];
  const ns = players.filter((player) => player.side === 'NS');
  const ew = players.filter((player) => player.side === 'EW');
  if (ns.length !== 2 || ew.length !== 2) return [];
  const nsAvg = (ns[0]!.rating + ns[1]!.rating) / 2;
  const ewAvg = (ew[0]!.rating + ew[1]!.rating) / 2;
  const nsExpected = expectedScore(nsAvg, ewAvg);
  const actualFor = (side: Side): number =>
    winner === 'tie' || winner === null ? 0.5 : winner === side ? 1 : 0;
  const updates: EloUpdate[] = [];
  for (const player of players) {
    const expected = player.side === 'NS' ? nsExpected : 1 - nsExpected;
    const delta = Math.round(kFactor(player.gamesRated) * (actualFor(player.side) - expected));
    updates.push({
      id: player.id,
      delta,
      rated: true,
      beforeRating: player.rating,
      beforeGamesRated: player.gamesRated
    });
  }
  return updates;
}
