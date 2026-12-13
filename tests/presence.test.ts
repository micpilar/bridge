import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Profile } from '../src/shared/protocol';
import { publicProfiles } from '../server/supabase';
import { RoomManager } from '../server/rooms';

vi.mock('../server/supabase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../server/supabase')>();
  return { ...actual, supabaseConfigured: true, publicProfiles: vi.fn() };
});

const profile = (id: string, displayName: string): Profile => ({
  id,
  username: id,
  displayName,
  avatarSeed: id,
  rating: 1000,
  gamesRated: 0
});

type ManagerSocket = Parameters<RoomManager['createRoom']>[0];

function harness() {
  const sockets = new Map<string, ManagerSocket>();
  const io = {
    sockets: { sockets },
    emit: vi.fn()
  };
  const manager = new RoomManager(io as never);
  return { manager, sockets };
}

function addSocket(sockets: Map<string, ManagerSocket>, id: string): ManagerSocket {
  const socket = {
    id,
    handshake: { address: `10.0.0.${sockets.size + 1}` },
    data: { playerKey: id, accountId: id, displayName: id },
    emit: vi.fn(),
    join: vi.fn(),
    leave: vi.fn()
  } as unknown as ManagerSocket;
  sockets.set(id, socket);
  return socket;
}

describe('presence broadcasts and profile cache', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(publicProfiles).mockReset();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('emits one debounced presence update and stops re-arming', async () => {
    vi.mocked(publicProfiles).mockResolvedValue([profile('a', 'A')]);
    const { manager, sockets } = harness();
    const socket = addSocket(sockets, 'a');

    manager.registerPresence(socket);
    await vi.advanceTimersByTimeAsync(300);

    const emit = socket.emit as unknown as { mock: { calls: Array<[string, ...unknown[]]> } };
    const updates = () => emit.mock.calls.filter(([event]) => event === 'presence:update').length;
    expect(updates()).toBe(1);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(updates()).toBe(1);
    expect(publicProfiles).toHaveBeenCalledTimes(1);
  });

  it('does not repopulate the cache from a scan that raced an invalidation', async () => {
    let resolveFirst: (profiles: Profile[]) => void = () => {};
    const first = new Promise<Profile[]>((resolve) => {
      resolveFirst = resolve;
    });
    vi.mocked(publicProfiles).mockReturnValueOnce(first);

    const { manager } = harness();
    const pending = manager.listPlayers();
    manager.invalidateProfileCache();
    resolveFirst([profile('old', 'Old')]);
    await pending;

    vi.mocked(publicProfiles).mockResolvedValueOnce([profile('new', 'New')]);
    const players = await manager.listPlayers();
    expect(players[0]?.displayName).toBe('New');
    expect(publicProfiles).toHaveBeenCalledTimes(2);
  });
});
