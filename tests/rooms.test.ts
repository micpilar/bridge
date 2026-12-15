import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card, MatchState, Seat } from '../src/engine/types';
import { applyAuctionCall, createMatch, currentBoard } from '../src/engine/match';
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

/** Two humans (N declarer, E defender) and two bots, with E's lead on the table. */
function takebackTable() {
  const { manager, sockets, io } = harness();
  const north = addSocket(sockets, 'north', 'North');
  const east = addSocket(sockets, 'east', 'East');
  const created = manager.createRoom(
    north,
    payload({ N: 'human', E: 'human', S: 'bot', W: 'bot' })
  );
  if (!created.ok) throw new Error(created.error);
  expect(manager.joinRoom(east, created.code, false)).toMatchObject({ ok: true });
  const room = manager.roomForSocket(north);
  if (!room) throw new Error('Missing room');
  expect(manager.startRoom(room, north)).toMatchObject({ ok: true });
  room.match = playableMatch();
  const lead = room.match.boards[0]!.play!.hands.E[0] as Card;
  expect(manager.playCard(east, lead)).toMatchObject({ ok: true });
  return { manager, room, north, east, io };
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

  it('starts the takeback clock at proposal and auto-accepts on silence', async () => {
    const { manager, room, north, east } = takebackTable();

    expect(manager.undoPlay(east)).toMatchObject({ ok: true });
    const view = manager.viewFor(room, north);
    expect(view.undoDeadline).not.toBeNull();
    expect((view.undoDeadline ?? 0) - Date.now()).toBe(45_000);
    expect(view.game?.board?.play?.undoRequest?.by).toBe('E');
    expect(view.game?.board?.play?.canRespondToUndo).toBe(true);
    expect(view.game?.board?.play?.controllable).toBe(false);

    // Play is paused while the table answers.
    const dummyCard = currentBoard(room.match!)!.play!.hands.S[0] as Card;
    expect(manager.playCard(north, dummyCard)).toMatchObject({
      ok: false,
      error: 'Wait for the takeback request to be answered.'
    });
    expect(manager.claim(north, 1)).toMatchObject({ ok: false });
    expect(manager.concede(north)).toMatchObject({ ok: false });

    await vi.advanceTimersByTimeAsync(45_000);

    const board = currentBoard(room.match!)!;
    expect(board.play?.currentPlayer).toBe('E');
    expect(board.play?.hands.E).toHaveLength(13);
    expect(room.undo).toBeNull();
    expect(room.undoRequest).toBeNull();
    expect(room.undoDeadline).toBeNull();
  });

  it('uses the shorter takeback clock when a responder is disconnected', async () => {
    const { manager, room, north, east } = takebackTable();
    room.seats.N.connected = false;

    expect(manager.undoPlay(east)).toMatchObject({ ok: true });
    const view = manager.viewFor(room, north);
    expect((view.undoDeadline ?? 0) - Date.now()).toBe(12_000);

    await vi.advanceTimersByTimeAsync(12_000);

    const board = currentBoard(room.match!)!;
    expect(board.play?.currentPlayer).toBe('E');
    expect(board.play?.hands.E).toHaveLength(13);
    expect(room.undoRequest).toBeNull();
  });

  it('restores the position when every responder accepts', async () => {
    const { manager, room, north, east } = takebackTable();
    expect(manager.undoPlay(east)).toMatchObject({ ok: true });
    expect(manager.respondToUndo(north, true)).toMatchObject({ ok: true });

    await vi.advanceTimersByTimeAsync(2_000);

    let board = currentBoard(room.match!)!;
    expect(board.play?.currentPlayer).toBe('E');
    expect(board.play?.hands.E).toHaveLength(13);
    expect(room.undo).toBeNull();

    // A replay gets a fresh snapshot, so a second takeback is allowed.
    const replay = board.play!.hands.E[0] as Card;
    expect(manager.playCard(east, replay)).toMatchObject({ ok: true });
    expect(manager.undoPlay(east)).toMatchObject({ ok: true });
    expect(manager.respondToUndo(north, true)).toMatchObject({ ok: true });
    await vi.advanceTimersByTimeAsync(2_000);

    board = currentBoard(room.match!)!;
    expect(board.play?.currentPlayer).toBe('E');
    expect(board.play?.hands.E).toHaveLength(13);
  });

  it('rejects a takeback on one objection and blocks the proposer until their next play', () => {
    const { manager, room, north, east } = takebackTable();
    expect(manager.undoPlay(east)).toMatchObject({ ok: true });
    expect(manager.respondToUndo(north, false)).toMatchObject({ ok: true });

    const board = currentBoard(room.match!)!;
    expect(board.play?.hands.E).toHaveLength(12);
    expect(room.undo).toBeNull();

    const view = manager.viewFor(room, east);
    expect(view.game?.board?.play?.undoRequest).toBeUndefined();
    expect(view.game?.board?.play?.canUndo).toBe(false);
    expect(manager.undoPlay(east)).toMatchObject({
      ok: false,
      error: 'You can propose another takeback on your next turn.'
    });
  });

  it('pins guest quotas to the proxy-appended address, not a rotating key or first hop', () => {
    const { manager, sockets } = harness();
    const createAs = (id: string, firstHop: string) => {
      const socket = addSocket(sockets, id, id, `${id}-key`);
      (socket.handshake as unknown as { headers: Record<string, string> }).headers = {
        'x-forwarded-for': `${firstHop}, 9.9.9.9`
      };
      return socket;
    };

    for (let i = 0; i < 5; i += 1) {
      expect(
        manager.createRoom(
          createAs(`guest-${i}`, `10.0.0.${i}`),
          payload({ N: 'human', E: 'bot', S: 'bot', W: 'bot' })
        )
      ).toMatchObject({ ok: true });
    }
    expect(
      manager.createRoom(
        createAs('guest-5', '10.0.0.99'),
        payload({ N: 'human', E: 'bot', S: 'bot', W: 'bot' })
      )
    ).toMatchObject({ ok: false });
  });

  it('keeps a lobby seat while another tab of the same player remains', () => {
    const { manager, sockets } = harness();
    const host = addSocket(sockets, 'host', 'Host');
    const created = manager.createRoom(host, payload({ N: 'human', E: 'human', S: 'bot', W: 'bot' }));
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const room = manager.roomForSocket(host)!;
    const second = addSocket(sockets, 'host-2', 'Host', 'host-key');
    expect(manager.joinRoom(second, created.code, false)).toMatchObject({ ok: true });
    expect(room.seats.N.socketIds.size).toBe(2);

    manager.disconnect(host);

    expect(room.seats.N.playerKey).toBe('host-key');
    expect(room.seats.N.connected).toBe(true);
    expect(room.seats.N.isHost).toBe(true);
    expect(manager.viewFor(room, second).yourSeat).toBe('N');
    expect(manager.configureSeat(second, 'E', 'bot')).toMatchObject({ ok: true });
  });

  it('moves every tab when a player changes seats', () => {
    const { manager, sockets } = harness();
    const host = addSocket(sockets, 'host', 'Host');
    const created = manager.createRoom(host, payload({ N: 'human', E: 'human', S: 'bot', W: 'bot' }));
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const room = manager.roomForSocket(host)!;
    const second = addSocket(sockets, 'host-2', 'Host', 'host-key');
    expect(manager.joinRoom(second, created.code, false)).toMatchObject({ ok: true });
    expect(room.members.get(second.id)?.seat).toBe('N');

    expect(manager.seatRoom(second, 'E')).toMatchObject({ ok: true });

    expect(room.seats.N.playerKey).toBeNull();
    expect(room.seats.E.playerKey).toBe('host-key');
    expect(room.seats.E.socketIds).toEqual(new Set(['host', 'host-2']));
    expect(room.seats.E.isHost).toBe(true);
    expect(room.members.get(host.id)?.seat).toBe('E');
    expect(manager.viewFor(room, host).yourSeat).toBe('E');
  });

  it('rejects two seats held by one player at start', () => {
    const { manager, sockets } = harness();
    const host = addSocket(sockets, 'host', 'Host');
    const created = manager.createRoom(host, payload({ N: 'human', E: 'human', S: 'bot', W: 'bot' }));
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const room = manager.roomForSocket(host)!;
    room.seats.E.playerKey = 'host-key';
    room.seats.E.connected = true;
    expect(manager.startRoom(room, host)).toMatchObject({
      ok: false,
      error: 'Two seats are held by the same player.'
    });
  });

  it('notifies and clears spectators when a lobby is destroyed', () => {
    const { manager, sockets } = harness();
    const host = addSocket(sockets, 'host', 'Host');
    const east = addSocket(sockets, 'east', 'East');
    const created = manager.createRoom(host, payload({ N: 'human', E: 'human', S: 'bot', W: 'bot' }));
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    manager.joinRoom(east, created.code, false);
    const watcher = addSocket(sockets, 'watcher', 'Watcher', 'watcher-key');
    expect(manager.joinRoom(watcher, created.code, true)).toMatchObject({ ok: true });
    const room = manager.roomForSocket(host)!;

    manager.leaveRoom(host);
    manager.leaveRoom(east);

    expect(watcher.emit).toHaveBeenCalledWith('room:left');
    expect(watcher.data.roomCode).toBeUndefined();
    expect(room.members.size).toBe(0);
    expect(manager.roomForSocket(watcher)).toBeNull();
  });

  it('lets a spectator socket take a seat that opens without rejoining', () => {
    const { manager, sockets } = harness();
    const host = addSocket(sockets, 'host', 'Host');
    const created = manager.createRoom(host, payload({ N: 'human', E: 'empty', S: 'bot', W: 'bot' }));
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const room = manager.roomForSocket(host)!;
    const watcher = addSocket(sockets, 'watcher', 'Watcher', 'watcher-key');
    expect(manager.joinRoom(watcher, created.code, false)).toMatchObject({ ok: true });
    expect(room.spectators.has(watcher.id)).toBe(true);
    expect(manager.configureSeat(host, 'E', 'human')).toMatchObject({ ok: true });

    expect(manager.joinRoom(watcher, created.code, false)).toMatchObject({ ok: true });

    expect(room.seats.E.playerKey).toBe('watcher-key');
    expect(room.spectators.has(watcher.id)).toBe(false);
    expect(manager.viewFor(room, watcher).yourSeat).toBe('E');
  });

  it('anchors the claim clock at proposal instead of every acceptance', () => {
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
    const room = manager.roomForSocket(host)!;
    expect(manager.startRoom(room, host)).toMatchObject({ ok: true });
    room.match = playableMatch();

    expect(manager.claim(east, 7)).toMatchObject({ ok: true });
    const deadline = room.claimDeadline;
    expect(deadline).not.toBeNull();

    vi.advanceTimersByTime(1_500);
    expect(manager.respondToClaim(host, true)).toMatchObject({ ok: true });
    expect(room.claimDeadline).toBe(deadline);

    vi.advanceTimersByTime(43_500);
    expect(room.match.boards[0]!.play?.status).toBe('playing');
    expect(room.claimDeadline).toBeNull();
  });

  it('reschedules the turn clock when the controller disconnects and reconnects', () => {
    const { manager, room, north } = takebackTable();
    expect(room.playDeadline).not.toBeNull();
    manager.disconnect(north);
    expect((room.playDeadline ?? 0) - Date.now()).toBe(12_000);
    expect(room.seats.N.connected).toBe(false);

    const returning = addSocket(new Map(), 'north-2', 'North', 'north-key');
    expect(manager.joinRoom(returning, room.code, false)).toMatchObject({ ok: true });
    expect((room.playDeadline ?? 0) - Date.now()).toBe(45_000);
  });

  it('includes the unfinished trick in claim and concession summaries', () => {
    const { manager, room, north } = takebackTable();
    expect(manager.concede(north)).toMatchObject({ ok: true });
    const summary = manager.viewFor(room, north).game?.boards[0]?.play;
    expect(summary?.tricks).toHaveLength(0);
    expect(summary?.currentTrick).toHaveLength(1);
  });
});
