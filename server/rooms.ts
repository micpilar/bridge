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
import { ACHIEVEMENTS } from '../src/shared/achievements';
import { controllerForSeat } from '../src/shared/controller';
import { sortPublicPlayers } from '../src/shared/players';
import type {
  BoardView,
  ChatMessage,
  ClientToServerEvents,
  GameView,
  HintView,
  PlayerEntry,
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
  applyEloUpdates,
  awardAchievements,
  ensureProfile,
  gameHistory,
  getProfile,
  publicProfiles,
  recordGameHistory,
  supabaseConfigured
} from './supabase';
import { computeTeamElo } from './elo';

type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents, DefaultEventsMap, SocketData>;
type TypedServer = Server<ClientToServerEvents, ServerToClientEvents, DefaultEventsMap, SocketData>;

const BOT_NAMES = ['Borealis', 'Polaris', 'Lumen', 'Nova', 'Vega', 'Mira', 'Orion', 'Lyra'];

interface RoomSeat extends SeatConfig {
  playerKey: string | null;
  accountId: string | null;
  socketIds: Set<string>;
}

interface Member {
  socketId: string;
  playerKey: string;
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

interface Room {
  code: string;
  name: string;
  visibility: RoomVisibility;
  scoringMode: ScoringMode;
  botLevel: BotLevel;
  hostKey: string;
  hostName: string;
  status: 'lobby' | 'playing' | 'finished';
  createdAt: number;
  updatedAt: number;
  seats: Record<Seat, RoomSeat>;
  spectators: Map<string, Member>;
  members: Map<string, Member>;
  match: MatchState | null;
  /** One human against three bots. No turn clock and undo always works. */
  versusBots: boolean;
  undo: UndoSnapshot | null;
  chat: ChatMessage[];
  timer: ReturnType<typeof setTimeout> | null;
  auctionDeadline: number | null;
  playDeadline: number | null;
  /** Human seats ready to deal the next board. */
  readySeats: Set<Seat>;
  /** Seats that accepted the claim currently on the table. */
  claimAccepted: Set<Seat>;
  finalized: boolean;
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

function matchId(): string {
  return makeMatchId();
}

export class RoomManager {
  private rooms = new Map<string, Room>();
  private io: TypedServer;
  private presence = new Map<string, Set<string>>();
  private presenceRevision = 0;

  constructor(io: TypedServer) {
    this.io = io;
    setInterval(() => this.sweep(), 60_000);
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

  private summarize(room: Room): RoomSummary {
    const humanSeats = SEATS.filter((seat) => room.seats[seat].kind === 'human').length;
    const occupied = SEATS.filter((seat) => room.seats[seat].kind === 'human' && room.seats[seat].playerKey).length;
    return {
      code: room.code,
      name: room.name,
      visibility: room.visibility,
      status: room.status,
      hostName: room.hostName,
      players: 4,
      humans: humanSeats,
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
    const dummyHand = dummySeat ? [...(board.play?.hands[dummySeat] ?? [])] : [];
    const playingDeclarerHand = board.play
      ? this.viewerPlaysDeclarerHand(room, board.play, viewerSeat)
      : false;
    const declarerHand = playingDeclarerHand && board.play
      ? [...(board.play.hands[board.play.declarer] ?? [])]
      : [];
    const controller = board.play && viewerSeat
      ? this.controllerFor(room, board.play, board.play.currentPlayer)
      : null;
    const controllable = Boolean(viewerSeat && controller === viewerSeat);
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
      chicagoVulnerabilities: match.chicagoVulnerabilities,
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
      hostKey: room.hostKey,
      hostName: room.hostName,
      seats: this.sanitizedSeats(room),
      spectators: room.spectators.size,
      chat: room.chat.slice(-60),
      game: room.match ? this.buildGameView(room.match, seat, room) : null,
      yourSeat: member?.spectator ? 'spectator' : seat,
      selfKey: socket.data.playerKey,
      auctionDeadline: room.auctionDeadline,
      playDeadline: room.playDeadline,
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
      hostKey: socket.data.playerKey,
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
      match: null,
      versusBots: false,
      undo: null,
      chat: [],
      timer: null,
      auctionDeadline: null,
      playDeadline: null,
      readySeats: new Set(),
      claimAccepted: new Set(),
      finalized: false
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
    room.seats[hostSeat].name = socket.data.displayName;
    room.seats[hostSeat].isHost = true;
    room.seats[hostSeat].connected = true;
    room.seats[hostSeat].socketIds.add(socket.id);

    this.rooms.set(code, room);
    this.attachMember(room, socket, hostSeat, false);
    this.systemChat(room, `${socket.data.displayName} opened the table.`, `${socket.data.displayName} otwiera stół.`);
    this.broadcast(room);
    this.sendLobbyList();
    void this.broadcastPresence();

    if (payload.solo) {
      const started = this.startRoom(room, socket);
      if (!started.ok) return { ok: false, error: started.error ?? 'Could not start the match.' };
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
    if (!room) return { ok: false, error: 'Room not found.' };
    if (socket.data.roomCode && socket.data.roomCode !== code) this.leaveRoom(socket);
    if (room.members.has(socket.id)) return { ok: true, code };

    const existingSeat = SEATS.find((seat) => room.seats[seat].playerKey === socket.data.playerKey && room.seats[seat].kind === 'human');
    let seat: Seat | null = existingSeat ?? null;
    let isSpectator = spectator;

    if (!seat && !isSpectator) {
      const open = SEATS.find((s) => room.seats[s].kind === 'human' && !room.seats[s].playerKey);
      if (open) {
        seat = open;
        room.seats[open].playerKey = socket.data.playerKey;
        room.seats[open].accountId = socket.data.accountId ?? null;
        room.seats[open].name = socket.data.displayName;
        room.seats[open].connected = true;
        room.seats[open].socketIds.add(socket.id);
      } else {
        isSpectator = true;
      }
    } else if (seat) {
      room.seats[seat].connected = true;
      room.seats[seat].socketIds.add(socket.id);
      room.seats[seat].name = socket.data.displayName;
      if (socket.data.accountId) room.seats[seat].accountId = socket.data.accountId;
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
    this.systemChat(
      room,
      `${socket.data.displayName} joined${seat ? ` seat ${seat}` : ' as a spectator'}.`,
      seat ? `${socket.data.displayName} dołącza na miejsce ${seat}.` : `${socket.data.displayName} dołącza jako widz.`
    );
    this.broadcast(room);
    this.sendLobbyList();
    void this.broadcastPresence();
    return { ok: true, code };
  }

  private attachMember(room: Room, socket: TypedSocket, seat: Seat | undefined, spectator: boolean): void {
    socket.data.roomCode = room.code;
    socket.data.seat = seat;
    socket.data.spectator = spectator;
    const member: Member = {
      socketId: socket.id,
      playerKey: socket.data.playerKey,
      name: socket.data.displayName,
      accountId: socket.data.accountId,
      seat,
      spectator
    };
    room.members.set(socket.id, member);
    socket.join(`room:${room.code}`);
    socket.emit('room:view', this.viewFor(room, socket));
  }

  leaveRoom(socket: TypedSocket): void {
    const room = this.roomOf(socket);
    if (!room) return;
    const member = room.members.get(socket.id);
    room.members.delete(socket.id);
    socket.leave(`room:${room.code}`);
    socket.data.roomCode = undefined;
    socket.data.seat = undefined;
    socket.data.spectator = undefined;

    if (member?.seat) {
      const seat = room.seats[member.seat];
      seat.socketIds.delete(socket.id);
      if (seat.socketIds.size === 0) seat.connected = false;
      if (room.status === 'lobby') {
        seat.playerKey = null;
        seat.accountId = null;
        seat.name = '';
        seat.isHost = false;
        seat.connected = false;
      }
    }
    if (member?.spectator) room.spectators.delete(socket.id);

    if (room.status === 'lobby') {
      this.reassignHost(room);
      const humans = SEATS.filter((s) => room.seats[s].kind === 'human' && room.seats[s].playerKey);
      if (humans.length === 0) {
        this.destroyRoom(room);
        socket.emit('room:left');
        this.sendLobbyList();
        void this.broadcastPresence();
        return;
      }
    } else {
      this.reassignHost(room);
      this.checkReady(room);
      this.withdrawClaimIfResponderLeft(room, member?.seat);
    }
    this.systemChat(room, `${member?.name ?? 'A player'} left the table.`, `${member?.name ?? 'Gracz'} opuszcza stół.`);
    this.broadcast(room);
    this.sendLobbyList();
    void this.broadcastPresence();
    socket.emit('room:left');
  }

  private reassignHost(room: Room): void {
    const current = SEATS.find((seat) => room.seats[seat].isHost);
    if (current) {
      const seat = room.seats[current];
      if (seat.playerKey && (seat.connected || room.status !== 'lobby')) return;
    }
    const next = SEATS.find((seat) => room.seats[seat].kind === 'human' && room.seats[seat].playerKey && room.seats[seat].connected) ??
      SEATS.find((seat) => room.seats[seat].kind === 'human' && room.seats[seat].playerKey);
    if (!next) return;
    for (const seat of SEATS) room.seats[seat].isHost = false;
    room.seats[next].isHost = true;
    room.hostKey = room.seats[next].playerKey!;
    room.hostName = room.seats[next].name ?? room.hostName;
  }

  private destroyRoom(room: Room): void {
    this.clearTimer(room);
    this.rooms.delete(room.code);
  }

  disconnect(socket: TypedSocket): void {
    const room = this.roomOf(socket);
    if (room) {
      const member = room.members.get(socket.id);
      room.members.delete(socket.id);
      if (member?.seat) {
        const seat = room.seats[member.seat];
        seat.socketIds.delete(socket.id);
        if (seat.socketIds.size === 0) seat.connected = false;
      }
      if (member?.spectator) room.spectators.delete(socket.id);
      if (room.status === 'lobby') {
        if (member?.seat) {
          const seat = room.seats[member.seat];
          seat.playerKey = null;
          seat.accountId = null;
          seat.name = '';
          seat.connected = false;
          seat.isHost = false;
        }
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
      }
      this.broadcast(room);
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
    if (member.seat) {
      const old = room.seats[member.seat];
      old.playerKey = null;
      old.accountId = null;
      old.name = '';
      old.connected = false;
      old.socketIds.delete(socket.id);
    }
    target.playerKey = socket.data.playerKey;
    target.accountId = socket.data.accountId ?? null;
    target.name = socket.data.displayName;
    target.connected = true;
    target.socketIds.add(socket.id);
    member.seat = seat;
    member.spectator = false;
    room.spectators.delete(socket.id);
    socket.data.seat = seat;
    socket.data.spectator = false;
    this.broadcast(room);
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
    if (target.playerKey && target.playerKey !== socket.data.playerKey) {
      return { ok: false, error: 'That seat is occupied by another player.' };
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
    room.match = createMatch({
      mode: room.scoringMode,
      startDealer: 'N',
      matchId: matchId(),
      rng: Math.random
    });
    room.status = 'playing';
    room.versusBots = SEATS.filter((seat) => room.seats[seat].kind === 'human').length === 1;
    room.undo = null;
    room.readySeats.clear();
    room.claimAccepted.clear();
    room.finalized = false;
    room.auctionDeadline = null;
    room.playDeadline = null;
    const scoringPl = room.scoringMode === 'rubber' ? 'Rober' : room.scoringMode === 'single' ? 'Jedno rozdanie' : 'Chicago';
    this.systemChat(room, `The match has started — ${room.scoringMode} scoring.`, `Mecz rozpoczęty — punktacja: ${scoringPl}.`);
    this.broadcast(room);
    this.schedule(room);
    return { ok: true };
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
    room.updatedAt = now();
    this.broadcast(room);
    this.schedule(room);
    return { ok: true };
  }

  playCard(
    socket: TypedSocket,
    card: Card,
    _asDummy = false
  ): { ok: boolean; error?: string } {
    const room = this.roomOf(socket);
    if (!room || !room.match) return { ok: false, error: 'No active match.' };
    const seat = this.seatOfMember(room, socket);
    if (!seat) return { ok: false, error: 'Spectators cannot play.' };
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
    this.broadcast(room);
    this.schedule(room);
    return { ok: true };
  }

  undoPlay(socket: TypedSocket): { ok: boolean; error?: string } {
    const room = this.roomOf(socket);
    if (!room || !room.match) return { ok: false, error: 'No active match.' };
    const seat = this.seatOfMember(room, socket);
    if (!seat) return { ok: false, error: 'Spectators cannot undo.' };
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
    room.match = snapshot.match;
    room.undo = null;
    room.updatedAt = now();
    this.clearTimer(room);
    room.auctionDeadline = null;
    room.playDeadline = null;
    this.broadcast(room);
    this.schedule(room);
    return { ok: true };
  }

  private applyPlay(room: Room, actingSeat: Seat, card: Card, undoOwner: Seat | null): void {
    if (!room.match) return;
    const board = currentBoard(room.match);
    const boardIndex = board?.index ?? -1;
    const snapshot = undoOwner ? structuredClone(room.match) : null;
    room.match = applyCardPlay(room.match, actingSeat, card);
    if (snapshot && undoOwner) {
      room.undo = { match: snapshot, owner: undoOwner, boardIndex };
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
    room.undo = null;
    room.updatedAt = now();
    this.schedule(room);
    this.broadcast(room);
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
    room.match = resolveClaim(room.match, false);
    room.claimAccepted.clear();
    room.updatedAt = now();
    this.schedule(room);
    this.systemChat(
      room,
      'The claim was withdrawn because a player left the table.',
      'Roszczenie zostało wycofane, ponieważ gracz opuścił stół.'
    );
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
    this.schedule(room);
    if (room.status !== 'finished') this.broadcast(room);
  }

  concede(socket: TypedSocket): { ok: boolean; error?: string } {
    const room = this.roomOf(socket);
    if (!room || !room.match) return { ok: false, error: 'No active match.' };
    const seat = this.seatOfMember(room, socket);
    if (!seat) return { ok: false, error: 'Spectators cannot concede.' };
    const board = currentBoard(room.match);
    if (!board?.play) return { ok: false, error: 'Play is not active.' };
    const by = seat === board.play.dummy ? board.play.declarer : seat;
    room.match = applyConcede(room.match, by);
    room.undo = null;
    room.updatedAt = now();
    this.broadcast(room);
    this.schedule(room);
    return { ok: true };
  }

  chat(socket: TypedSocket, text: string, emote = false): void {
    const room = this.roomOf(socket);
    if (!room) return;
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
          difficulty: 'expert',
          rng: Math.random
        }).slice(0, 4)
      };
    }
    if (board.status === 'play' && board.play) {
      const play = board.play;
      if (seat !== this.controllerFor(room, play, play.currentPlayer)) {
        return { suggestions: [], message: 'Wait for your turn.' };
      }
      const cards = hintCards(play, play.currentPlayer, 'expert');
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
    const hostSeat = SEATS.find((s) => room.seats[s].isHost);
    if (!hostSeat || room.seats[hostSeat].playerKey !== socket.data.playerKey) {
      return { ok: false, error: 'Only the host can start a rematch.' };
    }
    room.status = 'lobby';
    room.match = null;
    room.undo = null;
    room.readySeats.clear();
    room.claimAccepted.clear();
    room.finalized = false;
    room.chat = [];
    room.auctionDeadline = null;
    room.playDeadline = null;
    this.clearTimer(room);
    const started = this.startRoom(room, socket);
    if (!started.ok) {
      this.systemChat(room, 'The table is ready for a rematch.', 'Stół jest gotowy do rewanżu.');
      this.broadcast(room);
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
    room.undo = null;
    room.readySeats.clear();
    room.claimAccepted.clear();
    room.auctionDeadline = null;
    room.playDeadline = null;
    if (room.match.status === 'finished') {
      this.finishRoom(room);
      return;
    }
    this.broadcast(room);
    this.schedule(room);
  }

  private clearTimer(room: Room): void {
    if (room.timer) {
      clearTimeout(room.timer);
      room.timer = null;
    }
  }

  schedule(room: Room): void {
    this.clearTimer(room);
    room.auctionDeadline = null;
    room.playDeadline = null;
    if (room.status !== 'playing' || !room.match) return;
    const board = currentBoard(room.match);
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
      if (play.status === 'claim' && play.claim) {
        const bot = this.claimResponders(room, play).find(
          (seat) => room.seats[seat].kind === 'bot' && !room.claimAccepted.has(seat)
        );
        if (bot) {
          room.timer = setTimeout(() => this.botRespondToClaim(room, bot), 420 + Math.random() * 430);
        }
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
    this.broadcast(room);
    this.schedule(room);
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
    this.broadcast(room);
    this.schedule(room);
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
    try {
      room.match = applyAuctionCall(room.match, seat, { type: 'pass' }, {
        alert: false,
        explanation: 'Pass — automatic after the time limit.',
        explanationPl: 'Pas — automatycznie po upływie czasu.'
      });
      this.broadcast(room);
      this.schedule(room);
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
      this.broadcast(room);
      this.schedule(room);
    } catch {
      // ignore
    }
  }

  private finishRoom(room: Room): void {
    if (!room.match) return;
    room.status = 'finished';
    room.match.status = 'finished';
    room.undo = null;
    room.auctionDeadline = null;
    room.playDeadline = null;
    this.clearTimer(room);
    this.systemChat(room, 'The match is complete.', 'Mecz zakończony.');
    if (!room.finalized) {
      room.finalized = true;
      void this.finalizeRatings(room);
    }
    this.broadcast(room);
    this.sendLobbyList();
  }

  private async finalizeRatings(room: Room): Promise<void> {
    if (!room.match || !supabaseConfigured) return;
    const allHuman = SEATS.every((seat) => room.seats[seat].kind === 'human');
    const allOnlineAccounts = SEATS.every((seat) => Boolean(room.seats[seat].accountId));
    if (!allHuman || !allOnlineAccounts) {
      await this.awardCasualAchievements(room);
      return;
    }
    if (room.match.mode !== 'chicago' && room.match.mode !== 'rubber') return;

    const players = [];
    for (const seat of SEATS) {
      const accountId = room.seats[seat].accountId!;
      const profile = await getProfile(accountId);
      if (!profile) return;
      players.push({
        id: profile.id,
        rating: profile.rating,
        gamesRated: profile.gamesRated,
        side: sideOf(seat)
      });
    }
    const updates = computeTeamElo(players, room.match.winner);
    await applyEloUpdates(updates);
    const deltas: Record<string, number> = {};
    for (const update of updates) deltas[update.id] = update.delta;
    const playerIds = players.map((player) => player.id);
    await recordGameHistory(
      room.match.id,
      room.match.mode,
      room.match.scores,
      room.match.winner,
      playerIds,
      deltas
    );
    for (const seat of SEATS) {
      const accountId = room.seats[seat].accountId!;
      const codes = await this.matchAchievements(room, sideOf(seat));
      codes.push('first_game');
      if (room.match.winner === sideOf(seat)) codes.push('first_win');
      if (room.match.winner !== 'tie') codes.push('rated_game');
      const profile = await getProfile(accountId);
      if (profile && profile.gamesRated >= 10) codes.push('regular');
      const newly = await awardAchievements(accountId, codes);
      for (const target of this.membersOf(room)) {
        if (target.data.accountId !== accountId) continue;
        if (profile) target.emit('profile:update', profile);
        for (const code of newly) {
          const achievement = ACHIEVEMENTS.find((entry) => entry.code === code);
          if (achievement) target.emit('achievement:earned', achievement);
        }
      }
    }
    this.broadcast(room);
    void this.broadcastPresence();
  }

  private async awardCasualAchievements(room: Room): Promise<void> {
    for (const seat of SEATS) {
      const accountId = room.seats[seat].accountId;
      if (!accountId) continue;
      const codes = await this.matchAchievements(room, sideOf(seat));
      codes.push('first_game');
      if (room.match?.winner === sideOf(seat)) codes.push('first_win');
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

  private async matchAchievements(room: Room, side: Side): Promise<string[]> {
    if (!room.match) return [];
    const codes: string[] = [];
    for (const board of room.match.boards) {
      if (!board.result || !board.result.contract) continue;
      if (board.result.made && sideOf(board.result.contract.declarer) === side) {
        if (board.result.contract.level >= 6) codes.push('slam');
        if (board.result.contract.doubled > 0) codes.push('doubled_game');
      }
    }
    if (room.match.winner === side) {
      const other = side === 'NS' ? 'EW' : 'NS';
      if (room.match.scores[other] === 0) codes.push('shutout');
    }
    return codes;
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
    void this.broadcastPresence();
  }

  private unregisterPresence(socket: TypedSocket): void {
    const accountId = socket.data.accountId;
    if (!accountId) return;
    const sockets = this.presence.get(accountId);
    if (!sockets) return;
    sockets.delete(socket.id);
    if (sockets.size === 0) this.presence.delete(accountId);
    void this.broadcastPresence();
  }

  /** The whole player directory, enriched with live presence. */
  async listPlayers(): Promise<PlayerEntry[]> {
    if (!supabaseConfigured) return [];
    const profiles = await publicProfiles();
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
    const room = this.rooms.get(code);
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
    this.chat(socket, 'Invited a player to the table.', true);
    return { ok: true };
  }

  private sweep(): void {
    const cutoffLobby = now() - 45 * 60 * 1000;
    const cutoffFinished = now() - 2 * 60 * 60 * 1000;
    for (const room of [...this.rooms.values()]) {
      const empty = room.members.size === 0;
      if (!empty) continue;
      if (room.status === 'lobby' && room.updatedAt < cutoffLobby) this.destroyRoom(room);
      if (room.status === 'finished' && room.updatedAt < cutoffFinished) this.destroyRoom(room);
    }
  }

  debugRooms(): number {
    return this.rooms.size;
  }
}
