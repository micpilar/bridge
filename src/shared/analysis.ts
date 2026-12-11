import { Dds, loadDds, type DealPbn } from 'bridge-dds';
import type { Card, Contract, Deal, PlayState, Seat, Suit } from '../engine/types';
import { SEATS } from '../engine/types';
import { sideOf } from '../engine/cards';
import { applyPlay, createPlayState, legalCards } from '../engine/play';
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

const SUIT_INDEX: Record<Suit, number> = { S: 0, H: 1, D: 2, C: 3 };
const DDS_SUITS: Suit[] = ['S', 'H', 'D', 'C'];
const SUIT_ORDER: Suit[] = ['S', 'H', 'D', 'C'];
const SEAT_INDEX: Record<Seat, number> = { N: 0, E: 1, S: 2, W: 3 };
const RANK_CHARS: Record<number, string> = {
  10: 'T',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A'
};

let ddsPromise: Promise<Dds> | null = null;

function getDds(): Promise<Dds> {
  if (!ddsPromise) {
    ddsPromise = loadDds()
      .then((module) => new Dds(module))
      .catch((error) => {
        ddsPromise = null;
        throw error;
      });
  }
  return ddsPromise;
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

function rankChar(rank: number): string {
  return RANK_CHARS[rank] ?? String(rank);
}

function trumpIndex(contract: Contract): number {
  return contract.strain === 'NT' ? 4 : SUIT_INDEX[contract.strain];
}

function handPbn(hand: Card[]): string {
  return SUIT_ORDER.map((suit) => {
    const ranks = hand
      .filter((card) => card.suit === suit)
      .sort((a, b) => b.rank - a.rank)
      .map((card) => rankChar(card.rank))
      .join('');
    return ranks || '-';
  }).join('.');
}

function remainCardsPbn(hands: Record<Seat, Card[]>): string {
  return `N:${SEATS.map((seat) => handPbn(hands[seat])).join(' ')}`;
}

function dealPbn(state: PlayState): DealPbn {
  const leader = state.currentTrick[0]?.seat ?? state.currentPlayer;
  return {
    trump: trumpIndex(state.contract),
    first: SEAT_INDEX[leader],
    currentTrickSuit: state.currentTrick.map((entry) => SUIT_INDEX[entry.card.suit]),
    currentTrickRank: state.currentTrick.map((entry) => entry.card.rank),
    remainCards: remainCardsPbn(state.hands)
  };
}

function boardDeal(board: BoardSummary): Deal | null {
  if (!board.allHands) return null;
  return {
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
}

function playedCardLabel(card: Card): string {
  return `${card.suit}${rankChar(card.rank)}`;
}

function pushItem(analysis: BoardAnalysis, item: PlayAnalysisItem): void {
  analysis.items.push(item);
  const counts = analysis.seats[item.seat];
  counts.tricksLost += item.tricksLost;
  if (item.verdict === 'blunder') counts.blunders += 1;
  else counts.mistakes += 1;
}

/**
 * Find the double-dummy best card for a position where the recorded card was
 * sub-optimal. `fallbackLost` is the exact loss reported by AnalysePlay; the
 * solver is only used to name the card that would have kept those tricks.
 */
function bestCardFor(
  dds: Dds,
  state: PlayState,
  actual: Card,
  fallbackLost: number
): { card: Card; lost: number } | null {
  let result;
  try {
    result = dds.SolveBoardPBN(dealPbn(state), -1, 3, 1);
  } catch {
    return null;
  }
  if (result.cards <= 0) return null;

  const actualSuit = SUIT_INDEX[actual.suit];
  let actualScore: number | null = null;
  for (let i = 0; i < result.cards; i++) {
    if (result.suit[i] !== actualSuit) continue;
    if (result.rank[i] === actual.rank || (result.equals[i]! & (1 << actual.rank)) !== 0) {
      actualScore = result.score[i]!;
      break;
    }
  }

  let bestIndex = 0;
  for (let i = 1; i < result.cards; i++) {
    if (result.score[i]! > result.score[bestIndex]!) bestIndex = i;
  }
  const bestSuit = DDS_SUITS[result.suit[bestIndex]!];
  if (!bestSuit) return null;
  const lost = actualScore === null ? fallbackLost : result.score[bestIndex]! - actualScore;
  if (lost <= 0) return null;
  return {
    card: { suit: bestSuit, rank: result.rank[bestIndex]! },
    lost
  };
}

async function analyseBoard(dds: Dds, board: BoardSummary): Promise<BoardAnalysis> {
  const seats = emptySeats();
  const analysis: BoardAnalysis = {
    boardIndex: board.index,
    boardNumber: board.boardNumber,
    contract: board.contract,
    items: [],
    seats
  };
  if (!board.contract || !board.play || board.play.tricks.length === 0) return analysis;
  const deal = boardDeal(board);
  if (!deal) return analysis;

  const contract = board.contract;
  const trace = board.play.tricks
    .flatMap((trick) => trick.cards.map((entry) => playedCardLabel(entry.card)))
    .join('');

  let solved;
  try {
    solved = dds.AnalysePlayPBN(
      {
        trump: trumpIndex(contract),
        first: SEAT_INDEX[board.play.openingLeader],
        currentTrickSuit: [],
        currentTrickRank: [],
        remainCards: remainCardsPbn(deal.hands)
      },
      { cards: trace }
    );
  } catch {
    return analysis;
  }

  const declarerSide = sideOf(board.play.declarer);
  let state = createPlayState(deal, contract);
  let cardIndex = 0;

  for (const trick of board.play.tricks) {
    for (const played of trick.cards) {
      if (state.status !== 'playing' || state.currentPlayer !== played.seat) return analysis;
      const legal = legalCards(state, played.seat);
      const trickNumber = state.tricks.length + 1;

      if (legal.length > 1) {
        seats[played.seat].cardsReviewed += 1;
        const before = solved.tricks[cardIndex];
        const after = solved.tricks[cardIndex + 1];
        if (before !== undefined && after !== undefined) {
          const lost = sideOf(played.seat) === declarerSide ? before - after : after - before;
          if (lost > 0) {
            const best = bestCardFor(dds, state, played.card, lost);
            if (best) {
              pushItem(analysis, {
                boardIndex: board.index,
                boardNumber: board.boardNumber,
                trick: trickNumber,
                seat: played.seat,
                card: played.card,
                bestCard: best.card,
                verdict: best.lost >= 2 ? 'blunder' : 'mistake',
                tricksLost: best.lost
              });
            }
          }
        }
      }

      state = applyPlay(state, played.seat, played.card);
      cardIndex += 1;
    }
  }

  return analysis;
}

/**
 * Review a finished match with a double-dummy solver. DDS reports the exact
 * number of tricks each side can win after every recorded card, so a verdict
 * only appears when the played card genuinely costs at least one trick.
 * Equivalent touching cards have identical scores and are never paired.
 */
export async function analyseMatch(boards: BoardSummary[]): Promise<MatchAnalysis> {
  const dds = await getDds();
  const reviewed: BoardAnalysis[] = [];
  for (const board of boards) {
    try {
      reviewed.push(await analyseBoard(dds, board));
    } catch {
      reviewed.push({
        boardIndex: board.index,
        boardNumber: board.boardNumber,
        contract: board.contract,
        items: [],
        seats: emptySeats()
      });
    }
  }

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
