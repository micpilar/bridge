import type {
  AuctionCall,
  BoardResult,
  BotLevel,
  Call,
  Card,
  Contract,
  MatchState,
  PlayState,
  PlayedCard,
  ScoringMode,
  Seat,
  Side,
  Trick,
  Vulnerability
} from '../engine/types';
import type { BidSuggestion } from '../wj/core';

export type RoomVisibility = 'public' | 'private';
export type RoomStatus = 'lobby' | 'playing' | 'finished';
export type SeatKind = 'human' | 'bot' | 'empty';

export interface SeatConfig {
  kind: SeatKind;
  name?: string;
  level?: BotLevel;
  playerKey?: string | null;
  connected?: boolean;
  isHost?: boolean;
}

export interface RoomSettings {
  name: string;
  visibility: RoomVisibility;
  scoringMode: ScoringMode;
  seats: Record<Seat, SeatConfig>;
  botLevel: BotLevel;
}

export interface RoomSummary {
  code: string;
  name: string;
  visibility: RoomVisibility;
  status: RoomStatus;
  hostName: string;
  /** Human seats currently occupied by a player. */
  players: number;
  /** Human seats configured at this table. */
  humans: number;
  /** Human seats that are configured but still unoccupied. */
  openSeats: number;
  spectators: number;
  scoringMode: ScoringMode;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  seat: Seat | 'spectator' | 'system';
  name: string;
  text: string;
  textPl?: string;
  emote?: boolean;
  at: number;
}

export interface PlayView {
  contract: Contract;
  declarer: Seat;
  dummy: Seat;
  openingLeader: Seat;
  currentPlayer: Seat;
  currentTrick: PlayState['currentTrick'];
  tricks: Trick[];
  tricksWon: Record<Side, number>;
  status: PlayState['status'];
  claim?: PlayState['claim'];
  /** Seats that have accepted the pending claim. */
  claimAcceptedBy: Seat[];
  handCounts: Record<Seat, number>;
  myHand: Card[];
  dummyHand: Card[];
  /** The declarer's hand, sent only to a human dummy who plays the bot declarer's cards. */
  declarerHand: Card[];
  /** True when the viewer is dummy and controls the declaring side instead of a bot. */
  playingDeclarerHand: boolean;
  canControlDummy: boolean;
  controllable: boolean;
  /** True when this viewer may take back their most recent card. */
  canUndo: boolean;
  /** A pending proposal to take back the proposer's own last card. */
  undoRequest?: {
    by: Seat;
    /** Seats that have accepted the request. Silence accepts at the deadline. */
    acceptedBy: Seat[];
  };
  /** True when this viewer may accept or object to the pending takeback. */
  canRespondToUndo: boolean;
  legal: Card[];
}

export interface BoardView {
  index: number;
  boardNumber: number;
  dealer: Seat;
  vulnerability: Vulnerability;
  status: MatchState['boards'][number]['status'];
  auction: AuctionCall[];
  contract: Contract | null;
  play: PlayView | null;
  result: BoardResult | null;
  myHand: Card[];
  dummyHand: Card[];
  allHands?: Record<Seat, Card[]>;
}

export interface BoardPlaySummary {
  declarer: Seat;
  dummy: Seat;
  openingLeader: Seat;
  tricks: Trick[];
  currentTrick: PlayedCard[];
  tricksWon: Record<Side, number>;
  status: PlayState['status'];
  claim?: PlayState['claim'];
}

export interface BoardSummary {
  index: number;
  boardNumber: number;
  dealer: Seat;
  vulnerability: Vulnerability;
  status: MatchState['boards'][number]['status'];
  auction: AuctionCall[];
  contract: Contract | null;
  play?: BoardPlaySummary | null;
  result: BoardResult | null;
  allHands?: Record<Seat, Card[]>;
}

export interface GameView {
  matchId: string;
  mode: ScoringMode;
  status: MatchState['status'];
  currentBoardIndex: number;
  board: BoardView | null;
  boards: BoardSummary[];
  scores: Record<Side, number>;
  legs: Record<Side, number>;
  games: Record<Side, number>;
  winner: Side | 'tie' | null;
  boardsPlayed: number;
}

export interface RoomView {
  code: string;
  name: string;
  visibility: RoomVisibility;
  scoringMode: ScoringMode;
  botLevel: BotLevel;
  status: RoomStatus;
  hostName: string;
  seats: Record<Seat, SeatConfig>;
  spectators: number;
  chat: ChatMessage[];
  game: GameView | null;
  yourSeat: Seat | 'spectator' | null;
  selfKey: string;
  auctionDeadline: number | null;
  playDeadline: number | null;
  /** When a pending claim will be withdrawn if responders stay silent. */
  claimDeadline: number | null;
  /** When an unanswered takeback request is accepted automatically. */
  undoDeadline: number | null;
  /** Players who have asked to continue to the next board. */
  readySeats: Seat[];
  createdAt: number;
}

export interface Profile {
  id: string;
  username: string;
  displayName: string;
  avatarSeed: string;
  rating: number;
  gamesRated: number;
  createdAt?: string;
}

export interface LeaderboardEntry {
  id: string;
  username: string;
  displayName: string;
  rating: number;
  gamesRated: number;
  rank: number;
}

/** A public player profile. Every account is visible to every visitor. */
export interface PlayerEntry {
  id: string;
  username: string;
  displayName: string;
  avatarSeed: string;
  rating: number;
  gamesRated: number;
  online: boolean;
  /** Code of a public table, so the directory can link people to open games. */
  inRoom?: string | null;
  /** A private table is visible as a state, never by its code. */
  inPrivateRoom?: boolean;
}

export interface Achievement {
  code: string;
  name: string;
  namePl: string;
  description: string;
  descriptionPl: string;
  earnedAt?: string;
}

export interface GameHistoryEntry {
  id: string;
  mode: ScoringMode;
  scores: Record<Side, number>;
  winner: Side | 'tie' | null;
  playedAt: string;
  opponents: string[];
  ratingDelta?: number;
}

export interface CardHintView {
  card: Card;
  priority: number;
  explanation: string;
  explanationPl: string;
  rule: string;
  confidence: number;
}

export interface HintView {
  suggestions: BidSuggestion[];
  cards?: CardHintView[];
  message?: string;
}

export interface ServerError {
  code: string;
  message: string;
}

export interface ClientToServerEvents {
  'lobby:list': (callback: (rooms: RoomSummary[]) => void) => void;
  'room:create': (
    payload: {
      name: string;
      visibility: RoomVisibility;
      scoringMode: ScoringMode;
      botLevel: BotLevel;
      seats: Record<Seat, SeatKind>;
      solo?: boolean;
    },
    callback: (result: { ok: true; code: string } | { ok: false; error: string }) => void
  ) => void;
  'room:join': (
    payload: { code: string; spectator?: boolean },
    callback: (result: { ok: true; code: string } | { ok: false; error: string }) => void
  ) => void;
  'room:leave': () => void;
  'room:seat': (payload: { seat: Seat }, callback?: (result: { ok: boolean; error?: string }) => void) => void;
  'room:configure': (payload: { seat: Seat; kind: SeatKind; level?: BotLevel }, callback?: (result: { ok: boolean; error?: string }) => void) => void;
  'room:start': (callback?: (result: { ok: boolean; error?: string }) => void) => void;
  'room:rematch': (callback?: (result: { ok: boolean; error?: string }) => void) => void;
  'room:next': () => void;
  'auction:call': (payload: { call: Call }, callback?: (result: { ok: boolean; error?: string }) => void) => void;
  'play:card': (payload: { card: Card }, callback?: (result: { ok: boolean; error?: string }) => void) => void;
  'play:undo': (callback?: (result: { ok: boolean; error?: string }) => void) => void;
  'play:undo:respond': (payload: { accept: boolean }, callback?: (result: { ok: boolean; error?: string }) => void) => void;
  'play:claim': (payload: { tricks: number }, callback?: (result: { ok: boolean; error?: string }) => void) => void;
  'play:claim:respond': (payload: { accept: boolean }, callback?: (result: { ok: boolean; error?: string }) => void) => void;
  'play:concede': (callback?: (result: { ok: boolean; error?: string }) => void) => void;
  'chat:send': (payload: { text: string; emote?: boolean }) => void;
  'hint:request': (callback: (hint: HintView) => void) => void;
  'invite:send': (payload: { playerId: string; code: string }, callback?: (result: { ok: boolean; error?: string }) => void) => void;
  'profile:rename': (payload: { displayName: string }, callback?: (result: { ok: boolean; error?: string }) => void) => void;
  'presence:ping': () => void;
}

export interface ServerToClientEvents {
  'room:view': (view: RoomView) => void;
  'room:left': () => void;
  'room:list': (rooms: RoomSummary[]) => void;
  'room:error': (error: ServerError) => void;
  'chat:message': (message: ChatMessage) => void;
  'invite:received': (payload: { fromName: string; code: string; roomName: string }) => void;
  'presence:update': (payload: { players: PlayerEntry[] }) => void;
  'profile:update': (profile: Profile) => void;
  'achievement:earned': (achievement: Achievement) => void;
  'server:notice': (payload: { text: string; textPl: string }) => void;
}

export interface SocketData {
  playerKey: string;
  /** Stable per-browser guest key, kept alongside an account login for rejoin. */
  guestKey?: string;
  displayName: string;
  accountId?: string;
  profile?: Profile;
  roomCode?: string;
  seat?: Seat;
  spectator?: boolean;
}
