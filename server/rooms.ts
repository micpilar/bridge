import type { Server, Socket } from 'socket.io';
import type {
  AuctionCall,
  BotLevel,
  Call,
  Card,
  MatchState,
  PlayState,
  ScoringMode,
  Seat,
  Side
} from '../src/engine/types';
import { SEATS } from '../src/engine/types';
import { currentBidder, isCallLegal } from '../src/engine/auction';
import {
  advanceMatch,
  applyAuctionCall,
  applyCardPlay,
  applyConcede,
  createMatch,
  currentBoard,
  makeMatchId,
  proposeClaim,
  resolveClaim
} from '../src/engine/match';
import { legalCards } from '../src/engine/play';
import { sideOf } from '../src/engine/cards';
import { alertFor, chooseBid, suggestBids } from '../src/wj/system';
import { chooseCard } from '../src/bots/play';
import { hintCards } from '../src/bots/hints';
import { ACHIEVEMENTS, achievementCodesForMatch } from '../src/shared/achievements';
import { controllerForSeat } from '../src/shared/controller';
import { sortPublicPlayers } from '../src/shared/players';
import type {
  BoardView,
  ChatMessage,
  ClientToServerEvents,
  GameView,
  HintView,
  PlayerEntry,
  Profile,
  RoomSummary,
  RoomView,
  RoomVisibility,
  SeatConfig,
  SeatKind,
  ServerToClientEvents,
  SocketData
} from '../src/shared/protocol';
import type { DefaultEventsMap } from 'socket.io';
import {
  applyRatedGame,
  awardAchievements,
  ensureProfile,
  gameHistory,
  getProfile,
  publicProfiles,
  recordGameHistory,
  supabaseConfigured
} from './supabase';
import { computeTeamElo, refreshEloBeforeValues, type EloUpdate } from './elo';
import { trustedAddress } from './address';

type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents, DefaultEventsMap, SocketData>;
type TypedServer = Server<ClientToServerEvents, ServerToClientEvents, DefaultEventsMap, SocketData>;

const BOT_NAMES = ['Borealis', 'Polaris', 'Lumen', 'Nova', 'Vega', 'Mira', 'Orion', 'Lyra'];
/** A player who left or dropped can resume this room without spending a join attempt. */
const REJOIN_WINDOW_MS = 2 * 60 * 1000;

interface RoomSeat extends SeatConfig {
  playerKey: string | null;
  guestKey: string | null;
  accountId: string | null;
  socketIds: Set<string>;
}

interface Member {
  socketId: string;
  playerKey: string;
  guestKey?: string;
  name: string;
  accountId?: string;
  seat?: Seat;
  spectator: boolean;
}

interface UndoSnapshot {
  match: MatchState;
  /** Human seat allowed to take this snapshot back. */
  owner: Seat;
  boardIndex: number;
}

/**
 * In multiplayer a takeback is proposed first. Every other occupied seat may
 * accept or object; silence accepts when the clock runs out. Bots always accept.
 */
interface UndoRequest {
  by: Seat;
  snapshot: UndoSnapshot;
  accepted: Set<Seat>;
  deadline: number | null;
}

/**
 * Elo values are computed once per match and reused by finalization retries.
 * Recomputing from the current profiles after a partial write would apply the
 * delta twice.
 */
interface RatingPlan {
  updates: EloUpdate[];
  deltas: Record<string, number>;
  playerIds: string[];
  /** Players whose conditional write already succeeded for this match. */
  applied: Set<string>;
}

interface Room {
  code: string;
  name: string;
  visibility: RoomVisibility;
  scoringMode: ScoringMode;
  botLevel: BotLevel;
  hostName: string;
  status: 'lobby' | 'playing' | 'finished';
  createdAt: number;
  updatedAt: number;
  seats: Record<Seat, RoomSeat>;
  spectators: Map<string, Member>;
  members: Map<string, Member>;
  /** Recently departed player keys, used only to exempt reconnects from the join quota. */
  recentPlayers: Map<string, number>;
  match: MatchState | null;
  /** One human against three bots. No turn clock and undo always works. */
  versusBots: boolean;
  undo: UndoSnapshot | null;
  undoRequest: UndoRequest | null;
  undoDeadline: number | null;
  /** Seats that objected to a takeback and must wait for their next card. */
  undoRejected: Set<Seat>;
  chat: ChatMessage[];
  timer: ReturnType<typeof setTimeout> | null;
  auctionDeadline: number | null;
  playDeadline: number | null;
  claimDeadline: number | null;
  /** Human seats ready to deal the next board. */
  readySeats: Set<Seat>;
  /** Seats that accepted the claim currently on the table. */
  claimAccepted: Set<Seat>;
  finalized: boolean;
  finalizing: boolean;
  finalizeAttempts: number;
  ratingPlan: RatingPlan | null;
}

interface RoomCreatePayload {
  name: string;
  visibility: RoomVisibility;
  scoringMode: ScoringMode;
  botLevel: BotLevel;
  seats: Record<Seat, SeatKind>;
  solo?: boolean;
}

function emptySeat(): RoomSeat {
  return {
    kind: 'empty',
    name: '',
    level: undefined,
    playerKey: null,
    guestKey: null,
    accountId: null,
    connected: false,
    isHost: false,
    socketIds: new Set()
  };
}

function seatFor(kind: SeatKind, level: BotLevel, name?: string): RoomSeat {
  const seat = emptySeat();
  seat.kind = kind;
  if (kind === 'bot') {
    seat.name = name ?? BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)]!;
    seat.level = level;
  }
  return seat;
}

function unusedBotName(used: Iterable<string>): string {
  const taken = new Set(used);
  const available = BOT_NAMES.filter((name) => !taken.has(name));
  const pool = available.length > 0 ? available : BOT_NAMES;
  return pool[Math.floor(Math.random() * pool.length)]!;
}

function randomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}

function now(): number {
  return Date.now();
}

function socketAddress(socket: TypedSocket): string {
  return trustedAddress(socket.handshake?.headers, socket.handshake?.address);
}

function matchId(): string {
  return makeMatchId();
}

export class RoomManager {
  private rooms = new Map<string, Room>();
  private io: TypedServer;
  private presence = new Map<string, Set<string>>();
  private presenceRevision = 0;
  private profileCache: { at: number; profiles: Profile[] } | null = null;
  private profileCachePromise: Promise<Profile[]> | null = null;
  private profileCacheRevision = 0;
  private presenceBroadcastTimer: ReturnType<typeof setTimeout> | null = null;
  private socketActions = new Map<string, { count: number; resetAt: number }>();

  constructor(io: TypedServer) {
    this.io = io;
    setInterval(() => this.sweep(), 60_000);
  }

  /**
   * Token buckets keyed by stable account identity and IP, not socket id or a
   * client-supplied guest key. A reconnect or a new guest key therefore cannot
   * reset the limit. Signed-in players get an account bucket plus four times
   * the IP headroom for shared networks; guests are limited by IP alone.
   */
  private rateLimited(socket: TypedSocket, action: string, limit: number, windowMs: number): boolean {
    const current = now();
    if (this.socketActions.size > 5_000) {
      for (const [key, entry] of this.socketActions) {
        if (entry.resetAt <= current) this.socketActions.delete(key);
      }
    }
    const accountId = socket.data.accountId;
    const address = socketAddress(socket);
    const buckets = [
      ...(accountId ? [{ key: `account:${accountId}:${action}`, limit }] : []),
      { key: `ip:${address}:${action}`, limit: accountId ? limit * 4 : limit }
    ];
    for (const bucket of buckets) {
      const entry = this.socketActions.get(bucket.key);
      if (entry && entry.resetAt > current && entry.count >= bucket.limit) return true;
    }
    for (const bucket of buckets) {
      const entry = this.socketActions.get(bucket.key);
      if (!entry || entry.resetAt <= current) {
        this.socketActions.set(bucket.key, { count: 1, resetAt: current + windowMs });
      } else {
        entry.count += 1;
      }
    }
    return false;
  }

  private roomOf(socket: TypedSocket): Room | null {
    const code = socket.data.roomCode;
    if (!code) return null;
    return this.rooms.get(code) ?? null;
  }

  roomForSocket(socket: TypedSocket): Room | null {
    return this.roomOf(socket);
  }

  private memberOf(room: Room, socket: TypedSocket): Member | null {
    return room.members.get(socket.id) ?? null;
  }

  private seatOccupant(room: Room, seat: Seat): TypedSocket | null {
    const seatConfig = room.seats[seat];
    if (!seatConfig.playerKey) return null;
    for (const socketId of seatConfig.socketIds) {
      const socket = this.io.sockets.sockets.get(socketId) as TypedSocket | undefined;
      if (socket) return socket;
    }
    return null;
  }

  private membersOf(room: Room): TypedSocket[] {
    return [...room.members.keys()]
      .map((id) => this.io.sockets.sockets.get(id) as TypedSocket | undefined)
      .filter((socket): socket is TypedSocket => Boolean(socket));
  }

  /**
   * A seat belongs to the same player across an account sign-in/sign-out. An
   * account may claim a guest seat, and the browser's guest key may reclaim the
   * seat it signed in from; a different account cannot claim an account-owned
   * seat.
   */
  private seatMatchesSocket(seat: RoomSeat, socket: TypedSocket): boolean {
    if (seat.kind !== 'human' || !seat.playerKey) return false;
    if (seat.playerKey === socket.data.playerKey) return true;
    const guestKey = socket.data.guestKey;
    if (!guestKey || seat.guestKey !== guestKey) return false;
    if (!socket.data.accountId) return true;
    return seat.accountId === null || seat.accountId === socket.data.accountId;
  }

  private assignSeatIdentity(seat: RoomSeat, socket: TypedSocket): void {
    seat.playerKey = socket.data.playerKey;
    seat.accountId = socket.data.accountId ?? null;
    if (socket.data.guestKey) seat.guestKey = socket.data.guestKey;
  }

  /** Send a transient toast to every open tab of one seat. */
  private notifySeat(room: Room, seat: Seat, text: string, textPl: string): void {
    for (const id of room.seats[seat].socketIds) {
      const socket = this.io.sockets.sockets.get(id) as TypedSocket | undefined;
      socket?.emit('server:notice', { text, textPl });
    }
  }

  private summarize(room: Room): RoomSummary {
    const humanSeats = SEATS.filter((seat) => room.seats[seat].kind === 'human').length;
    const occupied = SEATS.filter((seat) => room.seats[seat].kind === 'human' && room.seats[seat].playerKey).length;
    return {
      code: room.code,
      name: room.name,
      visibility: room.visibility,
      status: room.status,
      hostName: room.hostName,
      players: occupied,
      humans: humanSeats,
      openSeats: Math.max(0, humanSeats - occupied),
      spectators: room.spectators.size,
      scoringMode: room.scoringMode,
      createdAt: room.createdAt
    };
  }

  listPublicRooms(): RoomSummary[] {
    return [...this.rooms.values()]
      .filter((room) => room.visibility === 'public' && room.status !== 'finished')
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((room) => this.summarize(room));
  }

  /**
   * The seat whose player actually chooses the card. Normally the declarer
   * plays dummy. When a human is dummy opposite a bot declarer, the human
   * takes over the declaring side so a solo game never leaves them waiting
   * for a bot to play both hands.
   */
  private controllerFor(room: Room, play: PlayState, seat: Seat): Seat {
    return controllerForSeat(room.seats, play, seat);
  }

  private viewerPlaysDeclarerHand(room: Room, play: PlayState, viewerSeat: Seat | null): boolean {
    return Boolean(
      viewerSeat &&
        viewerSeat === play.dummy &&
        room.seats[play.declarer].kind === 'bot' &&
        room.seats[play.dummy].kind === 'human'
    );
  }

  private canUndo(room: Room, viewerSeat: Seat | null, board: MatchState['boards'][number]): boolean {
    const snapshot = room.undo;
    if (!snapshot || !viewerSeat) return false;
    if (room.undoRequest) return false;
    if (room.undoRejected.has(viewerSeat)) return false;
    if (snapshot.owner !== viewerSeat) return false;
    if (snapshot.boardIndex !== board.index) return false;
    return board.status === 'play' && board.play?.status === 'playing';
  }

  private buildBoardView(match: MatchState, viewerSeat: Seat | null, room: Room): BoardView | null {
    const board = currentBoard(match);
    if (!board) return null;
    const contract = board.play?.contract ?? null;
    const myHand =
      viewerSeat && (board.status === 'auction' || board.status === 'play')
        ? [...(board.play?.hands[viewerSeat] ?? board.deal.hands[viewerSeat] ?? [])]
        : [];
    const dummySeat = board.play?.dummy ?? null;
    const leadPlayed = Boolean(
      board.play && (board.play.tricks.length > 0 || board.play.currentTrick.length > 0)
    );
    const playingDeclarerHand = board.play
      ? this.viewerPlaysDeclarerHand(room, board.play, viewerSeat)
      : false;
    const dummyVisible =
      Boolean(dummySeat) &&
      Boolean(
        board.play &&
          (leadPlayed ||
            viewerSeat === board.play.declarer ||
            viewerSeat === board.play.dummy ||
            playingDeclarerHand)
      );
    const dummyHand = dummyVisible && dummySeat ? [...(board.play?.hands[dummySeat] ?? [])] : [];
    const declarerHand = playingDeclarerHand && board.play
      ? [...(board.play.hands[board.play.declarer] ?? [])]
      : [];
    const controller = board.play && viewerSeat
      ? this.controllerFor(room, board.play, board.play.currentPlayer)
      : null;
    const undoRequest = room.undoRequest;
    const controllable = Boolean(viewerSeat && controller === viewerSeat) && !undoRequest;
    const legal = board.play && controllable && board.play.status === 'playing'
      ? legalCards(board.play, board.play.currentPlayer)
      : [];
    return {
      index: board.index,
      boardNumber: board.deal.boardNumber,
      dealer: board.deal.dealer,
      vulnerability: board.deal.vulnerability,
      status: board.status,
      auction: board.auction.calls,
      contract,
      play: board.play
        ? {
            contract: board.play.contract,
            declarer: board.play.declarer,
            dummy: board.play.dummy,
            openingLeader: board.play.openingLeader,
            currentPlayer: board.play.currentPlayer,
            currentTrick: board.play.currentTrick,
            tricks: board.play.tricks,
            tricksWon: board.play.tricksWon,
            status: board.play.status,
            claim: board.play.claim,
            claimAcceptedBy: board.play.claim ? [...room.claimAccepted] : [],
            handCounts: {
              N: board.play.hands.N.length,
              E: board.play.hands.E.length,
              S: board.play.hands.S.length,
              W: board.play.hands.W.length
            },
            myHand: viewerSeat ? [...(board.play.hands[viewerSeat] ?? [])] : [],
            dummyHand,
            declarerHand,
            playingDeclarerHand,
            canControlDummy: Boolean(
              viewerSeat && this.controllerFor(room, board.play, board.play.dummy) === viewerSeat
            ),
            controllable,
            canUndo: this.canUndo(room, viewerSeat, board),
            undoRequest: undoRequest
              ? { by: undoRequest.by, acceptedBy: [...undoRequest.accepted] }
              : undefined,
            canRespondToUndo: Boolean(
              viewerSeat &&
                undoRequest &&
                viewerSeat !== undoRequest.by &&
                room.seats[viewerSeat].kind !== 'empty' &&
                !undoRequest.accepted.has(viewerSeat)
            ),
            legal
          }
        : null,
      result: board.result,
      myHand,
      dummyHand,
      allHands:
        board.status === 'scored'
          ? {
              N: [...board.deal.hands.N],
              E: [...board.deal.hands.E],
              S: [...board.deal.hands.S],
              W: [...board.deal.hands.W]
            }
          : undefined
    };
  }

  private buildGameView(match: MatchState, viewerSeat: Seat | null, room: Room): GameView {
    return {
      matchId: match.id,
      mode: match.mode,
      status: match.status,
      currentBoardIndex: match.currentBoardIndex,
      board: this.buildBoardView(match, viewerSeat, room),
      scores: match.scores,
      legs: match.legs,
      games: match.games,
      winner: match.winner,
      boardsPlayed: match.boards.filter((board) => board.status === 'scored').length,
      boards: match.boards.map((board) => ({
        index: board.index,
        boardNumber: board.deal.boardNumber,
        dealer: board.deal.dealer,
        vulnerability: board.deal.vulnerability,
        status: board.status,
        auction: board.auction.calls,
        contract: board.play?.contract ?? null,
        play: board.play
          ? {
              declarer: board.play.declarer,
              dummy: board.play.dummy,
              openingLeader: board.play.openingLeader,
              tricks: board.play.tricks,
              currentTrick: board.play.currentTrick,
              tricksWon: board.play.tricksWon,
              status: board.play.status,
              claim: board.play.claim
            }
          : null,
        result: board.result,
        allHands:
          board.status === 'scored'
            ? {
                N: [...board.deal.hands.N],
                E: [...board.deal.hands.E],
                S: [...board.deal.hands.S],
                W: [...board.deal.hands.W]
              }
            : undefined
      }))
    };
  }

  private sanitizedSeats(room: Room): Record<Seat, SeatConfig> {
    const result = {} as Record<Seat, SeatConfig>;
    for (const seat of SEATS) {
      const config = room.seats[seat];
      result[seat] = {
        kind: config.kind,
        name: config.name,
        level: config.level,
        connected: config.connected,
        isHost: config.isHost
      };
    }
    return result;
  }

  viewFor(room: Room, socket: TypedSocket): RoomView {
    const member = room.members.get(socket.id);
    const seat = member?.seat ?? null;
    return {
      code: room.code,
      name: room.name,
      visibility: room.visibility,
      scoringMode: room.scoringMode,
      botLevel: room.botLevel,
      status: room.status,
      hostName: room.hostName,
      seats: this.sanitizedSeats(room),
      spectators: room.spectators.size,
      chat: room.chat.slice(-60),
      game: room.match ? this.buildGameView(room.match, seat, room) : null,
      yourSeat: member?.spectator ? 'spectator' : seat,
      selfKey: socket.data.playerKey,
      auctionDeadline: room.auctionDeadline,
      playDeadline: room.playDeadline,
      claimDeadline: room.claimDeadline,
      undoDeadline: room.undoDeadline,
      readySeats: [...room.readySeats],
      createdAt: room.createdAt
    };
  }

  broadcast(room: Room): void {
    for (const socket of this.membersOf(room)) {
      socket.emit('room:view', this.viewFor(room, socket));
    }
    if (room.visibility === 'public' && room.status !== 'finished') {
      this.io.emit('room:list', this.listPublicRooms());
    }
  }

  private systemChat(room: Room, text: string, textPl?: string): void {
    const message: ChatMessage = {
      id: Math.random().toString(36).slice(2),
      seat: 'system',
      name: 'Table',
      text,
      textPl,
      at: now()
    };
    room.chat.push(message);
    if (room.chat.length > 200) room.chat.shift();
    for (const socket of this.membersOf(room)) socket.emit('chat:message', message);
  }

  createRoom(socket: TypedSocket, payload: RoomCreatePayload): { ok: true; code: string } | { ok: false; error: string } {
    if (this.rateLimited(socket, 'create', 5, 60_000)) {
      return { ok: false, error: 'Too many tables created. Try again in a minute.' };
    }
    if (socket.data.roomCode) this.leaveRoom(socket);
    const seats = payload.seats;
    if (!SEATS.some((seat) => seats[seat] === 'human')) {
      return { ok: false, error: 'At least one human seat is required.' };
    }
    const botLevel = payload.botLevel;
    let code = randomCode();
    while (this.rooms.has(code)) code = randomCode();
    const room: Room = {
      code,
      name: payload.name.trim().slice(0, 40) || 'Bridge table',
      visibility: payload.visibility === 'private' ? 'private' : 'public',
      scoringMode: payload.scoringMode,
      botLevel,
      hostName: socket.data.displayName,
      status: 'lobby',
      createdAt: now(),
      updatedAt: now(),
      seats: {
        N: emptySeat(),
        E: emptySeat(),
        S: emptySeat(),
        W: emptySeat()
      },
      spectators: new Map(),
      members: new Map(),
      recentPlayers: new Map(),
      match: null,
      versusBots: false,
      undo: null,
      undoRequest: null,
      undoDeadline: null,
      undoRejected: new Set(),
      chat: [],
      timer: null,
      auctionDeadline: null,
      playDeadline: null,
      claimDeadline: null,
      readySeats: new Set(),
      claimAccepted: new Set(),
      finalized: false,
      finalizing: false,
      finalizeAttempts: 0,
      ratingPlan: null
    };
    let hostSeat: Seat | null = null;
    const usedBotNames: string[] = [];
    for (const seat of SEATS) {
      const kind = seats[seat] ?? 'bot';
      const botName = kind === 'bot' ? unusedBotName(usedBotNames) : undefined;
      room.seats[seat] = seatFor(kind, botLevel, botName);
      if (botName) usedBotNames.push(botName);
      if (kind === 'human' && !hostSeat) hostSeat = seat;
    }
    if (!hostSeat) {
      hostSeat = 'N';
      room.seats.N = seatFor('human', botLevel);
    }
    room.seats[hostSeat].playerKey = socket.data.playerKey;
    room.seats[hostSeat].accountId = socket.data.accountId ?? null;
    room.seats[hostSeat].guestKey = socket.data.guestKey ?? null;
    room.seats[hostSeat].name = socket.data.displayName;
    room.seats[hostSeat].isHost = true;
    room.seats[hostSeat].connected = true;
    room.seats[hostSeat].socketIds.add(socket.id);

    this.rooms.set(code, room);
    this.attachMember(room, socket, hostSeat, false);
    this.systemChat(room, `${socket.data.displayName} opened the table.`, `${socket.data.displayName} otwiera stół.`);
    this.broadcast(room);
    this.sendLobbyList();
    this.schedulePresenceBroadcast();

    if (payload.solo) {
      const started = this.startRoom(room, socket);
      if (!started.ok) {
        this.destroyRoom(room);
        this.sendLobbyList();
        this.schedulePresenceBroadcast();
        return { ok: false, error: started.error ?? 'Could not start the match.' };
      }
    }
    return { ok: true, code };
  }

  joinRoom(
    socket: TypedSocket,
    codeInput: string,
    spectator: boolean
  ): { ok: true; code: string } | { ok: false; error: string } {
    const code = codeInput.trim().toUpperCase();
    const room = this.rooms.get(code);
    const recent = room?.recentPlayers.get(socket.data.playerKey);
    const rejoining = Boolean(
      room &&
        (room.members.has(socket.id) ||
          [...room.members.values()].some(
            (member) =>
              member.playerKey === socket.data.playerKey ||
              (socket.data.guestKey != null && member.guestKey === socket.data.guestKey)
          ) ||
          SEATS.some((seat) => this.seatMatchesSocket(room.seats[seat], socket)) ||
          (recent !== undefined && now() - recent < REJOIN_WINDOW_MS))
    );
    if (!rejoining && this.rateLimited(socket, 'join', 20, 60_000)) {
      return { ok: false, error: 'Too many join attempts. Try again in a minute.' };
    }
    if (!room) return { ok: false, error: 'Room not found.' };
    if (socket.data.roomCode && socket.data.roomCode !== code) this.leaveRoom(socket);
    const currentMember = room.members.get(socket.id);
    if (currentMember && (!currentMember.spectator || spectator)) return { ok: true, code };

    const existingSeat = SEATS.find((seat) => this.seatMatchesSocket(room.seats[seat], socket));
    let seat: Seat | null = existingSeat ?? null;
    let isSpectator = spectator;

    if (!seat && !isSpectator) {
      const open = SEATS.find((s) => room.seats[s].kind === 'human' && !room.seats[s].playerKey);
      if (open) {
        seat = open;
        this.assignSeatIdentity(room.seats[open], socket);
        room.seats[open].name = socket.data.displayName;
        room.seats[open].connected = true;
        room.seats[open].socketIds.add(socket.id);
      } else {
        isSpectator = true;
      }
    } else if (seat) {
      this.assignSeatIdentity(room.seats[seat], socket);
      room.seats[seat].connected = true;
      room.seats[seat].socketIds.add(socket.id);
      room.seats[seat].name = socket.data.displayName;
    }

    if (!seat) {
      const member: Member = {
        socketId: socket.id,
        playerKey: socket.data.playerKey,
        name: socket.data.displayName,
        accountId: socket.data.accountId,
        spectator: true
      };
      room.spectators.set(socket.id, member);
      this.attachMember(room, socket, undefined, true);
    } else {
      this.attachMember(room, socket, seat, false);
    }

    room.updatedAt = now();
    if (!rejoining) {
      this.systemChat(
        room,
        `${socket.data.displayName} joined${seat ? ` seat ${seat}` : ' as a spectator'}.`,
        seat ? `${socket.data.displayName} dołącza na miejsce ${seat}.` : `${socket.data.displayName} dołącza jako widz.`
      );
    }
    this.sync(room);
    this.sendLobbyList();
    this.schedulePresenceBroadcast();
    return { ok: true, code };
  }

  private attachMember(room: Room, socket: TypedSocket, seat: Seat | undefined, spectator: boolean): void {
    socket.data.roomCode = room.code;
    socket.data.seat = seat;
    socket.data.spectator = spectator;
    const member: Member = {
      socketId: socket.id,
      playerKey: socket.data.playerKey,
      guestKey: socket.data.guestKey,
      name: socket.data.displayName,
      accountId: socket.data.accountId,
      seat,
      spectator
    };
    room.members.set(socket.id, member);
    if (spectator) room.spectators.set(socket.id, member);
    else room.spectators.delete(socket.id);
    socket.join(`room:${room.code}`);
    socket.emit('room:view', this.viewFor(room, socket));
  }

  leaveRoom(socket: TypedSocket): void {
    const room = this.roomOf(socket);
    if (!room) return;
    const member = room.members.get(socket.id);
    if (member?.playerKey) room.recentPlayers.set(member.playerKey, now());
    room.members.delete(socket.id);
    socket.leave(`room:${room.code}`);
    socket.data.roomCode = undefined;
    socket.data.seat = undefined;
    socket.data.spectator = undefined;

    if (member?.seat) {
      const seat = room.seats[member.seat];
      seat.socketIds.delete(socket.id);
      if (seat.socketIds.size === 0) {
        seat.connected = false;
        if (room.status === 'lobby') {
          seat.playerKey = null;
          seat.accountId = null;
          seat.guestKey = null;
          seat.name = '';
          seat.isHost = false;
        }
      }
    }
    if (member?.spectator) room.spectators.delete(socket.id);

    if (room.status === 'lobby') {
      this.reassignHost(room);
      const humans = SEATS.filter((s) => room.seats[s].kind === 'human' && room.seats[s].playerKey);
      if (humans.length === 0) {
        this.destroyRoom(room);
        this.sendLobbyList();
        this.schedulePresenceBroadcast();
        return;
      }
    } else {
      this.reassignHost(room);
      this.checkReady(room);
      this.withdrawClaimIfResponderLeft(room, member?.seat);
      this.handleUndoDeparture(room, member?.seat);
    }
    this.systemChat(room, `${member?.name ?? 'A player'} left the table.`, `${member?.name ?? 'Gracz'} opuszcza stół.`);
    this.sync(room);
    this.sendLobbyList();
    this.schedulePresenceBroadcast();
    socket.emit('room:left');
  }

  private reassignHost(room: Room): void {
    const current = SEATS.find((seat) => room.seats[seat].isHost);
    if (current) {
      const currentSeat = room.seats[current];
      if (currentSeat.connected) return;
      // In the lobby a disconnected player's seat is reserved for a reconnect,
      // so the host title waits for them. Mid-match the table needs a host who
      // is actually present, otherwise rematch/next controls are dead.
      if (room.status === 'lobby' && currentSeat.playerKey) return;
    }
    const next =
      SEATS.find((seat) => room.seats[seat].kind === 'human' && room.seats[seat].playerKey && room.seats[seat].connected) ??
      (room.status === 'lobby'
        ? SEATS.find((seat) => room.seats[seat].kind === 'human' && room.seats[seat].playerKey)
        : undefined);
    if (!next) return;
    for (const seat of SEATS) room.seats[seat].isHost = false;
    room.seats[next].isHost = true;
    room.hostName = room.seats[next].name ?? room.hostName;
  }

  private destroyRoom(room: Room): void {
    this.clearTimer(room);
    this.rooms.delete(room.code);
    for (const socket of this.membersOf(room)) {
      socket.data.roomCode = undefined;
      socket.data.seat = undefined;
      socket.data.spectator = undefined;
      socket.leave(`room:${room.code}`);
      socket.emit('room:left');
    }
    room.members.clear();
    room.spectators.clear();
  }

  disconnect(socket: TypedSocket): void {
    const room = this.roomOf(socket);
    if (room) {
      const member = room.members.get(socket.id);
      if (member?.playerKey) room.recentPlayers.set(member.playerKey, now());
      room.members.delete(socket.id);
      if (member?.seat) {
        const seat = room.seats[member.seat];
        seat.socketIds.delete(socket.id);
        if (seat.socketIds.size === 0) {
          seat.connected = false;
          if (room.status === 'lobby') {
            seat.playerKey = null;
            seat.accountId = null;
            seat.guestKey = null;
            seat.name = '';
            seat.isHost = false;
          }
        }
      }
      if (member?.spectator) room.spectators.delete(socket.id);
      if (room.status === 'lobby') {
        this.reassignHost(room);
        if (SEATS.every((s) => !room.seats[s].playerKey || room.seats[s].kind !== 'human')) {
          this.destroyRoom(room);
          this.sendLobbyList();
          socket.data.roomCode = undefined;
          this.unregisterPresence(socket);
          return;
        }
      } else {
        this.reassignHost(room);
        this.checkReady(room);
        this.withdrawClaimIfResponderLeft(room, member?.seat);
        this.handleUndoDeparture(room, member?.seat);
      }
      this.sync(room);
    }
    socket.data.roomCode = undefined;
    this.unregisterPresence(socket);
  }

  private seatOfMember(room: Room, socket: TypedSocket): Seat | null {
    const member = room.members.get(socket.id);
    if (!member || member.spectator || !member.seat) return null;
    const seat = room.seats[member.seat];
    if (seat.playerKey !== socket.data.playerKey) return null;
    return member.seat;
  }

  seatRoom(socket: TypedSocket, seat: Seat): { ok: boolean; error?: string } {
    const room = this.roomOf(socket);
    if (!room) return { ok: false, error: 'Not in a room.' };
    if (room.status !== 'lobby') return { ok: false, error: 'The match has already started.' };
    const target = room.seats[seat];
    if (target.kind !== 'human') return { ok: false, error: 'That seat is not open for a human.' };
    if (target.playerKey) return { ok: false, error: 'That seat is taken.' };
    const member = room.members.get(socket.id);
    if (!member) return { ok: false, error: 'Not in this room.' };
    const source =
      member.seat ??
      SEATS.find((other) => other !== seat && room.seats[other].playerKey === socket.data.playerKey) ??
      null;
    const sourceSeat = source ? room.seats[source] : null;
    const socketIds = [...new Set([...(sourceSeat?.socketIds ?? []), socket.id])];
    const wasHost = sourceSeat?.isHost ?? false;
    const name = sourceSeat?.name ?? member.name;
    if (sourceSeat && source !== seat) {
      room.seats[source!] = seatFor('human', room.botLevel);
    }
    target.playerKey = socket.data.playerKey;
    target.accountId = socket.data.accountId ?? null;
    target.guestKey = socket.data.guestKey ?? null;
    target.name = name;
    target.connected = true;
    target.socketIds = new Set(socketIds);
    if (wasHost) {
      target.isHost = true;
      room.hostName = name;
    }
    for (const id of socketIds) {
      const tab = this.io.sockets.sockets.get(id) as TypedSocket | undefined;
      if (!tab) continue;
      tab.data.seat = seat;
      tab.data.spectator = false;
      const tabMember = room.members.get(id);
      if (tabMember) {
        tabMember.seat = seat;
        tabMember.spectator = false;
      }
      room.spectators.delete(id);
    }
    member.seat = seat;
    member.spectator = false;
    socket.data.seat = seat;
    socket.data.spectator = false;
    this.sync(room);
    return { ok: true };
  }

  configureSeat(
    socket: TypedSocket,
    seat: Seat,
    kind: SeatKind,
    level?: BotLevel
  ): { ok: boolean; error?: string } {
    const room = this.roomOf(socket);
    if (!room) return { ok: false, error: 'Not in a room.' };
    if (room.status !== 'lobby') return { ok: false, error: 'The match has already started.' };
    const hostSeat = SEATS.find((s) => room.seats[s].isHost);
    if (!hostSeat || room.seats[hostSeat].playerKey !== socket.data.playerKey) {
      return { ok: false, error: 'Only the host can change seats.' };
    }
    const target = room.seats[seat];
    if (seat === hostSeat && kind !== 'human') return { ok: false, error: 'You cannot remove your own seat.' };
    if (target.playerKey) {
      if (kind !== 'human') {
        return { ok: false, error: 'That seat is occupied by a player.' };
      }
      // Keeping an occupied seat as human is a no-op; replacing the config
      // would orphan the member attached to it.
      return { ok: true };
    }
    if (kind === 'empty') {
      room.seats[seat] = emptySeat();
    } else if (kind === 'bot') {
      const used = SEATS.filter((other) => other !== seat).map((other) => room.seats[other].name ?? '');
      room.seats[seat] = seatFor('bot', level ?? room.botLevel, unusedBotName(used));
    } else {
      room.seats[seat] = seatFor('human', level ?? room.botLevel);
      room.seats[seat].name = '';
    }
    this.broadcast(room);
    return { ok: true };
  }

  startRoom(room: Room, socket: TypedSocket): { ok: boolean; error?: string } {
    if (room.status !== 'lobby') return { ok: false, error: 'The match has already started.' };
    const hostSeat = SEATS.find((s) => room.seats[s].isHost);
    if (!hostSeat || room.seats[hostSeat].playerKey !== socket.data.playerKey) {
      return { ok: false, error: 'Only the host can start.' };
    }
    for (const seat of SEATS) {
      const config = room.seats[seat];
      if (config.kind === 'human' && !config.playerKey) {
        return { ok: false, error: `Seat ${seat} is still open. Fill it or set a bot.` };
      }
      if (config.kind === 'empty') return { ok: false, error: `Seat ${seat} is empty.` };
    }
    const occupiedKeys = new Set<string>();
    for (const seat of SEATS) {
      const key = room.seats[seat].kind === 'human' ? room.seats[seat].playerKey : null;
      if (!key) continue;
      if (occupiedKeys.has(key)) return { ok: false, error: 'Two seats are held by the same player.' };
      occupiedKeys.add(key);
    }
    room.match = createMatch({
      mode: room.scoringMode,
      startDealer: 'N',
      matchId: matchId(),
      rng: Math.random
    });
    room.status = 'playing';
    room.versusBots = SEATS.filter((seat) => room.seats[seat].kind === 'human').length === 1;
    this.clearUndo(room);
    room.readySeats.clear();
    room.claimAccepted.clear();
    room.finalized = false;
    room.finalizing = false;
    room.finalizeAttempts = 0;
    room.ratingPlan = null;
    room.auctionDeadline = null;
    room.playDeadline = null;
    room.claimDeadline = null;
    const scoringPl = room.scoringMode === 'rubber' ? 'Rober' : room.scoringMode === 'single' ? 'Jedno rozdanie' : 'Chicago';
    this.systemChat(room, `The match has started — ${room.scoringMode} scoring.`, `Mecz rozpoczęty — punktacja: ${scoringPl}.`);
    this.sync(room);
    return { ok: true };
  }

  private announcePassedOut(room: Room, boardIndex: number, callsBefore: number): void {
    if (!room.match || callsBefore < 3) return;
    const board = currentBoard(room.match);
    if (!board || board.index !== boardIndex) return;
    if (board.status !== 'auction' || board.auction.calls.length !== 0) return;
    this.systemChat(
      room,
      'Everyone passed — the board is redealt with the same dealer.',
      'Wszyscy spasowali — rozdanie jest powtarzane z tym samym rozdającym.'
    );
  }

  call(socket: TypedSocket, call: Call): { ok: boolean; error?: string } {
    const room = this.roomOf(socket);
    if (!room || !room.match) return { ok: false, error: 'No active match.' };
    const seat = this.seatOfMember(room, socket);
    if (!seat) return { ok: false, error: 'Spectators cannot bid.' };
    const board = currentBoard(room.match);
    if (!board || board.status !== 'auction') return { ok: false, error: 'Auction is closed.' };
    if (currentBidder(board.auction) !== seat) return { ok: false, error: 'It is not your turn.' };
    if (!isCallLegal(board.auction, call)) return { ok: false, error: 'Illegal call.' };
    const boardIndex = board.index;
    const callsBefore = board.auction.calls.length;
    try {
      const hand = board.deal.hands[seat];
      const meta = alertFor(
        {
          hand,
          auction: board.auction,
          seat,
          difficulty: room.botLevel,
          rng: Math.random
        },
        call
      );
      room.match = applyAuctionCall(room.match, seat, call, meta);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not apply the call.' };
    }
    this.announcePassedOut(room, boardIndex, callsBefore);
    room.updatedAt = now();
    this.sync(room);
    return { ok: true };
  }

  playCard(
    socket: TypedSocket,
    card: Card
  ): { ok: boolean; error?: string } {
    const room = this.roomOf(socket);
    if (!room || !room.match) return { ok: false, error: 'No active match.' };
    const seat = this.seatOfMember(room, socket);
    if (!seat) return { ok: false, error: 'Spectators cannot play.' };
    if (room.undoRequest) {
      return { ok: false, error: 'Wait for the takeback request to be answered.' };
    }
    const board = currentBoard(room.match);
    if (!board?.play || board.play.status !== 'playing') return { ok: false, error: 'Play is not active.' };
    const play = board.play;
    const actingSeat = play.currentPlayer;
    const controller = this.controllerFor(room, play, actingSeat);
    if (seat !== controller) {
      return { ok: false, error: 'It is not your turn.' };
    }
    if (!play.hands[actingSeat].some((c) => c.suit === card.suit && c.rank === card.rank)) {
      return { ok: false, error: 'That card is not in the hand.' };
    }
    try {
      this.applyPlay(room, actingSeat, card, seat);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Illegal card.' };
    }
    room.updatedAt = now();
    this.sync(room);
    return { ok: true };
  }

  /** Clear every takeback field, e.g. when a board ends or a claim starts. */
  private clearUndo(room: Room): void {
    room.undo = null;
    room.undoRequest = null;
    room.undoDeadline = null;
    room.undoRejected.clear();
  }

  private undoResponders(room: Room, request: UndoRequest): Seat[] {
    return SEATS.filter((seat) => seat !== request.by && room.seats[seat].kind !== 'empty');
  }

  /**
   * The answer clock starts when the takeback is proposed, not after the bots
   * have voted. A disconnected human gets the shorter reconnect window.
   */
  private undoAnswerDelay(room: Room, request: UndoRequest): number | null {
    const humans = this.undoResponders(room, request).filter(
      (seat) => room.seats[seat].kind === 'human'
    );
    if (humans.length === 0) return null;
    return humans.every((seat) => room.seats[seat].connected) ? 45_000 : 12_000;
  }

  undoPlay(socket: TypedSocket): { ok: boolean; error?: string } {
    const room = this.roomOf(socket);
    if (!room || !room.match) return { ok: false, error: 'No active match.' };
    const seat = this.seatOfMember(room, socket);
    if (!seat) return { ok: false, error: 'Spectators cannot undo.' };
    if (room.undoRequest) return { ok: false, error: 'A takeback request is already on the table.' };
    if (room.undoRejected.has(seat)) {
      return { ok: false, error: 'You can propose another takeback on your next turn.' };
    }
    const snapshot = room.undo;
    if (!snapshot) return { ok: false, error: 'There is no card to undo.' };
    if (snapshot.owner !== seat) return { ok: false, error: 'You can undo only your own card.' };
    const board = currentBoard(room.match);
    if (
      !board ||
      board.index !== snapshot.boardIndex ||
      board.status !== 'play' ||
      board.play?.status !== 'playing'
    ) {
      return { ok: false, error: 'Undo is no longer available.' };
    }
    if (room.versusBots) {
      // Bots have no reason to object; keep solo undo instant.
      this.restoreUndo(room, snapshot);
      return { ok: true };
    }
    const request: UndoRequest = { by: seat, snapshot, accepted: new Set(), deadline: null };
    const answerDelay = this.undoAnswerDelay(room, request);
    request.deadline = answerDelay == null ? null : now() + answerDelay;
    room.undoRequest = request;
    room.undoDeadline = request.deadline;
    room.updatedAt = now();
    const name = room.seats[seat].name ?? seat;
    this.systemChat(
      room,
      `${name} asks to take back their last card.`,
      `${name} prosi o cofnięcie ostatniej karty.`
    );
    this.sync(room);
    return { ok: true };
  }

  respondToUndo(socket: TypedSocket, accept: boolean): { ok: boolean; error?: string } {
    const room = this.roomOf(socket);
    if (!room || !room.match) return { ok: false, error: 'No active match.' };
    const seat = this.seatOfMember(room, socket);
    if (!seat) return { ok: false, error: 'Spectators cannot answer a takeback.' };
    const request = room.undoRequest;
    if (!request) return { ok: false, error: 'There is no takeback request.' };
    if (!this.undoResponders(room, request).includes(seat)) {
      return { ok: false, error: 'You cannot answer this takeback request.' };
    }
    if (request.accepted.has(seat)) {
      return { ok: false, error: 'You have already accepted this takeback.' };
    }
    this.applyUndoResponse(room, seat, accept);
    return { ok: true };
  }

  private applyUndoResponse(room: Room, seat: Seat, accept: boolean): void {
    const request = room.undoRequest;
    if (!request) return;
    if (!accept) {
      this.rejectUndo(room, seat);
      return;
    }
    request.accepted.add(seat);
    if (this.undoResponders(room, request).every((responder) => request.accepted.has(responder))) {
      this.acceptUndo(room, 'The takeback was accepted.', 'Cofnięcie zostało przyjęte.');
      return;
    }
    room.updatedAt = now();
    this.sync(room);
  }

  /**
   * One objection is enough. The card stands, the proposer cannot ask again
   * until their next turn, and play resumes with the player on turn.
   */
  private rejectUndo(room: Room, objector: Seat): void {
    const request = room.undoRequest;
    if (!request) return;
    const proposer = room.seats[request.by].name ?? request.by;
    const name = room.seats[objector].name ?? objector;
    room.undo = null;
    room.undoRequest = null;
    room.undoDeadline = null;
    room.undoRejected.add(request.by);
    room.updatedAt = now();
    this.notifySeat(
      room,
      request.by,
      `${name} objected to your takeback. You can ask again on your next turn.`,
      `${name} sprzeciwił się Twojemu cofnięciu. Możesz poprosić ponownie w swojej następnej kolejce.`
    );
    this.systemChat(
      room,
      `${name} objected to the takeback — the card stands. ${proposer} can ask again on their next turn.`,
      `${name} sprzeciwił się cofnięciu — karta zostaje. ${proposer} może poprosić ponownie w swojej następnej kolejce.`
    );
    this.sync(room);
  }

  private acceptUndo(room: Room, text?: string, textPl?: string): void {
    const request = room.undoRequest;
    if (!request) return;
    if (text) this.systemChat(room, text, textPl);
    this.restoreUndo(room, request.snapshot);
  }

  /** Silence accepts: a responder who does not answer before the clock runs out agrees. */
  private autoAcceptUndo(room: Room): void {
    const request = room.undoRequest;
    if (!request) return;
    for (const seat of this.undoResponders(room, request)) request.accepted.add(seat);
    this.acceptUndo(
      room,
      'No one objected in time — the takeback was accepted.',
      'Nikt nie zaprotestował na czas — cofnięcie zostało przyjęte.'
    );
  }

  private restoreUndo(room: Room, snapshot: UndoSnapshot): void {
    room.match = snapshot.match;
    room.undo = null;
    room.undoRequest = null;
    room.undoDeadline = null;
    room.updatedAt = now();
    room.auctionDeadline = null;
    room.playDeadline = null;
    room.claimDeadline = null;
    this.sync(room);
  }

  private botRespondToUndo(room: Room, seat: Seat): void {
    const request = room.undoRequest;
    if (!request) return;
    if (!this.undoResponders(room, request).includes(seat)) return;
    if (request.accepted.has(seat)) return;
    this.applyUndoResponse(room, seat, true);
  }

  private applyPlay(room: Room, actingSeat: Seat, card: Card, undoOwner: Seat | null): void {
    if (!room.match) return;
    const board = currentBoard(room.match);
    const boardIndex = board?.index ?? -1;
    const snapshot = undoOwner ? structuredClone(room.match) : null;
    room.match = applyCardPlay(room.match, actingSeat, card);
    if (undoOwner) {
      // Playing again is the start of the proposer's next turn, so any prior
      // objection no longer blocks a fresh takeback.
      room.undoRejected.delete(undoOwner);
    }
    if (snapshot && undoOwner) {
      room.undo = { match: snapshot, owner: undoOwner, boardIndex };
      room.undoRequest = null;
      room.undoDeadline = null;
    } else if (!room.versusBots) {
      // In a game with other people the undo window closes as soon as anyone
      // else puts a card on the table.
      room.undo = null;
    }
  }

  claim(socket: TypedSocket, tricks: number): { ok: boolean; error?: string } {
    const room = this.roomOf(socket);
    if (!room || !room.match) return { ok: false, error: 'No active match.' };
    const seat = this.seatOfMember(room, socket);
    if (!seat) return { ok: false, error: 'Spectators cannot claim.' };
    if (room.undoRequest) {
      return { ok: false, error: 'Wait for the takeback request to be answered.' };
    }
    const board = currentBoard(room.match);
    if (!board?.play) return { ok: false, error: 'Play is not active.' };
    const play = board.play;
    if (play.status !== 'playing') return { ok: false, error: 'Play is not active.' };
    if (seat !== this.controllerFor(room, play, play.currentPlayer)) {
      return { ok: false, error: 'You can claim only on your turn.' };
    }
    const remaining = 13 - play.tricks.length;
    if (tricks < 0 || tricks > remaining) return { ok: false, error: 'Invalid number of tricks.' };
    room.match = proposeClaim(room.match, seat, tricks);
    room.claimAccepted.clear();
    const claimed = currentBoard(room.match)?.play;
    if (claimed) {
      const humans = this.claimResponders(room, claimed).filter(
        (responder) => room.seats[responder].kind === 'human'
      );
      room.claimDeadline =
        humans.length === 0
          ? null
          : now() + (humans.every((responder) => room.seats[responder].connected) ? 45_000 : 12_000);
    }
    this.clearUndo(room);
    room.updatedAt = now();
    this.sync(room);
    return { ok: true };
  }

  respondToClaim(socket: TypedSocket, accept: boolean): { ok: boolean; error?: string } {
    const room = this.roomOf(socket);
    if (!room || !room.match) return { ok: false, error: 'No active match.' };
    const seat = this.seatOfMember(room, socket);
    if (!seat) return { ok: false, error: 'Spectators cannot answer a claim.' };
    const board = currentBoard(room.match);
    const play = board?.play;
    if (!play || play.status !== 'claim' || !play.claim) {
      return { ok: false, error: 'There is no pending claim.' };
    }
    if (!this.claimResponders(room, play).includes(seat)) {
      return { ok: false, error: 'You cannot answer this claim.' };
    }
    if (room.claimAccepted.has(seat)) {
      return { ok: false, error: 'You have already accepted this claim.' };
    }
    this.applyClaimResponse(room, seat, accept);
    return { ok: true };
  }

  private claimResponders(room: Room, play: PlayState): Seat[] {
    const claim = play.claim;
    if (!claim) return [];
    return SEATS.filter((seat) => seat !== claim.by && room.seats[seat].kind !== 'empty');
  }

  /**
   * A pending claim cannot wait for a player who is no longer at the table.
   * Withdraw it and resume play rather than auto-accepting on their behalf.
   */
  private withdrawClaimIfResponderLeft(room: Room, seat: Seat | undefined): void {
    if (!room.match || !seat) return;
    const play = currentBoard(room.match)?.play;
    if (!play || play.status !== 'claim' || !play.claim) return;
    if (play.claim.by === seat) return;
    if (room.seats[seat].connected || room.claimAccepted.has(seat)) return;
    this.withdrawClaim(
      room,
      'The claim was withdrawn because a player left the table.',
      'Roszczenie zostało wycofane, ponieważ gracz opuścił stół.'
    );
  }

  /**
   * A takeback request cannot wait for a seat that has left. If the proposer
   * leaves the card stands; if a responder leaves, their silence counts as
   * acceptance because they are no longer there to object.
   */
  private handleUndoDeparture(room: Room, seat: Seat | undefined): void {
    const request = room.undoRequest;
    if (!request || !seat || room.seats[seat].connected) return;
    if (seat === request.by) {
      room.undo = null;
      room.undoRequest = null;
      room.undoDeadline = null;
      room.updatedAt = now();
      this.systemChat(
        room,
        'The takeback request was withdrawn because the player left.',
        'Wniosek o cofnięcie został wycofany, ponieważ gracz opuścił stół.'
      );
      this.sync(room);
      return;
    }
    if (!this.undoResponders(room, request).includes(seat) || request.accepted.has(seat)) return;
    request.accepted.add(seat);
    if (this.undoResponders(room, request).every((responder) => request.accepted.has(responder))) {
      this.acceptUndo(room, 'The takeback was accepted.', 'Cofnięcie zostało przyjęte.');
      return;
    }
    room.updatedAt = now();
    this.sync(room);
  }

  private withdrawClaim(room: Room, text: string, textPl: string): void {
    if (!room.match) return;
    const play = currentBoard(room.match)?.play;
    if (!play || play.status !== 'claim' || !play.claim) return;
    room.match = resolveClaim(room.match, false);
    room.claimAccepted.clear();
    room.updatedAt = now();
    this.systemChat(room, text, textPl);
    this.sync(room);
  }

  private applyClaimResponse(room: Room, seat: Seat, accept: boolean): void {
    if (!room.match) return;
    const board = currentBoard(room.match);
    const play = board?.play;
    if (!play || play.status !== 'claim' || !play.claim) return;
    if (!accept) {
      room.match = resolveClaim(room.match, false);
      room.claimAccepted.clear();
    } else {
      room.claimAccepted.add(seat);
      const responders = this.claimResponders(room, play);
      if (responders.every((responder) => room.claimAccepted.has(responder))) {
        room.match = resolveClaim(room.match, true);
        room.claimAccepted.clear();
      }
    }
    room.updatedAt = now();
    this.sync(room);
  }

  concede(socket: TypedSocket): { ok: boolean; error?: string } {
    const room = this.roomOf(socket);
    if (!room || !room.match) return { ok: false, error: 'No active match.' };
    const seat = this.seatOfMember(room, socket);
    if (!seat) return { ok: false, error: 'Spectators cannot concede.' };
    if (room.undoRequest) {
      return { ok: false, error: 'Wait for the takeback request to be answered.' };
    }
    const board = currentBoard(room.match);
    const play = board?.play;
    if (!play || play.status !== 'playing') return { ok: false, error: 'Play is not active.' };
    const by = seat === play.dummy ? play.declarer : seat;
    room.match = applyConcede(room.match, by);
    this.clearUndo(room);
    room.updatedAt = now();
    this.sync(room);
    return { ok: true };
  }

  /** Update a connected player's table name without forcing a reconnect. */
  rename(socket: TypedSocket, displayName: string): { ok: boolean; error?: string } {
    if (this.rateLimited(socket, 'rename', 10, 60_000)) {
      return { ok: false, error: 'Too many name changes. Try again in a minute.' };
    }
    const clean = displayName.trim().replace(/\s+/g, ' ').slice(0, 28);
    if (!clean) return { ok: false, error: 'Enter a display name.' };
    socket.data.displayName = clean;
    const room = this.roomOf(socket);
    if (!room) return { ok: true };
    const member = room.members.get(socket.id);
    if (member) member.name = clean;
    for (const seat of SEATS) {
      const config = room.seats[seat];
      if (config.kind !== 'human') continue;
      if (config.playerKey === socket.data.playerKey) config.name = clean;
      if (config.isHost) room.hostName = config.name || clean;
    }
    this.broadcast(room);
    return { ok: true };
  }

  chat(socket: TypedSocket, text: string, emote = false): void {
    const room = this.roomOf(socket);
    if (!room) return;
    if (this.rateLimited(socket, 'chat', 15, 10_000)) {
      socket.emit('room:error', { code: 'rate_limited', message: 'You are sending messages too quickly.' });
      return;
    }
    const clean = text.trim().replace(/\s+/g, ' ').slice(0, 220);
    if (!clean) return;
    const member = room.members.get(socket.id);
    if (!member) return;
    const message: ChatMessage = {
      id: Math.random().toString(36).slice(2),
      seat: member.seat ?? 'spectator',
      name: member.name,
      text: clean,
      emote,
      at: now()
    };
    room.chat.push(message);
    if (room.chat.length > 200) room.chat.shift();
    for (const target of this.membersOf(room)) target.emit('chat:message', message);
    room.updatedAt = now();
  }

  hint(socket: TypedSocket): HintView {
    if (this.rateLimited(socket, 'hint', 12, 60_000)) {
      return { suggestions: [], message: 'Hints are cooling down. Try again in a minute.' };
    }
    const room = this.roomOf(socket);
    if (!room || !room.match) return { suggestions: [] };
    const seat = this.seatOfMember(room, socket);
    if (!seat) return { suggestions: [] };
    const board = currentBoard(room.match);
    if (!board) return { suggestions: [] };
    if (board.status === 'auction') {
      if (currentBidder(board.auction) !== seat) return { suggestions: [], message: 'Wait for your turn.' };
      return {
        suggestions: suggestBids({
          hand: board.deal.hands[seat],
          auction: board.auction,
          seat,
          difficulty: room.botLevel,
          rng: Math.random
        }).slice(0, 4)
      };
    }
    if (board.status === 'play' && board.play) {
      const play = board.play;
      if (seat !== this.controllerFor(room, play, play.currentPlayer)) {
        return { suggestions: [], message: 'Wait for your turn.' };
      }
      const cards = hintCards(play, play.currentPlayer, room.botLevel);
      return {
        suggestions: [],
        cards: cards.map((item) => ({
          card: item.card,
          priority: item.priority,
          explanation: item.explanation,
          explanationPl: item.explanationPl,
          rule: item.rule,
          confidence: item.confidence
        }))
      };
    }
    return { suggestions: [] };
  }

  next(socket: TypedSocket): { ok: boolean; error?: string } {
    const room = this.roomOf(socket);
    if (!room || !room.match) return { ok: false, error: 'No active match.' };
    if (room.match.status === 'finished') return { ok: false, error: 'The match is complete.' };
    const seat = this.seatOfMember(room, socket);
    if (!seat) return { ok: false, error: 'Only players can get ready.' };
    const board = currentBoard(room.match);
    if (!board || board.status !== 'scored') return { ok: false, error: 'The board is not finished.' };
    room.readySeats.add(seat);
    room.updatedAt = now();
    if (!this.checkReady(room)) this.broadcast(room);
    return { ok: true };
  }

  /** Advance only when every connected human seat has asked to continue. */
  private checkReady(room: Room): boolean {
    if (!room.match || room.status !== 'playing') return false;
    const board = currentBoard(room.match);
    if (!board || board.status !== 'scored') return false;
    const humans = SEATS.filter((seat) => room.seats[seat].kind === 'human' && room.seats[seat].connected);
    if (humans.length === 0 || !humans.every((seat) => room.readySeats.has(seat))) return false;
    room.readySeats.clear();
    this.advance(room);
    return true;
  }

  rematch(socket: TypedSocket): { ok: boolean; error?: string } {
    const room = this.roomOf(socket);
    if (!room) return { ok: false, error: 'Not in a room.' };
    if (room.status !== 'finished' || room.match?.status !== 'finished') {
      return { ok: false, error: 'A rematch is available only after the match is complete.' };
    }
    if (room.finalizing) {
      return { ok: false, error: 'The match result is still being saved. Try again in a moment.' };
    }
    const hostSeat = SEATS.find((s) => room.seats[s].isHost);
    if (!hostSeat || room.seats[hostSeat].playerKey !== socket.data.playerKey) {
      return { ok: false, error: 'Only the host can start a rematch.' };
    }
    room.status = 'lobby';
    room.match = null;
    this.clearUndo(room);
    room.readySeats.clear();
    room.claimAccepted.clear();
    room.finalized = false;
    room.finalizing = false;
    room.finalizeAttempts = 0;
    room.ratingPlan = null;
    room.chat = [];
    room.auctionDeadline = null;
    room.playDeadline = null;
    room.claimDeadline = null;
    this.clearTimer(room);
    const started = this.startRoom(room, socket);
    if (!started.ok) {
      this.systemChat(room, 'The table is ready for a rematch.', 'Stół jest gotowy do rewanżu.');
      this.broadcast(room);
      return { ok: false, error: started.error ?? 'Could not start the rematch.' };
    }
    return { ok: true };
  }

  private advance(room: Room): void {
    if (!room.match) return;
    if (room.match.status === 'finished') {
      this.finishRoom(room);
      return;
    }
    room.match = advanceMatch(room.match, Math.random);
    this.clearUndo(room);
    room.readySeats.clear();
    room.claimAccepted.clear();
    room.auctionDeadline = null;
    room.playDeadline = null;
    room.claimDeadline = null;
    if (room.match.status === 'finished') {
      this.finishRoom(room);
      return;
    }
    this.sync(room);
  }

  private clearTimer(room: Room): void {
    if (room.timer) {
      clearTimeout(room.timer);
      room.timer = null;
    }
  }

  /** Recompute clocks before broadcasting so views carry the new turn's deadline. */
  private sync(room: Room): void {
    this.schedule(room);
    this.broadcast(room);
  }

  schedule(room: Room): void {
    this.clearTimer(room);
    const activeBoard = room.match ? currentBoard(room.match) : null;
    const claimPending = Boolean(
      activeBoard?.play && activeBoard.play.status === 'claim' && activeBoard.play.claim
    );
    room.auctionDeadline = null;
    room.playDeadline = null;
    if (!claimPending) room.claimDeadline = null;
    room.undoDeadline = room.undoRequest?.deadline ?? null;
    if (room.status !== 'playing' || !room.match) return;
    const board = activeBoard;
    if (!board) return;

    if (board.status === 'scored') {
      // Wait for the human players to ask for the next board. A finished
      // match goes straight to its summary instead of dealing another board.
      if (room.match.status === 'finished') this.finishRoom(room);
      return;
    }

    if (board.status === 'auction') {
      const bidder = currentBidder(board.auction);
      const config = room.seats[bidder];
      if (config.kind === 'bot') {
        room.timer = setTimeout(() => this.botBid(room, bidder), 380 + Math.random() * 470);
        return;
      }
      // Games against bots have no turn clock: the human may think as long as
      // they like. Only human-vs-human tables keep the deadline and auto-pass.
      if (room.versusBots) return;
      const connected = config.connected;
      const delay = connected ? 45_000 : 12_000;
      room.auctionDeadline = now() + delay;
      room.timer = setTimeout(() => this.autoPass(room, bidder), delay);
      return;
    }

    if (board.status === 'play' && board.play) {
      const play = board.play;
      if (room.undoRequest) {
        const request = room.undoRequest;
        const responders = this.undoResponders(room, request);
        const bot = responders.find(
          (seat) => room.seats[seat].kind === 'bot' && !request.accepted.has(seat)
        );
        if (bot) {
          room.timer = setTimeout(() => this.botRespondToUndo(room, bot), 320 + Math.random() * 280);
          return;
        }
        const pendingHumans = responders.filter(
          (seat) => room.seats[seat].kind === 'human' && !request.accepted.has(seat)
        );
        if (pendingHumans.length === 0) {
          this.acceptUndo(room, 'The takeback was accepted.', 'Cofnięcie zostało przyjęte.');
          return;
        }
        // The clock starts at proposal time. When it runs out their silence
        // accepts the takeback, so a slow or disconnected player cannot stall it.
        if (request.deadline == null) {
          const delay = this.undoAnswerDelay(room, request);
          request.deadline = delay == null ? null : now() + delay;
        }
        room.undoDeadline = request.deadline;
        if (request.deadline != null) {
          room.timer = setTimeout(
            () => this.autoAcceptUndo(room),
            Math.max(0, request.deadline - now())
          );
        }
        return;
      }
      if (play.status === 'claim' && play.claim) {
        const bot = this.claimResponders(room, play).find(
          (seat) => room.seats[seat].kind === 'bot' && !room.claimAccepted.has(seat)
        );
        if (bot) {
          room.timer = setTimeout(() => this.botRespondToClaim(room, bot), 420 + Math.random() * 430);
          return;
        }
        const pendingHumans = this.claimResponders(room, play).filter(
          (seat) => room.seats[seat].kind === 'human' && !room.claimAccepted.has(seat)
        );
        if (pendingHumans.length === 0) return;
        // Anchor the claim clock at proposal time so each acceptance does not
        // stretch it. A silent responder must not freeze the table.
        if (room.claimDeadline == null) {
          const allConnected = pendingHumans.every((seat) => room.seats[seat].connected);
          room.claimDeadline = now() + (allConnected ? 45_000 : 12_000);
        }
        const claimDeadline = room.claimDeadline;
        room.timer = setTimeout(
          () =>
            this.withdrawClaim(
              room,
              'The claim was withdrawn because not everyone answered in time.',
              'Roszczenie zostało wycofane, ponieważ nie wszyscy odpowiedzieli na czas.'
            ),
          Math.max(0, claimDeadline - now())
        );
        return;
      }
      if (play.status !== 'playing') return;
      const acting = play.currentPlayer;
      const controller = this.controllerFor(room, play, acting);
      const controllerConfig = room.seats[controller];
      const botTurn = controllerConfig.kind === 'bot';
      if (botTurn) {
        room.timer = setTimeout(() => this.botPlay(room), 300 + Math.random() * 360);
        return;
      }
      if (room.versusBots) return;
      const connected = controllerConfig.connected;
      const delay = connected ? 45_000 : 12_000;
      room.playDeadline = now() + delay;
      room.timer = setTimeout(() => this.autoPlay(room), delay);
    }
  }

  private botBid(room: Room, seat: Seat): void {
    if (room.status !== 'playing' || !room.match) return;
    const board = currentBoard(room.match);
    if (!board || board.status !== 'auction' || currentBidder(board.auction) !== seat) return;
    const boardIndex = board.index;
    const callsBefore = board.auction.calls.length;
    const config = room.seats[seat];
    try {
      const suggestion = chooseBid({
        hand: board.deal.hands[seat],
        auction: board.auction,
        seat,
        difficulty: config.level ?? room.botLevel,
        rng: Math.random
      });
      room.match = applyAuctionCall(room.match, seat, suggestion.call, {
        alert: suggestion.alert,
        explanation: suggestion.explanation,
        explanationPl: suggestion.explanationPl
      });
    } catch {
      try {
        room.match = applyAuctionCall(room.match, seat, { type: 'pass' });
      } catch {
        // The state changed; ignore.
      }
    }
    this.announcePassedOut(room, boardIndex, callsBefore);
    this.sync(room);
  }

  private botPlay(room: Room): void {
    if (room.status !== 'playing' || !room.match) return;
    const board = currentBoard(room.match);
    if (!board?.play || board.play.status !== 'playing') return;
    const play = board.play;
    const seat = play.currentPlayer;
    const controller = this.controllerFor(room, play, seat);
    const controllerLevel =
      room.seats[controller].kind === 'bot'
        ? room.seats[controller].level ?? room.botLevel
        : room.seats[seat].level ?? room.botLevel;
    try {
      const card = chooseCard(play, seat, { level: controllerLevel, rng: Math.random });
      this.applyPlay(room, seat, card, null);
    } catch {
      const card = legalCards(play, seat)[0];
      if (card) {
        try {
          this.applyPlay(room, seat, card, null);
        } catch {
          return;
        }
      } else return;
    }
    this.sync(room);
  }

  private botRespondToClaim(room: Room, seat: Seat): void {
    if (room.status !== 'playing' || !room.match) return;
    const board = currentBoard(room.match);
    const play = board?.play;
    if (!play || play.status !== 'claim' || !play.claim) return;
    if (!this.claimResponders(room, play).includes(seat)) return;
    if (room.claimAccepted.has(seat)) return;
    this.applyClaimResponse(room, seat, true);
  }

  private autoPass(room: Room, seat: Seat): void {
    if (room.status !== 'playing' || !room.match) return;
    const board = currentBoard(room.match);
    if (!board || board.status !== 'auction' || currentBidder(board.auction) !== seat) return;
    const boardIndex = board.index;
    const callsBefore = board.auction.calls.length;
    try {
      room.match = applyAuctionCall(room.match, seat, { type: 'pass' }, {
        alert: false,
        explanation: 'Pass — automatic after the time limit.',
        explanationPl: 'Pas — automatycznie po upływie czasu.'
      });
      this.announcePassedOut(room, boardIndex, callsBefore);
      this.sync(room);
    } catch {
      // ignore
    }
  }

  private autoPlay(room: Room): void {
    if (room.status !== 'playing' || !room.match) return;
    const board = currentBoard(room.match);
    if (!board?.play || board.play.status !== 'playing') return;
    const play = board.play;
    const seat = play.currentPlayer;
    const legal = legalCards(play, seat);
    if (legal.length === 0) return;
    const card = [...legal].sort((a, b) => a.rank - b.rank)[0]!;
    try {
      this.applyPlay(room, seat, card, null);
      this.sync(room);
    } catch {
      // ignore
    }
  }

  private finishRoom(room: Room): void {
    if (!room.match) return;
    if (room.status === 'finished' && room.finalized) return;
    const match = room.match;
    room.status = 'finished';
    match.status = 'finished';
    this.clearUndo(room);
    room.auctionDeadline = null;
    room.playDeadline = null;
    room.claimDeadline = null;
    this.clearTimer(room);
    this.systemChat(room, 'The match is complete.', 'Mecz zakończony.');
    if (!room.finalized && !room.finalizing) void this.finalizeRatings(room, match);
    this.broadcast(room);
    this.sendLobbyList();
  }

  private async finalizeRatings(room: Room, expectedMatch?: MatchState): Promise<void> {
    const match = expectedMatch ?? room.match;
    if (!match || match.status !== 'finished') return;
    if (expectedMatch && room.match !== expectedMatch) return;
    if (room.finalizing || room.finalized) return;
    room.finalizing = true;
    try {
      if (!supabaseConfigured) {
        room.finalized = true;
        return;
      }
      const allHuman = SEATS.every((seat) => room.seats[seat].kind === 'human');
      const allOnlineAccounts = SEATS.every((seat) => Boolean(room.seats[seat].accountId));
      if (!allHuman || !allOnlineAccounts) {
        await this.awardCasualAchievements(room, match);
        if (room.match !== match) return;
        room.finalized = true;
        return;
      }
      if (match.mode !== 'chicago' && match.mode !== 'rubber') {
        await this.awardCasualAchievements(room, match);
        if (room.match !== match) return;
        room.finalized = true;
        return;
      }

      if (!room.ratingPlan) {
        const players = [];
        for (const seat of SEATS) {
          const accountId = room.seats[seat].accountId!;
          const profile = await getProfile(accountId);
          if (!profile) throw new Error(`Missing profile ${accountId}`);
          players.push({
            id: profile.id,
            rating: profile.rating,
            gamesRated: profile.gamesRated,
            side: sideOf(seat)
          });
        }
        if (room.match !== match) return;
        const updates = computeTeamElo(players, match.winner);
        const deltas: Record<string, number> = {};
        for (const update of updates) deltas[update.id] = update.delta;
        room.ratingPlan = {
          updates,
          deltas,
          playerIds: players.map((player) => player.id),
          applied: new Set()
        };
      }
      const plan = room.ratingPlan;
      if (room.match !== match) return;
      await applyRatedGame({
        gameId: match.id,
        mode: match.mode,
        scores: match.scores,
        winner: match.winner,
        playerIds: plan.playerIds,
        deltas: plan.deltas,
        updates: plan.updates,
        applied: plan.applied
      });
      if (room.match !== match) return;
      this.invalidateProfileCache();
      for (const seat of SEATS) {
        const accountId = room.seats[seat].accountId!;
        const codes = await this.matchAchievements(match, sideOf(seat));
        codes.push('first_game', 'rated_game');
        if (match.winner === sideOf(seat)) codes.push('first_win');
        const profile = await getProfile(accountId);
        if (profile && profile.gamesRated >= 10) codes.push('regular');
        const newly = await awardAchievements(accountId, codes);
        if (room.match !== match) return;
        for (const target of this.membersOf(room)) {
          if (target.data.accountId !== accountId) continue;
          if (profile) target.emit('profile:update', profile);
          for (const code of newly) {
            const achievement = ACHIEVEMENTS.find((entry) => entry.code === code);
            if (achievement) target.emit('achievement:earned', achievement);
          }
        }
      }
      if (room.match !== match) return;
      room.finalized = true;
      this.broadcast(room);
      this.schedulePresenceBroadcast();
    } catch (error) {
      room.finalizeAttempts += 1;
      console.error('[ratings] finalization failed', room.code, error);
      if (
        room.finalizeAttempts < 3 &&
        this.rooms.get(room.code) === room &&
        room.match === match
      ) {
        await this.refreshRatingPlan(room);
        setTimeout(() => {
          if (room.match === match) void this.finalizeRatings(room, match);
        }, 2_000 * room.finalizeAttempts);
      }
    } finally {
      room.finalizing = false;
    }
  }

  /**
   * A profile can change between building the cached Elo plan and applying it
   * (another rated table finishing, or an admin edit). Rebase the cached plan
   * before a retry so the conditional writes are not permanently stale.
   */
  private async refreshRatingPlan(room: Room): Promise<void> {
    const plan = room.ratingPlan;
    if (!plan) return;
    try {
      const pending = plan.updates.filter((update) => !plan.applied.has(update.id));
      if (pending.length === 0) return;
      const profiles = await Promise.all(pending.map((update) => getProfile(update.id)));
      if (profiles.some((profile) => !profile)) return;
      const refreshed = refreshEloBeforeValues(
        pending,
        profiles as Profile[],
        plan.applied
      );
      const byId = new Map(refreshed.map((update) => [update.id, update]));
      plan.updates = plan.updates.map((update) => byId.get(update.id) ?? update);
    } catch (refreshError) {
      console.error('[ratings] could not refresh the rating plan', room.code, refreshError);
    }
  }

  private async awardCasualAchievements(room: Room, match: MatchState): Promise<void> {
    for (const seat of SEATS) {
      const accountId = room.seats[seat].accountId;
      if (!accountId) continue;
      const codes = this.matchAchievements(match, sideOf(seat));
      codes.push('first_game');
      if (match.winner === sideOf(seat)) codes.push('first_win');
      const newly = await awardAchievements(accountId, codes);
      for (const target of this.membersOf(room)) {
        if (target.data.accountId !== accountId) continue;
        for (const code of newly) {
          const achievement = ACHIEVEMENTS.find((entry) => entry.code === code);
          if (achievement) target.emit('achievement:earned', achievement);
        }
      }
    }
  }

  private matchAchievements(match: MatchState, side: Side): string[] {
    return achievementCodesForMatch(match, side);
  }

  hintBid(socket: TypedSocket): HintView {
    return this.hint(socket);
  }

  sendLobbyList(): void {
    this.io.emit('room:list', this.listPublicRooms());
  }

  registerPresence(socket: TypedSocket): void {
    const accountId = socket.data.accountId;
    if (!accountId) return;
    let sockets = this.presence.get(accountId);
    if (!sockets) {
      sockets = new Set();
      this.presence.set(accountId, sockets);
    }
    sockets.add(socket.id);
    this.schedulePresenceBroadcast();
  }

  /** Cheap keepalive: refresh the socket's presence without a directory scan. */
  touchPresence(socket: TypedSocket): void {
    const accountId = socket.data.accountId;
    if (!accountId) return;
    let sockets = this.presence.get(accountId);
    if (!sockets) {
      sockets = new Set();
      this.presence.set(accountId, sockets);
    }
    sockets.add(socket.id);
  }

  private unregisterPresence(socket: TypedSocket): void {
    const accountId = socket.data.accountId;
    if (!accountId) return;
    const sockets = this.presence.get(accountId);
    if (!sockets) return;
    sockets.delete(socket.id);
    if (sockets.size === 0) this.presence.delete(accountId);
    this.schedulePresenceBroadcast();
  }

  /** The whole player directory, enriched with live presence. */
  async listPlayers(): Promise<PlayerEntry[]> {
    if (!supabaseConfigured) return [];
    let profiles: Profile[];
    const cached = this.profileCache;
    if (cached && now() - cached.at < 60_000) {
      profiles = cached.profiles;
    } else if (this.profileCachePromise) {
      profiles = await this.profileCachePromise;
    } else {
      const revision = this.profileCacheRevision;
      const pending = publicProfiles();
      this.profileCachePromise = pending;
      try {
        profiles = await pending;
        // Do not repopulate the cache from a scan that started before an
        // invalidation (for example a match finishing while profiles load).
        if (revision === this.profileCacheRevision) this.profileCache = { at: now(), profiles };
      } finally {
        if (this.profileCachePromise === pending) this.profileCachePromise = null;
      }
    }
    return sortPublicPlayers(profiles.map((profile) => {
      const room = this.roomOfAccount(profile.id);
      return {
        id: profile.id,
        username: profile.username,
        displayName: profile.displayName,
        avatarSeed: profile.avatarSeed,
        rating: profile.rating,
        gamesRated: profile.gamesRated,
        online: this.presence.has(profile.id),
        inRoom: room?.visibility === 'public' ? room.code : null,
        inPrivateRoom: room?.visibility === 'private'
      };
    }));
  }

  /** Called after a profile edit or rating change so the directory stays fresh. */
  invalidateProfileCache(): void {
    this.profileCache = null;
    this.profileCachePromise = null;
    this.profileCacheRevision += 1;
  }

  private schedulePresenceBroadcast(): void {
    if (!supabaseConfigured || this.presenceBroadcastTimer) return;
    this.presenceBroadcastTimer = setTimeout(() => {
      this.presenceBroadcastTimer = null;
      void this.broadcastPresence().catch((error) => {
        console.error('[presence] broadcast failed', error);
      });
    }, 250);
  }

  private async broadcastPresence(): Promise<void> {
    if (!supabaseConfigured) return;
    const revision = ++this.presenceRevision;
    const players = await this.listPlayers();
    if (revision !== this.presenceRevision) return;
    for (const socket of this.io.sockets.sockets.values()) {
      socket.emit('presence:update', { players });
    }
  }

  private roomOfAccount(accountId: string): { code: string; visibility: RoomVisibility } | null {
    for (const room of this.rooms.values()) {
      for (const member of room.members.values()) {
        if (member.accountId === accountId) return { code: room.code, visibility: room.visibility };
      }
    }
    return null;
  }

  sendInvite(socket: TypedSocket, playerId: string, code: string): { ok: boolean; error?: string } {
    if (this.rateLimited(socket, 'invite', 10, 60_000)) {
      return { ok: false, error: 'You are sending invitations too quickly.' };
    }
    const room = this.rooms.get(code.trim().toUpperCase());
    if (!room) return { ok: false, error: 'Room not found.' };
    if (!room.members.has(socket.id)) return { ok: false, error: 'Not in this room.' };
    if (!socket.data.accountId) return { ok: false, error: 'Sign in to invite players.' };
    if (playerId === socket.data.accountId) return { ok: false, error: 'You cannot invite yourself.' };
    const targetSockets = this.presence.get(playerId);
    if (!targetSockets || targetSockets.size === 0) return { ok: false, error: 'That player is not online.' };
    if ([...room.members.values()].some((member) => member.accountId === playerId)) {
      return { ok: false, error: 'That player is already at this table.' };
    }
    for (const socketId of targetSockets) {
      const target = this.io.sockets.sockets.get(socketId) as TypedSocket | undefined;
      target?.emit('invite:received', {
        fromName: socket.data.displayName,
        code: room.code,
        roomName: room.name
      });
    }
    this.systemChat(
      room,
      `${socket.data.displayName} invited a player to the table.`,
      `${socket.data.displayName} zaprosił gracza do stołu.`
    );
    return { ok: true };
  }

  private sweep(): void {
    const cutoffLobby = now() - 45 * 60 * 1000;
    const cutoffFinished = now() - 2 * 60 * 60 * 1000;
    const cutoffPlaying = now() - 2 * 60 * 60 * 1000;
    for (const room of [...this.rooms.values()]) {
      const empty = room.members.size === 0;
      if (!empty) continue;
      if (room.status === 'lobby' && room.updatedAt < cutoffLobby) this.destroyRoom(room);
      if (room.status === 'playing' && room.updatedAt < cutoffPlaying) this.destroyRoom(room);
      if (room.status === 'finished' && room.updatedAt < cutoffFinished) this.destroyRoom(room);
    }
  }

  debugRooms(): number {
    return this.rooms.size;
  }
}
