import type { Card, Contract, Deal, Seat } from '../engine/types';
import { SEATS } from '../engine/types';
import { sideOf } from '../engine/cards';
import { applyPlay, createPlayState, legalCards } from '../engine/play';
import { chooseCard } from '../bots/play';
import type { BoardSummary } from './protocol';

export type AnalysisVerdict = 'blunder' | 'mistake';

export interface PlayAnalysisItem {
  boardIndex: number;
  boardNumber: number;
  trick: number;
  seat: Seat;
  card: Card;
  bestCard: Card;
  verdict: AnalysisVerdict;
  tricksLost: number;
}

export interface AnalysisSeatCounts {
  blunders: number;
  mistakes: number;
  tricksLost: number;
  cardsReviewed: number;
}

export interface BoardAnalysis {
  boardIndex: number;
  boardNumber: number;
  contract: Contract | null;
  items: PlayAnalysisItem[];
  seats: Record<Seat, AnalysisSeatCounts>;
}

export interface MatchAnalysis {
  boards: BoardAnalysis[];
  seats: Record<Seat, AnalysisSeatCounts>;
  cardsReviewed: number;
}

function emptyCounts(): AnalysisSeatCounts {
  return { blunders: 0, mistakes: 0, tricksLost: 0, cardsReviewed: 0 };
}

function emptySeats(): Record<Seat, AnalysisSeatCounts> {
  return {
    N: emptyCounts(),
    E: emptyCounts(),
    S: emptyCounts(),
    W: emptyCounts()
  };
}

function cardKey(card: Card): string {
  return `${card.suit}${card.rank}`;
}

/**
 * Play a card, then finish the deal with the same deterministic heuristic the
 * bots use. The result is the number of tricks the card's side would win from
 * this moment on. Comparing that number for every legal card gives a cheap,
 * consistent review of the actual choice.
 */
function rolloutTricks(state: ReturnType<typeof createPlayState>, seat: Seat, card: Card): number {
  let next = applyPlay(state, seat, card);
  let guard = 0;
  while (next.status === 'playing' && guard < 60) {
    const currentSeat = next.currentPlayer;
    const reply = chooseCard(next, currentSeat, { level: 'club' });
    next = applyPlay(next, currentSeat, reply);
    guard += 1;
  }
  return next.tricksWon[sideOf(seat)];
}

function reviewCard(
  state: ReturnType<typeof createPlayState>,
  seat: Seat,
  card: Card
): Omit<PlayAnalysisItem, 'boardIndex' | 'boardNumber' | 'trick'> | null {
  const legal = legalCards(state, seat);
  if (legal.length <= 1) return null;
  const actualKey = cardKey(card);
  if (!legal.some((candidate) => cardKey(candidate) === actualKey)) return null;

  let bestCard = legal[0]!;
  let bestValue = -Infinity;
  let actualValue = 0;
  for (const candidate of legal) {
    const value = rolloutTricks(state, seat, candidate);
    if (value > bestValue) {
      bestValue = value;
      bestCard = candidate;
    }
    if (cardKey(candidate) === actualKey) actualValue = value;
  }

  const tricksLost = bestValue - actualValue;
  if (tricksLost <= 0) return null;
  return {
    seat,
    card,
    bestCard,
    verdict: tricksLost >= 2 ? 'blunder' : 'mistake',
    tricksLost
  };
}

function analyseBoard(board: BoardSummary): BoardAnalysis {
  const seats = emptySeats();
  const analysis: BoardAnalysis = {
    boardIndex: board.index,
    boardNumber: board.boardNumber,
    contract: board.contract,
    items: [],
    seats
  };
  if (!board.contract || !board.allHands || !board.play || board.play.tricks.length === 0) {
    return analysis;
  }

  const deal: Deal = {
    boardNumber: board.boardNumber,
    dealer: board.dealer,
    vulnerability: board.vulnerability,
    hands: {
      N: [...board.allHands.N],
      E: [...board.allHands.E],
      S: [...board.allHands.S],
      W: [...board.allHands.W]
    }
  };
  let state = createPlayState(deal, board.contract);

  for (const trick of board.play.tricks) {
    for (const played of trick.cards) {
      if (state.status !== 'playing' || state.currentPlayer !== played.seat) {
        return analysis;
      }
      const trickNumber = state.tricks.length + 1;
      const reviewed = reviewCard(state, played.seat, played.card);
      if (reviewed) {
        analysis.items.push({
          boardIndex: board.index,
          boardNumber: board.boardNumber,
          trick: trickNumber,
          ...reviewed
        });
        const counts = seats[played.seat];
        counts.tricksLost += reviewed.tricksLost;
        if (reviewed.verdict === 'blunder') counts.blunders += 1;
        else counts.mistakes += 1;
      }
      if (legalCards(state, played.seat).length > 1) {
        seats[played.seat].cardsReviewed += 1;
      }
      state = applyPlay(state, played.seat, played.card);
    }
  }

  return analysis;
}

/**
 * Review every card that was actually played. It is deliberately independent
 * of the result: a card can be a blunder even when the contract still makes,
 * and a lucky card is not praised just because the score was good.
 */
export function analyseMatch(boards: BoardSummary[]): MatchAnalysis {
  const reviewed = boards.map(analyseBoard);
  const seats = emptySeats();
  for (const board of reviewed) {
    for (const seat of SEATS) {
      const source = board.seats[seat];
      const target = seats[seat];
      target.blunders += source.blunders;
      target.mistakes += source.mistakes;
      target.tricksLost += source.tricksLost;
      target.cardsReviewed += source.cardsReviewed;
    }
  }
  return {
    boards: reviewed,
    seats,
    cardsReviewed: SEATS.reduce((total, seat) => total + seats[seat].cardsReviewed, 0)
  };
}
