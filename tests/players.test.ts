import { describe, expect, it } from 'vitest';
import type { PlayerEntry } from '../src/shared/protocol';
import { filterPublicPlayers, sortPublicPlayers } from '../src/shared/players';

function player(patch: Partial<PlayerEntry> & Pick<PlayerEntry, 'id' | 'username' | 'displayName'>): PlayerEntry {
  return {
    avatarSeed: patch.id,
    rating: 1000,
    gamesRated: 0,
    online: false,
    inRoom: null,
    ...patch
  };
}

describe('public player directory', () => {
  it('puts online players first, then ranks by rating and name', () => {
    const sorted = sortPublicPlayers([
      player({ id: '1', username: 'offline_ace', displayName: 'Offline Ace', rating: 1800 }),
      player({ id: '2', username: 'online_low', displayName: 'Online Low', rating: 900, online: true }),
      player({ id: '3', username: 'online_high', displayName: 'Online High', rating: 1500, online: true }),
      player({ id: '4', username: 'online_tie', displayName: 'Alpha Tie', rating: 1500, online: true })
    ]);

    expect(sorted.map((entry) => entry.username)).toEqual([
      'online_tie',
      'online_high',
      'online_low',
      'offline_ace'
    ]);
  });

  it('searches both the handle and the display name, with or without @', () => {
    const players = [
      player({ id: '1', username: 'bridge_player', displayName: 'Bridge Player' }),
      player({ id: '2', username: 'wj_fan', displayName: 'Sławomir Fan' })
    ];

    expect(filterPublicPlayers(players, { query: '@bridge' }).map((entry) => entry.id)).toEqual(['1']);
    expect(filterPublicPlayers(players, { query: 'sławomir' }).map((entry) => entry.id)).toEqual(['2']);
    expect(filterPublicPlayers(players, { query: 'FAN' }).map((entry) => entry.id)).toEqual(['2']);
  });

  it('filters to online players only', () => {
    const players = [
      player({ id: '1', username: 'away', displayName: 'Away' }),
      player({ id: '2', username: 'here', displayName: 'Here', online: true })
    ];

    expect(filterPublicPlayers(players, { onlineOnly: true }).map((entry) => entry.id)).toEqual(['2']);
  });
});
