import type {
  AuctionCall,
  BoardResult,
  BoardState,
  Call,
  Card,
  Contract,
  MatchState,
  ScoringMode,
  Seat,
  Side,
  Vulnerability
} from './types';
import {
  applyCallForSeat,
  auctionComplete,
  createAuction,
  getContract,
  isPassedOut
} from './auction';
import {
  boardDealer,
  createDeal,
  defaultRng,
  nextSeat,
  vulnerabilityForChicago,
  vulnerabilityForRubber,
  type Rng
} from './cards';
import {
  acceptClaim,
  applyPlay,
  claimTricks,
  createPlayState,
  declarerSide,
  concede,
  playComplete,
  rejectClaim
} from './play';
import {
  chicagoApply,
  createChicagoScoreState,
  createRubberScoreState,
  duplicateScore,
  rubberApply,
  type DealScore
} from './scoring';

export interface MatchOptions {
  mode: ScoringMode;
  startDealer?: Seat;
  rng?: Rng;
  matchId?: string;
}

export interface MatchSummary {
  mode: ScoringMode;
  status: MatchState['status'];
  scores: Record<Side, number>;
  legs: Record<Side, number>;
  games: Record<Side, number>;
  winner: MatchState['winner'];
  currentBoardIndex: number;
  boardsPlayed: number;
}

export function makeMatchId(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `match-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function createBoard(
  index: number,
  dealer: Seat,
  vulnerability: Vulnerability,
  rng: Rng = defaultRng()
): BoardState {
  const deal = createDeal(index + 1, dealer, vulnerability, rng);
  return {
    index,
    deal,
    auction: createAuction(dealer, vulnerability),
    play: null,
    result: null,
    status: 'auction'
  };
}

export function createMatch(options: MatchOptions): MatchState {
  const mode = options.mode;
  const startDealer = options.startDealer ?? 'N';
  const rng = options.rng ?? defaultRng();
  const base: MatchState = {
    id: options.matchId ?? makeMatchId(),
    mode,
    boards: [],
    currentBoardIndex: 0,
    scores: { NS: 0, EW: 0 },
    legs: { NS: 0, EW: 0 },
    games: { NS: 0, EW: 0 },
    dealer: startDealer,
    vulnerability: 'none',
    status: 'playing',
    winner: null,
    startedAt: Date.now()
  };

  if (mode === 'chicago') {
    const boards: BoardState[] = [];
    for (let i = 0; i < 4; i++) {
      const dealer = boardDealer(startDealer, i);
      const vul = vulnerabilityForChicago(i, startDealer);
      boards.push(createBoard(i, dealer, vul, rng));
    }
    return {
      ...base,
      boards,
      dealer: startDealer,
      vulnerability: boards[0]!.deal.vulnerability
    };
  }

  if (mode === 'rubber') {
    const board = createBoard(0, startDealer, 'none', rng);
    return {
      ...base,
      boards: [board],
      dealer: startDealer,
      vulnerability: 'none'
    };
  }

  const board = createBoard(0, startDealer, 'none', rng);
  return {
    ...base,
    boards: [board],
    dealer: startDealer,
    vulnerability: 'none'
  };
}

export function currentBoard(match: MatchState): BoardState | null {
  return match.boards[match.currentBoardIndex] ?? null;
}

export function applyAuctionCall(
  match: MatchState,
  seat: Seat,
  call: Call,
  meta: Pick<AuctionCall, 'alert' | 'explanation' | 'explanationPl'> = {}
): MatchState {
  const board = currentBoard(match);
  if (!board) throw new Error('No active board');
  if (board.status !== 'auction') throw new Error('Board is not in auction');
  const auction = applyCallForSeat(board.auction, seat, call, meta);
  const updatedBoard: BoardState = { ...board, auction };
  if (!auctionComplete(auction)) {
    return replaceBoard(match, updatedBoard);
  }
  if (isPassedOut(auction)) {
    return handlePassedOut(match, updatedBoard);
  }
  const contract = getContract(auction);
  if (!contract) return replaceBoard(match, updatedBoard);
  const play = createPlayState(board.deal, contract);
  return replaceBoard(match, {
    ...updatedBoard,
    status: 'play',
    play
  });
}

function handlePassedOut(match: MatchState, board: BoardState): MatchState {
  // A passed-out deal is not scored and the same dealer redeals.
  const rng = defaultRng();
  const fresh = createBoard(board.index, board.deal.dealer, board.deal.vulnerability, rng);
  const boards = [...match.boards];
  boards[match.currentBoardIndex] = fresh;
  return {
    ...match,
    boards
  };
}

export function applyCardPlay(match: MatchState, seat: Seat, card: Card): MatchState {
  const board = currentBoard(match);
  if (!board || !board.play) throw new Error('No active play');
  if (board.play.status !== 'playing') throw new Error('Play is not active');
  const play = applyPlay(board.play, seat, card);
  if (!playComplete(play)) {
    return replaceBoard(match, { ...board, play });
  }
  return scoreCompletedBoard(match, { ...board, play }, play.declarer);
}

export function applyClaim(match: MatchState, by: Seat, tricks: number, accepted: boolean): MatchState {
  return resolveClaim(proposeClaim(match, by, tricks), accepted);
}

/**
 * Put a claim on the table without scoring it. The claim stays pending until
 * every other player accepts or one player rejects it.
 */
export function proposeClaim(match: MatchState, by: Seat, tricks: number): MatchState {
  const board = currentBoard(match);
  if (!board || !board.play) throw new Error('No active play');
  const play = claimTricks(board.play, by, tricks, false);
  return replaceBoard(match, { ...board, play });
}

/**
 * Finish a pending claim after all players accepted, or resume play after a
 * rejection. Accepting awards the claimed tricks to the claiming side and
 * the unclaimed remainder to the other side.
 */
export function resolveClaim(match: MatchState, accepted: boolean): MatchState {
  const board = currentBoard(match);
  if (!board || !board.play) throw new Error('No active play');
  if (!board.play.claim || board.play.claim.accepted) throw new Error('No pending claim');
  if (!accepted) {
    return replaceBoard(match, { ...board, play: rejectClaim(board.play) });
  }
  const play = acceptClaim(board.play);
  return scoreCompletedBoard(match, { ...board, play }, play.declarer);
}

export function applyConcede(match: MatchState, by: Seat): MatchState {
  const board = currentBoard(match);
  if (!board || !board.play) throw new Error('No active play');
  const play = concede(board.play, by);
  return scoreCompletedBoard(match, { ...board, play }, play.declarer);
}

function scoreCompletedBoard(match: MatchState, board: BoardState, _declarer: Seat): MatchState {
  const play = board.play;
  if (!play) throw new Error('Missing play');
  const contract = play.contract;
  const declarerTricks = play.tricksWon[declarerSide(play)];
  const score = duplicateScore(contract, declarerTricks, board.deal.vulnerability);
  const result: BoardResult = {
    contract,
    tricksTaken: declarerTricks,
    made: score.made,
    score: score.declarerScore,
    scoringSide: score.scoringSide,
    breakdown: score.lines,
    passedOut: false
  };
  const scoredBoard: BoardState = { ...board, play, result, status: 'scored' };
  const boards = [...match.boards];
  boards[match.currentBoardIndex] = scoredBoard;

  if (match.mode === 'single') {
    const declarerSideValue = score.scoringSide;
    const otherSide = declarerSideValue === 'NS' ? 'EW' : 'NS';
    const scores = { NS: 0, EW: 0 } as Record<Side, number>;
    if (score.declarerScore >= 0) scores[declarerSideValue] = score.declarerScore;
    else scores[otherSide] = Math.abs(score.declarerScore);
    return {
      ...match,
      boards,
      scores,
      status: 'finished',
      winner: scores.NS === scores.EW ? 'tie' : scores.NS > scores.EW ? 'NS' : 'EW',
      finishedAt: Date.now()
    };
  }

  if (match.mode === 'chicago') {
    const chicago = chicagoApply(
      {
        legs: match.legs,
        games: match.games,
        totals: match.scores,
        gameCompleted: null,
        finalDealGain: { NS: 0, EW: 0 }
      },
      score,
      board.deal.vulnerability,
      board.index,
      board.index === 3
    );
    const next: MatchState = {
      ...match,
      boards,
      scores: chicago.totals,
      legs: chicago.legs,
      games: chicago.games,
      status: board.index === 3 ? 'finished' : 'playing',
      winner: board.index === 3 ? winnerFromScores(chicago.totals) : null,
      finishedAt: board.index === 3 ? Date.now() : undefined
    };
    return next;
  }

  const rubber = rubberApply(
    {
      legs: match.legs,
      games: match.games,
      totals: match.scores,
      gameCompleted: null,
      rubberComplete: false,
      winner: null
    },
    score,
    board.deal.vulnerability
  );
  return {
    ...match,
    boards,
    scores: rubber.totals,
    legs: rubber.legs,
    games: rubber.games,
    status: rubber.rubberComplete ? 'finished' : 'playing',
    winner: rubber.winner,
    finishedAt: rubber.rubberComplete ? Date.now() : undefined
  };
}

export function winnerFromScores(scores: Record<Side, number>): Side | 'tie' {
  if (scores.NS === scores.EW) return 'tie';
  return scores.NS > scores.EW ? 'NS' : 'EW';
}

export function advanceMatch(match: MatchState, rng: Rng = defaultRng()): MatchState {
  if (match.status === 'finished') return match;
  const board = currentBoard(match);
  if (!board || board.status !== 'scored') return match;

  if (match.mode === 'chicago') {
    if (board.index >= 3) {
      return {
        ...match,
        status: 'finished',
        winner: winnerFromScores(match.scores),
        finishedAt: Date.now()
      };
    }
    const nextIndex = match.currentBoardIndex + 1;
    const nextBoard = match.boards[nextIndex]!;
    return {
      ...match,
      currentBoardIndex: nextIndex,
      dealer: nextBoard.deal.dealer,
      vulnerability: nextBoard.deal.vulnerability
    };
  }

  if (match.mode === 'rubber') {
    const dealer = nextSeat(board.deal.dealer);
    const vulnerability = vulnerabilityForRubber(match.games);
    const newBoard = createBoard(match.boards.length, dealer, vulnerability, rng);
    return {
      ...match,
      boards: [...match.boards, newBoard],
      currentBoardIndex: match.boards.length,
      dealer,
      vulnerability
    };
  }

  return match;
}

function replaceBoard(match: MatchState, board: BoardState): MatchState {
  const boards = [...match.boards];
  boards[match.currentBoardIndex] = board;
  return {
    ...match,
    boards,
    dealer: board.deal.dealer,
    vulnerability: board.deal.vulnerability
  };
}

export function matchSummary(match: MatchState): MatchSummary {
  return {
    mode: match.mode,
    status: match.status,
    scores: match.scores,
    legs: match.legs,
    games: match.games,
    winner: match.winner,
    currentBoardIndex: match.currentBoardIndex,
    boardsPlayed: match.boards.filter((board) => board.status === 'scored').length
  };
}

export function scoreBoardForDisplay(score: DealScore): string {
  if (!score.contract) return '0';
  return score.declarerScore > 0 ? `+${score.declarerScore}` : String(score.declarerScore);
}

export function isRatedMatch(match: MatchState): boolean {
  return (
    (match.mode === 'chicago' || match.mode === 'rubber') &&
    match.status === 'finished' &&
    match.boards.some((board) => board.status === 'scored')
  );
}

export function contractOfBoard(board: BoardState): Contract | null {
  return board.play?.contract ?? null;
}

export function boardVulnerability(board: BoardState): Vulnerability {
  return board.deal.vulnerability;
}

export function boardDealerFor(board: BoardState): Seat {
  return board.deal.dealer;
}

export function dummyFor(board: BoardState): Seat | null {
  return board.play?.dummy ?? null;
}

export function currentPlayerFor(board: BoardState): Seat | null {
  return board.play?.currentPlayer ?? null;
}

export function currentTrickFor(board: BoardState) {
  return board.play?.currentTrick ?? [];
}

export function lastBoardResult(match: MatchState): BoardResult | null {
  const board = currentBoard(match);
  return board?.result ?? null;
}

export function sideScore(match: MatchState, side: Side): number {
  return match.scores[side];
}

export function matchWinnerLabel(match: MatchState): string {
  if (match.winner === 'tie') return 'Tie';
  return match.winner ?? '—';
}

export function cloneMatch(match: MatchState): MatchState {
  return {
    ...match,
    boards: match.boards.map((board) => ({
      ...board,
      deal: {
        ...board.deal,
        hands: {
          N: [...board.deal.hands.N],
          E: [...board.deal.hands.E],
          S: [...board.deal.hands.S],
          W: [...board.deal.hands.W]
        }
      },
      auction: { ...board.auction, calls: [...board.auction.calls] },
      play: board.play
        ? {
            ...board.play,
            hands: {
              N: [...board.play.hands.N],
              E: [...board.play.hands.E],
              S: [...board.play.hands.S],
              W: [...board.play.hands.W]
            },
            currentTrick: [...board.play.currentTrick],
            tricks: board.play.tricks.map((trick) => ({ ...trick, cards: [...trick.cards] })),
            tricksWon: { ...board.play.tricksWon }
          }
        : null
    })),
    scores: { ...match.scores },
    legs: { ...match.legs },
    games: { ...match.games }
  };
}
