import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card, MatchState, Seat } from '../src/engine/types';
import { applyAuctionCall, createMatch } from '../src/engine/match';
import { RoomManager } from '../server/rooms';

vi.mock('../server/supabase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../server/supabase')>();
  return { ...actual, supabaseConfigured: false };
});

type ManagerSocket = Parameters<RoomManager['createRoom']>[0];

function harness() {
  const sockets = new Map<string, ManagerSocket>();
  const io = {
    sockets: { sockets },
    emit: vi.fn()
  };
  const manager = new RoomManager(io as never);
  return { manager, sockets, io };
}

function addSocket(
  sockets: Map<string, ManagerSocket>,
  id: string,
  name = id,
  playerKey = `${id}-key`
): ManagerSocket {
  const socket = {
    id,
    handshake: { address: '127.0.0.1' },
    data: { playerKey, displayName: name },
    emit: vi.fn(),
    join: vi.fn(),
    leave: vi.fn()
  } as unknown as ManagerSocket;
  sockets.set(id, socket);
  return socket;
}

function payload(seats: Record<Seat, 'human' | 'bot' | 'empty'>) {
  return {
    name: 'Test table',
    visibility: 'private' as const,
    scoringMode: 'single' as const,
    botLevel: 'club' as const,
    seats
  };
}

/** A 1NT contract with the opening lead still pending. */
function playableMatch(): MatchState {
  let match = createMatch({
    mode: 'single',
    startDealer: 'N',
    matchId: 'test-match',
    rng: () => 0.25
  });
  match = applyAuctionCall(match, 'N', { type: 'bid', level: 1, strain: 'NT' });
  match = applyAuctionCall(match, 'E', { type: 'pass' });
  match = applyAuctionCall(match, 'S', { type: 'pass' });
  match = applyAuctionCall(match, 'W', { type: 'pass' });
  return match;
}

describe('RoomManager seat, redaction, and claim handling', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('keeps host powers when the host changes seats', () => {
    const { manager, sockets } = harness();
    const host = addSocket(sockets, 'host', 'Host');
    const created = manager.createRoom(host, payload({ N: 'human', E: 'human', S: 'bot', W: 'bot' }));
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const room = manager.roomForSocket(host);
    expect(room).not.toBeNull();
    if (!room) return;

    expect(room.seats.N.isHost).toBe(true);
    expect(manager.seatRoom(host, 'E')).toMatchObject({ ok: true });
    expect(room.seats.E.isHost).toBe(true);
    expect(room.seats.N.isHost).toBe(false);

    // The old seat is empty now. The moved host must still be able to fill it
    // and start the match.
    expect(manager.configureSeat(host, 'N', 'bot')).toMatchObject({ ok: true });
    expect(manager.startRoom(room, host)).toMatchObject({ ok: true });

    const view = manager.viewFor(room, host);
    expect(view.seats.E.isHost).toBe(true);
    expect(view.selfKey).toBe('host-key');
    expect('hostKey' in view).toBe(false);
  });

  it('reveals dummy only to the declaring side before the opening lead', () => {
    const { manager, sockets } = harness();
    const host = addSocket(sockets, 'north', 'North');
    const defender = addSocket(sockets, 'east', 'East');
    const created = manager.createRoom(host, payload({ N: 'human', E: 'human', S: 'bot', W: 'bot' }));
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    manager.joinRoom(defender, created.code, false);
    const room = manager.roomForSocket(host);
    expect(room).not.toBeNull();
    if (!room) return;
    expect(manager.startRoom(room, host)).toMatchObject({ ok: true });
    room.match = playableMatch();

    const declaringView = manager.viewFor(room, host);
    expect(declaringView.game?.board?.dummyHand).toHaveLength(13);
    expect(declaringView.game?.board?.play?.dummyHand).toHaveLength(13);

    const defenderView = manager.viewFor(room, defender);
    expect(defenderView.game?.board?.dummyHand).toHaveLength(0);
    expect(defenderView.game?.board?.play?.dummyHand).toHaveLength(0);
    expect(defenderView.game?.board?.allHands).toBeUndefined();

    const play = room.match.boards[0]!.play!;
    const lead = play.hands.E[0] as Card;
    expect(manager.playCard(defender, lead)).toMatchObject({ ok: true });

    const afterLead = manager.viewFor(room, defender);
    expect(afterLead.game?.board?.play?.dummyHand).toHaveLength(13);
  });

  it('keeps create throttles when the same player reconnects with a new socket', () => {
    const { manager, sockets } = harness();
    const host = addSocket(sockets, 'host', 'Host');
    for (let i = 0; i < 5; i++) {
      expect(manager.createRoom(host, payload({ N: 'human', E: 'bot', S: 'bot', W: 'bot' })).ok).toBe(true);
    }
    const reconnected = addSocket(sockets, 'host-2', 'Host', 'host-key');
    const blocked = manager.createRoom(reconnected, payload({ N: 'human', E: 'bot', S: 'bot', W: 'bot' }));
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error).toContain('Too many tables');
  });

  it('lets a recent spectator reconnect without spending the join quota', () => {
    const { manager, sockets } = harness();
    const host = addSocket(sockets, 'host', 'Host');
    const created = manager.createRoom(host, payload({ N: 'human', E: 'human', S: 'bot', W: 'bot' }));
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const watcher = addSocket(sockets, 'watcher', 'Watcher', 'watcher-key');
    expect(manager.joinRoom(watcher, created.code, true)).toMatchObject({ ok: true });
    const room = manager.roomForSocket(host);
    expect(room).not.toBeNull();
    if (!room) return;
    expect(room.seats.E.playerKey).toBeNull();
    manager.disconnect(watcher);

    // Burn the shared join bucket with code guesses from the same player.
    const guesser = addSocket(sockets, 'guesser', 'Watcher', 'watcher-key');
    for (let i = 0; i < 25; i++) manager.joinRoom(guesser, 'ZZZZZZ', true);

    const returning = addSocket(sockets, 'watcher-2', 'Watcher', 'watcher-key');
    expect(manager.joinRoom(returning, created.code, true)).toMatchObject({ ok: true });
    expect(room.seats.E.playerKey).toBeNull();
    expect(room.spectators.has(returning.id)).toBe(true);
  });

  it('withdraws a claim when connected humans do not answer', () => {
    const { manager, sockets } = harness();
    const host = addSocket(sockets, 'north', 'North');
    const east = addSocket(sockets, 'east', 'East');
    const south = addSocket(sockets, 'south', 'South');
    const west = addSocket(sockets, 'west', 'West');
    const created = manager.createRoom(
      host,
      payload({ N: 'human', E: 'human', S: 'human', W: 'human' })
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    for (const socket of [east, south, west]) {
      expect(manager.joinRoom(socket, created.code, false)).toMatchObject({ ok: true });
    }
    const room = manager.roomForSocket(host);
    expect(room).not.toBeNull();
    if (!room) return;
    expect(manager.startRoom(room, host)).toMatchObject({ ok: true });
    room.match = playableMatch();

    expect(manager.claim(east, 7)).toMatchObject({ ok: true });
    expect(room.match.boards[0]!.play?.status).toBe('claim');
    expect(room.claimDeadline).not.toBeNull();

    vi.advanceTimersByTime(45_000);

    expect(room.match.boards[0]!.play?.status).toBe('playing');
    expect(room.match.boards[0]!.play?.claim).toBeUndefined();
    expect(room.claimDeadline).toBeNull();
  });
});
