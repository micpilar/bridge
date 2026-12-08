import type { MatchState, Side } from '../src/engine/types';
import type { Profile } from '../src/shared/protocol';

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
}

export function expectedScore(rating: number, opponent: number): number {
  return 1 / (1 + Math.pow(10, (opponent - rating) / 400));
}

export function kFactor(gamesRated: number): number {
  return gamesRated < 20 ? 40 : 24;
}

export function computeTeamElo(players: RatedPlayer[], winner: Side | 'tie' | null): EloUpdate[] {
  if (players.length !== 4) return [];
  const ns = players.filter((player) => player.side === 'NS');
  const ew = players.filter((player) => player.side === 'EW');
  if (ns.length !== 2 || ew.length !== 2) return [];
  const nsAvg = (ns[0]!.rating + ns[1]!.rating) / 2;
  const ewAvg = (ew[0]!.rating + ew[1]!.rating) / 2;
  const nsExpected = expectedScore(nsAvg, ewAvg);
  const actual = winner === 'NS' ? 1 : winner === 'EW' ? 0 : 0.5;
  const updates: EloUpdate[] = [];
  for (const player of players) {
    const expected = player.side === 'NS' ? nsExpected : 1 - nsExpected;
    const delta = Math.round(kFactor(player.gamesRated) * (actual - expected));
    updates.push({ id: player.id, delta, rated: true });
  }
  return updates;
}

export function ratedPlayersFromProfiles(
  match: MatchState,
  seats: Record<Side, [Profile | null, Profile | null]>,
  accountIds: Partial<Record<Side, [string | null, string | null]>>
): RatedPlayer[] {
  void match;
  void seats;
  void accountIds;
  return [];
}
