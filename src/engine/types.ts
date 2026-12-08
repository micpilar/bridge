export type Suit = 'C' | 'D' | 'H' | 'S';
export type Strain = Suit | 'NT';
export type Rank = number; // 2..14, 14 = ace
export type Seat = 'N' | 'E' | 'S' | 'W';
export type Side = 'NS' | 'EW';
export type Vulnerability = 'none' | 'NS' | 'EW' | 'both';
export type ScoringMode = 'chicago' | 'rubber' | 'single';
export type BotLevel = 'friendly' | 'club' | 'expert';

export interface Card {
  suit: Suit;
  rank: Rank;
}

export interface BidCall {
  type: 'bid';
  level: number; // 1..7
  strain: Strain;
}

export interface SpecialCall {
  type: 'pass' | 'double' | 'redouble';
}

export type Call = BidCall | SpecialCall;

export interface AuctionCall {
  seat: Seat;
  call: Call;
  alert?: boolean;
  explanation?: string;
  explanationPl?: string;
}

export interface AuctionState {
  dealer: Seat;
  vulnerability: Vulnerability;
  calls: AuctionCall[];
}

export interface Contract {
  level: number;
  strain: Strain;
  declarer: Seat;
  doubled: 0 | 1 | 2; // 0 none, 1 doubled, 2 redoubled
}

export interface PlayedCard {
  seat: Seat;
  card: Card;
}

export interface Trick {
  leader: Seat;
  cards: PlayedCard[];
  winner?: Seat;
}

export interface PlayState {
  contract: Contract;
  hands: Record<Seat, Card[]>;
  declarer: Seat;
  dummy: Seat;
  openingLeader: Seat;
  currentPlayer: Seat;
  currentTrick: PlayedCard[];
  tricks: Trick[];
  tricksWon: Record<Side, number>;
  status: 'playing' | 'claim' | 'complete';
  claim?: {
    by: Seat;
    tricks: number;
    accepted: boolean;
    reason?: string;
  };
}

export interface Deal {
  boardNumber: number;
  dealer: Seat;
  vulnerability: Vulnerability;
  hands: Record<Seat, Card[]>;
}

export interface ScoreLine {
  label: string;
  labelPl: string;
  points: number;
}

export interface BoardResult {
  contract: Contract | null;
  tricksTaken: number;
  made: boolean;
  score: number;
  scoringSide: Side | null;
  breakdown: ScoreLine[];
  passedOut?: boolean;
}

export interface BoardState {
  index: number;
  deal: Deal;
  auction: AuctionState;
  play: PlayState | null;
  result: BoardResult | null;
  status: 'auction' | 'play' | 'scored';
}

export interface MatchState {
  id: string;
  mode: ScoringMode;
  boards: BoardState[];
  currentBoardIndex: number;
  scores: Record<Side, number>;
  legs: Record<Side, number>;
  games: Record<Side, number>;
  dealer: Seat;
  vulnerability: Vulnerability;
  status: 'playing' | 'finished';
  winner: Side | 'tie' | null;
  startedAt: number;
  finishedAt?: number;
  /** For Chicago, the vulnerability schedule is fixed. */
  chicagoVulnerabilities?: Vulnerability[];
}

export interface HandFeatures {
  hcp: number;
  controls: number;
  shape: Record<Suit, number>;
  lengths: { S: number; H: number; D: number; C: number };
  longest: Suit[];
  balanced: boolean;
  semibalanced: boolean;
  shortness: Suit[];
  honors: Record<Suit, number>;
  stoppers: Partial<Record<Suit, boolean>>;
  hasVoid: boolean;
  singleton: boolean;
}

export const SEATS: Seat[] = ['N', 'E', 'S', 'W'];
export const SUITS: Suit[] = ['S', 'H', 'D', 'C'];
export const STRAINS: Strain[] = ['C', 'D', 'H', 'S', 'NT'];
export const SIDES: Side[] = ['NS', 'EW'];
export const RANK_NAMES: Record<number, string> = {
  14: 'A',
  13: 'K',
  12: 'Q',
  11: 'J',
  10: '10',
  9: '9',
  8: '8',
  7: '7',
  6: '6',
  5: '5',
  4: '4',
  3: '3',
  2: '2'
};

export const SUIT_SYMBOLS: Record<Suit, string> = {
  S: '♠',
  H: '♥',
  D: '♦',
  C: '♣'
};

export const STRAIN_NAMES: Record<Strain, string> = {
  C: 'Clubs',
  D: 'Diamonds',
  H: 'Hearts',
  S: 'Spades',
  NT: 'No Trump'
};

export const STRAIN_NAMES_PL: Record<Strain, string> = {
  C: 'Trefl',
  D: 'Karo',
  H: 'Kier',
  S: 'Pik',
  NT: 'Bez atu'
};
