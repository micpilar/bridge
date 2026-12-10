import type { PlayerEntry } from './protocol';

/** Public directory order: online first, then rating, then display name. */
export function sortPublicPlayers(players: PlayerEntry[]): PlayerEntry[] {
  return [...players].sort((a, b) =>
    Number(b.online) - Number(a.online) ||
    b.rating - a.rating ||
    a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' })
  );
}

export function filterPublicPlayers(
  players: PlayerEntry[],
  options: { query?: string; onlineOnly?: boolean } = {}
): PlayerEntry[] {
  const needle = (options.query ?? '').trim().toLowerCase().replace(/^@/, '');
  return sortPublicPlayers(players.filter((player) => {
    if (options.onlineOnly && !player.online) return false;
    if (!needle) return true;
    return (
      player.username.toLowerCase().includes(needle) ||
      player.displayName.toLowerCase().includes(needle)
    );
  }));
}
