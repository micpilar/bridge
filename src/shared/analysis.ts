import { Dds, loadDds, type DealPbn } from 'bridge-dds';
import type { Card, Contract, Deal, PlayedCard, PlayState, Seat, Suit, Trick } from '../engine/types';
import { RANK_NAMES, SEATS, SUIT_SYMBOLS } from '../engine/types';
import { partnerOf, sideOf } from '../engine/cards';
import { applyPlay, createPlayState, legalCards } from '../engine/play';
import type { BoardSummary } from './protocol';

export type AnalysisVerdict = 'blunder' | 'mistake';

export interface PlayAnalysisReason {
  en: string;
  pl: string;
}

export interface PlayAnalysisItem {
  boardIndex: number;
  boardNumber: number;
  trick: number;
  seat: Seat;
  card: Card;
  bestCard: Card;
  verdict: AnalysisVerdict;
  tricksLost: number;
  reason: PlayAnalysisReason;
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

function cardText(card: Card): string {
  return `${RANK_NAMES[card.rank]}${SUIT_SYMBOLS[card.suit]}`;
}

function trumpOf(state: PlayState): Suit | null {
  return state.contract.strain === 'NT' ? null : state.contract.strain;
}

interface TrickOutcome {
  winner: Seat;
  winnerCard: Card;
  actorSideWon: boolean;
  actorWon: boolean;
}

function cardBeats(card: Card, current: Card, ledSuit: Suit, trump: Suit | null): boolean {
  const cardTrump = trump !== null && card.suit === trump;
  const currentTrump = trump !== null && current.suit === trump;
  if (cardTrump) return !currentTrump || card.rank > current.rank;
  if (currentTrump) return false;
  return card.suit === ledSuit && (current.suit !== ledSuit || card.rank > current.rank);
}

function winningEntry(cards: PlayedCard[], trump: Suit | null): PlayedCard | null {
  if (cards.length === 0) return null;
  const ledSuit = cards[0]!.card.suit;
  let best = cards[0]!;
  for (const entry of cards.slice(1)) {
    if (cardBeats(entry.card, best.card, ledSuit, trump)) best = entry;
  }
  return best;
}

/** True when no higher card of the same suit is still in any hand or in the trick. */
function isHighestRemaining(card: Card, state: PlayState): boolean {
  const cards = [
    ...SEATS.flatMap((seat) => state.hands[seat]),
    ...state.currentTrick.map((entry) => entry.card)
  ];
  return !cards.some((other) => other.suit === card.suit && other.rank > card.rank);
}

function completedTrickOutcome(previous: PlayState, current: PlayState, actor: Seat): TrickOutcome | null {
  if (current.tricks.length <= previous.tricks.length) return null;
  const completed = current.tricks[current.tricks.length - 1]!;
  if (!completed.winner) return null;
  const winnerCard = completed.cards.find((entry) => entry.seat === completed.winner)?.card;
  if (!winnerCard) return null;
  return {
    winner: completed.winner,
    winnerCard,
    actorSideWon: sideOf(completed.winner) === sideOf(actor),
    actorWon: completed.winner === actor
  };
}

/** Finish the current trick exactly as it was recorded in the match. */
function recordedTrickOutcome(state: PlayState, cards: PlayedCard[]): TrickOutcome | null {
  const actor = state.currentPlayer;
  let current = state;
  for (const entry of cards) {
    if (current.status !== 'playing' || current.currentPlayer !== entry.seat) return null;
    try {
      current = applyPlay(current, entry.seat, entry.card);
    } catch {
      return null;
    }
  }
  return completedTrickOutcome(state, current, actor);
}

/**
 * Finish the current trick with double-dummy best play after one candidate
 * card. This gives concrete language for the review: who wins the trick, and
 * with which card, under the same perfect-information assumptions as the
 * verdict itself.
 */
function simulateTrick(dds: Dds, state: PlayState, card: Card): TrickOutcome | null {
  const actor = state.currentPlayer;
  let current: PlayState;
  try {
    current = applyPlay(state, actor, card);
  } catch {
    return null;
  }

  let guard = 0;
  while (current.currentTrick.length > 0 && guard < 3) {
    let result;
    try {
      result = dds.SolveBoardPBN(dealPbn(current), -1, 3, 1);
    } catch {
      return null;
    }
    if (result.cards <= 0) return null;
    let bestIndex = 0;
    for (let i = 1; i < result.cards; i++) {
      if (result.score[i]! > result.score[bestIndex]!) bestIndex = i;
    }
    const suit = DDS_SUITS[result.suit[bestIndex]!];
    if (!suit) return null;
    const followUp: Card = { suit, rank: result.rank[bestIndex]! };
    try {
      current = applyPlay(current, current.currentPlayer, followUp);
    } catch {
      return null;
    }
    guard += 1;
  }

  return completedTrickOutcome(state, current, actor);
}

function trickWord(count: number): string {
  return count === 1 ? 'trick' : 'tricks';
}

function trickWordPl(count: number): string {
  if (count === 1) return 'lewę';
  if (count >= 2 && count <= 4) return 'lewy';
  return 'lew';
}

function discardReason(state: PlayState, seat: Seat, best: Card, actual: Card): PlayAnalysisReason {
  if (best.suit === actual.suit && best.rank < actual.rank) {
    return {
      en: `The ${cardText(best)} is the cheaper discard; it keeps the ${cardText(actual)} in your hand for a later trick.`,
      pl: `${cardText(best)} to tańszy zrzut; zachowuje ${cardText(actual)} w ręce na późniejszą lewę.`
    };
  }

  const hand = state.hands[seat];
  const bestLength = hand.filter((card) => card.suit === best.suit).length;
  const actualLength = hand.filter((card) => card.suit === actual.suit).length;
  const bestHonors = hand.filter((card) => card.suit === best.suit && card.rank >= 11).length;
  const actualHonors = hand.filter((card) => card.suit === actual.suit && card.rank >= 11).length;

  if (bestLength < actualLength) {
    return {
      en: `The ${cardText(best)} discards from your shorter ${SUIT_SYMBOLS[best.suit]} suit; the ${cardText(actual)} shortens your longer ${SUIT_SYMBOLS[actual.suit]} suit.`,
      pl: `${cardText(best)} zrzuca z krótszego koloru ${SUIT_SYMBOLS[best.suit]}; ${cardText(actual)} skraca dłuższy kolor ${SUIT_SYMBOLS[actual.suit]}.`
    };
  }
  if (actualLength < bestLength) {
    return {
      en: `The ${cardText(best)} keeps your ${SUIT_SYMBOLS[actual.suit]} length; the ${cardText(actual)} removes a card from that shorter suit.`,
      pl: `${cardText(best)} zachowuje długość koloru ${SUIT_SYMBOLS[actual.suit]}; ${cardText(actual)} usuwa kartę z tego krótszego koloru.`
    };
  }
  if (actualHonors > bestHonors) {
    return {
      en: `The ${cardText(best)} discards from ${SUIT_SYMBOLS[best.suit]} and keeps your honors in ${SUIT_SYMBOLS[actual.suit]}; the ${cardText(actual)} breaks up that suit.`,
      pl: `${cardText(best)} zrzuca z koloru ${SUIT_SYMBOLS[best.suit]} i zachowuje honory w ${SUIT_SYMBOLS[actual.suit]}; ${cardText(actual)} psuje ten kolor.`
    };
  }
  return {
    en: `The ${cardText(best)} is the safer discard; the ${cardText(actual)} gives up a card that still has a job later.`,
    pl: `${cardText(best)} to bezpieczniejszy zrzut; ${cardText(actual)} oddaje kartę, która jeszcze będzie potrzebna.`
  };
}

function explainPlay(
  state: PlayState,
  actual: Card,
  best: Card,
  lost: number,
  actualOutcome: TrickOutcome | null,
  bestOutcome: TrickOutcome | null
): PlayAnalysisReason {
  const seat = state.currentPlayer;
  const partner = partnerOf(seat);
  const trump = trumpOf(state);
  const ledSuit = state.currentTrick[0]?.card.suit ?? null;
  const isLead = state.currentTrick.length === 0;
  const bestFollows = ledSuit !== null && best.suit === ledSuit;
  const actualFollows = ledSuit !== null && actual.suit === ledSuit;
  const bestRuff = !isLead && !bestFollows && trump !== null && best.suit === trump;
  const actualRuff = !isLead && !actualFollows && trump !== null && actual.suit === trump;
  const bestDiscard = !isLead && !bestFollows && !bestRuff;
  const actualDiscard = !isLead && !actualFollows && !actualRuff;
  const current = winningEntry(state.currentTrick, trump);
  const currentCard = current ? cardText(current.card) : null;
  const partnerWinning = current?.seat === partner;
  const opponentWinning = current !== null && current.seat !== seat && current.seat !== partner;
  const bestBeatsCurrent =
    current !== null && ledSuit !== null && cardBeats(best, current.card, ledSuit, trump);
  const actualBeatsCurrent =
    current !== null && ledSuit !== null && cardBeats(actual, current.card, ledSuit, trump);
  const sameSuit = best.suit === actual.suit;
  const bestLower = sameSuit && best.rank < actual.rank;
  const bestWins = bestOutcome?.actorSideWon ?? false;
  const actualWins = actualOutcome?.actorSideWon ?? false;
  const bestBoss = isHighestRemaining(best, state);
  const actualBoss = isHighestRemaining(actual, state);
  const actualWinner = actualOutcome ? cardText(actualOutcome.winnerCard) : null;
  const bestWinner = bestOutcome ? cardText(bestOutcome.winnerCard) : null;
  const partnerHonor = [...state.hands[partner]]
    .filter((card) => card.suit === best.suit && card.rank >= 10)
    .sort((a, b) => b.rank - a.rank)[0];
  const bestSuitLength = state.hands[seat].filter((card) => card.suit === best.suit).length;
  const bestLongSuit = bestSuitLength >= 5 && best.rank < 10;
  const bestSingleton = bestSuitLength === 1;

  // Partner already has the trick. Overtaking is the classic wasted card.
  if (partnerWinning && current) {
    if (actualBeatsCurrent && !bestBeatsCurrent) {
      if (actualRuff) {
        return {
          en: `Partner's ${currentCard} already wins the trick. The ${cardText(best)} leaves partner on lead; the ${cardText(actual)} ruffs over partner and wastes a trump.`,
          pl: `Partner już bierze lewę kartą ${currentCard}. ${cardText(best)} pozostawia partnera na wyjściu; ${cardText(actual)} przebija partnera i marnuje atut.`
        };
      }
      return {
        en: `Partner's ${currentCard} already wins the trick. The ${cardText(best)} leaves partner on lead; the ${cardText(actual)} overtakes partner and wastes a card.`,
        pl: `Partner już bierze lewę kartą ${currentCard}. ${cardText(best)} pozostawia partnera na wyjściu; ${cardText(actual)} przebija partnera i marnuje kartę.`
      };
    }
    if (!actualBeatsCurrent && !bestBeatsCurrent && bestLower) {
      return {
        en: `Partner's ${currentCard} already wins the trick. The ${cardText(best)} keeps the ${cardText(actual)} for a later trick; the ${cardText(actual)} spends it now without winning.`,
        pl: `Partner już bierze lewę kartą ${currentCard}. ${cardText(best)} zachowuje ${cardText(actual)} na późniejszą lewę; ${cardText(actual)} zużywa ją teraz bez wygrania.`
      };
    }
    if (actualRuff && !actualBeatsCurrent && bestDiscard) {
      return {
        en: `Partner's ${currentCard} already wins; the ${cardText(actual)} ruff is unnecessary and spends a trump. The ${cardText(best)} discards a loser and keeps the trump.`,
        pl: `Partner już bierze lewę kartą ${currentCard}; przebicie ${cardText(actual)} jest niepotrzebne i zużywa atut. ${cardText(best)} zrzuca przegrywającą kartę i zachowuje atut.`
      };
    }
  }

  // An opponent currently owns the trick.
  if (opponentWinning && current) {
    if (bestWins && !actualWins && bestBeatsCurrent && !actualBeatsCurrent) {
      if (bestRuff) {
        return {
          en: `The ${cardText(best)} ruffs ${currentCard} and wins the trick; the ${cardText(actual)} lets the opponents win with ${actualWinner ?? 'the next card'}.`,
          pl: `${cardText(best)} przebija ${currentCard} i bierze lewę; ${cardText(actual)} oddaje ją przeciwnikom (${actualWinner ?? 'następna karta'}).`
        };
      }
      if (bestBoss) {
        return {
          en: `The ${cardText(best)} beats ${currentCard} and is the highest card left in the suit; the ${cardText(actual)} lets the opponents win with ${actualWinner ?? 'the next card'}.`,
          pl: `${cardText(best)} bije ${currentCard} i jest najwyższą pozostałą kartą w kolorze; ${cardText(actual)} oddaje lewę przeciwnikom (${actualWinner ?? 'następna karta'}).`
        };
      }
      return {
        en: `The ${cardText(best)} beats ${currentCard} and wins the trick; the ${cardText(actual)} lets the opponents win with ${actualWinner ?? 'the next card'}.`,
        pl: `${cardText(best)} bije ${currentCard} i bierze lewę; ${cardText(actual)} oddaje ją przeciwnikom (${actualWinner ?? 'następna karta'}).`
      };
    }
    if (actualWins && !bestWins && actualBeatsCurrent && !bestBeatsCurrent) {
      if (bestRuff && actualRuff && bestLower) {
        return {
          en: `Winning with the ${cardText(actual)} spends a trump now; ducking with the ${cardText(best)} keeps your higher trump for later.`,
          pl: `Wygranie kartą ${cardText(actual)} zużywa teraz atut; przepuszczenie ${cardText(best)} zachowuje wyższy atut na później.`
        };
      }
      if (bestFollows && bestLower) {
        return {
          en: `Winning with the ${cardText(actual)} uses your high card now; ducking with the ${cardText(best)} keeps the ${cardText(actual)} as a stopper for later.`,
          pl: `Wygranie kartą ${cardText(actual)} zużywa teraz twoją wysoką kartę; przepuszczenie ${cardText(best)} zachowuje ${cardText(actual)} jako zatrzymanie na później.`
        };
      }
      if (bestDiscard && ledSuit) {
        return {
          en: `The ${cardText(actual)} wins this trick, but it uses a card from the led suit; the ${cardText(best)} discards from ${SUIT_SYMBOLS[best.suit]} and keeps your length in ${SUIT_SYMBOLS[ledSuit]}.`,
          pl: `${cardText(actual)} bierze tę lewę, ale zużywa kartę z zagranego koloru; ${cardText(best)} zrzuca z koloru ${SUIT_SYMBOLS[best.suit]} i zachowuje długość w kolorze ${SUIT_SYMBOLS[ledSuit]}.`
        };
      }
    }
  }

  // Opening lead: explain the purpose of the chosen suit and card.
  if (isLead) {
    if (bestWins && !actualWins) {
      if (bestBoss) {
        return {
          en: `The ${cardText(best)} is the highest remaining card in the suit and cashes a trick; leading ${cardText(actual)} lets the opponents win with ${actualWinner ?? 'the next card'}.`,
          pl: `${cardText(best)} to najwyższa pozostała karta w kolorze i bierze pewną lewę; zagranie ${cardText(actual)} oddaje lewę przeciwnikom (${actualWinner ?? 'następna karta'}).`
        };
      }
      if (trump !== null && best.suit === trump) {
        return {
          en: `Leading the ${cardText(best)} draws trumps and keeps control; the ${cardText(actual)} lets the opponents win and ruff later.`,
          pl: `Zagranie atutu ${cardText(best)} ściąga atuty i zachowuje kontrolę; ${cardText(actual)} pozwala przeciwnikom wziąć lewę i później przebić.`
        };
      }
      if (partnerHonor && actual.suit !== best.suit && best.rank <= 10) {
        return {
          en: `Leading the ${cardText(best)} puts partner's ${cardText(partnerHonor)} to work; the ${cardText(actual)} lets the opponents win with ${actualWinner ?? 'the next card'}.`,
          pl: `Zagranie ${cardText(best)} wykorzystuje honor partnera ${cardText(partnerHonor)}; ${cardText(actual)} oddaje lewę przeciwnikom (${actualWinner ?? 'następna karta'}).`
        };
      }
      return {
        en: `Leading the ${cardText(best)} wins the trick for your side; the ${cardText(actual)} lets the opponents win with ${actualWinner ?? 'the next card'}.`,
        pl: `Zagranie ${cardText(best)} bierze lewę dla twojej strony; ${cardText(actual)} oddaje ją przeciwnikom (${actualWinner ?? 'następna karta'}).`
      };
    }
    if (actualWins && !bestWins) {
      if (sameSuit && bestLower) {
        return {
          en: `Both leads stay in the suit, but the ${cardText(best)} keeps the ${cardText(actual)} for a later trick; winning with the ${cardText(actual)} now spends it.`,
          pl: `Oba wyjścia są w tym samym kolorze, ale ${cardText(best)} zachowuje ${cardText(actual)} na późniejszą lewę; ${cardText(actual)} zużywa ją teraz.`
        };
      }
      if (bestLongSuit) {
        return {
          en: `The ${cardText(actual)} wins now, but the ${cardText(best)} starts establishing your long ${SUIT_SYMBOLS[best.suit]} suit; that is where the extra tricks come from.`,
          pl: `${cardText(actual)} bierze teraz, ale ${cardText(best)} zaczyna wyrabiać długi kolor ${SUIT_SYMBOLS[best.suit]}; stamtąd przyjdą dodatkowe lewy.`
        };
      }
      if (partnerHonor && actual.suit !== best.suit && best.rank <= 10) {
        return {
          en: `The ${cardText(actual)} wins this trick, but the ${cardText(best)} starts working toward partner's ${cardText(partnerHonor)}; that is the better long-term plan.`,
          pl: `${cardText(actual)} bierze tę lewę, ale ${cardText(best)} zaczyna pracę na honor partnera ${cardText(partnerHonor)}; to lepszy plan na dalszą część rozdania.`
        };
      }
    }
    if (bestWins && actualWins) {
      if (sameSuit && bestLower) {
        return {
          en: `Both leads win the trick, but the ${cardText(best)} keeps the ${cardText(actual)} for a later trick.`,
          pl: `Oba wyjścia biorą lewę, ale ${cardText(best)} zachowuje ${cardText(actual)} na późniejszą lewę.`
        };
      }
      if (bestOutcome && actualOutcome && bestOutcome.winner === partner && actualOutcome.winner === seat) {
        return {
          en: `Both leads win, but the ${cardText(best)} lets partner's ${bestWinner} take the trick and keeps the ${cardText(actual)} for later; the ${cardText(actual)} wins now and uses up a card you still need.`,
          pl: `Oba wyjścia biorą lewę, ale ${cardText(best)} pozwala partnerowi wziąć ją kartą ${bestWinner} i zachowuje ${cardText(actual)} na później; ${cardText(actual)} bierze teraz i zużywa kartę, której jeszcze potrzebujesz.`
        };
      }
      if (partnerHonor && actual.suit !== best.suit && best.rank <= 10) {
        return {
          en: `Both leads win, but the ${cardText(best)} puts partner's ${cardText(partnerHonor)} to work and keeps the ${cardText(actual)} for later; the ${cardText(actual)} cashes a trick but uses up a card you need.`,
          pl: `Oba wyjścia biorą lewę, ale ${cardText(best)} wykorzystuje honor partnera ${cardText(partnerHonor)} i zachowuje ${cardText(actual)} na później; ${cardText(actual)} bierze lewę, ale zużywa potrzebną kartę.`
        };
      }
      if (bestBoss && !actualBoss) {
        return {
          en: `Both leads win, but the ${cardText(best)} is the highest remaining card and leaves a stronger position; the ${cardText(actual)} uses up a card you may need.`,
          pl: `Oba wyjścia biorą lewę, ale ${cardText(best)} jest najwyższą pozostałą kartą i daje lepszą pozycję; ${cardText(actual)} zużywa kartę, której możesz potrzebować.`
        };
      }
    }
    if (!bestWins && !actualWins) {
      if (sameSuit && bestLower) {
        return {
          en: `Neither lead wins this trick, but the ${cardText(best)} keeps the ${cardText(actual)} for a later trick.`,
          pl: `Żadne wyjście nie bierze tej lewy, ale ${cardText(best)} zachowuje ${cardText(actual)} na późniejszą lewę.`
        };
      }
      if (bestLongSuit) {
        return {
          en: `Neither lead wins this trick, but the ${cardText(best)} starts establishing your long ${SUIT_SYMBOLS[best.suit]} suit; the ${cardText(actual)} does not.`,
          pl: `Żadne wyjście nie bierze tej lewy, ale ${cardText(best)} zaczyna wyrabiać długi kolor ${SUIT_SYMBOLS[best.suit]}; ${cardText(actual)} tego nie robi.`
        };
      }
      if (bestSingleton && actual.suit !== best.suit) {
        return {
          en: `Neither lead wins this trick, but the ${cardText(best)} is a singleton and sets up a ruff; the ${cardText(actual)} misses that chance.`,
          pl: `Żadne wyjście nie bierze tej lewy, ale ${cardText(best)} to singleton i przygotowuje przebitkę; ${cardText(actual)} traci tę szansę.`
        };
      }
    }
  }

  // Discard choices: compare what each card leaves behind in the hand.
  if (bestDiscard && actualDiscard) {
    return discardReason(state, seat, best, actual);
  }

  // A ruff that is not needed, or a ruff that costs a trump.
  if (actualRuff && bestDiscard) {
    if (actualWins) {
      return {
        en: `Ruffing with the ${cardText(actual)} wins this trick, but it spends a trump needed later; the ${cardText(best)} discards a loser instead.`,
        pl: `Przebicie ${cardText(actual)} bierze tę lewę, ale zużywa atut potrzebny później; ${cardText(best)} zrzuca przegrywającą kartę.`
      };
    }
    return {
      en: `The ${cardText(actual)} gets overruffed and wastes a trump; the ${cardText(best)} is a cheaper discard.`,
      pl: `${cardText(actual)} zostaje przebita i marnuje atut; ${cardText(best)} to tańszy zrzut.`
    };
  }
  if (bestRuff && actualDiscard) {
    if (bestWins) {
      return {
        en: `The ${cardText(best)} ruffs and wins the trick; the ${cardText(actual)} discards and lets the opponents score.`,
        pl: `${cardText(best)} przebija i bierze lewę; ${cardText(actual)} zrzuca kartę i pozwala przeciwnikom zdobyć lewę.`
      };
    }
    return {
      en: `The ${cardText(best)} ruff forces the opponents to spend a higher trump; the ${cardText(actual)} keeps their trump for later.`,
      pl: `Przebicie ${cardText(best)} zmusza przeciwników do zużycia wyższego atutu; ${cardText(actual)} zachowuje ich atut na później.`
    };
  }

  // General trick outcomes, used when no more specific motif applies.
  if (bestWins && !actualWins) {
    if (bestOutcome?.actorWon) {
      if (bestRuff) {
        return {
          en: `The ${cardText(best)} ruffs and wins the trick; the ${cardText(actual)} gives it to the opponents${actualWinner ? ` with ${actualWinner}` : ''}.`,
          pl: `${cardText(best)} przebija i bierze lewę; ${cardText(actual)} oddaje ją przeciwnikom${actualWinner ? ` (${actualWinner})` : ''}.`
        };
      }
      if (bestBoss) {
        return {
          en: `The ${cardText(best)} is the highest remaining card and wins the trick; the ${cardText(actual)} gives it to the opponents${actualWinner ? ` with ${actualWinner}` : ''}.`,
          pl: `${cardText(best)} to najwyższa pozostała karta i bierze lewę; ${cardText(actual)} oddaje ją przeciwnikom${actualWinner ? ` (${actualWinner})` : ''}.`
        };
      }
      return {
        en: `The ${cardText(best)} wins the trick; the ${cardText(actual)} gives it to the opponents${actualWinner ? ` with ${actualWinner}` : ''}.`,
        pl: `${cardText(best)} bierze lewę; ${cardText(actual)} oddaje ją przeciwnikom${actualWinner ? ` (${actualWinner})` : ''}.`
      };
    }
    if (bestOutcome && !bestOutcome.actorWon) {
      return {
        en: `The ${cardText(best)} leaves partner's ${bestWinner ?? 'card'} as the winning card; the ${cardText(actual)} lets the opponents win${actualWinner ? ` with ${actualWinner}` : ''}.`,
        pl: `${cardText(best)} pozostawia kartę partnera ${bestWinner ?? ''} jako wygrywającą; ${cardText(actual)} pozwala przeciwnikom wziąć lewę${actualWinner ? ` (${actualWinner})` : ''}.`
      };
    }
  }

  if (actualWins && !bestWins) {
    if (sameSuit && bestLower) {
      return {
        en: `Winning with the ${cardText(actual)} spends it now; the ${cardText(best)} ducks the trick and keeps the ${cardText(actual)} for later.`,
        pl: `Wygranie kartą ${cardText(actual)} zużywa ją teraz; ${cardText(best)} przepuszcza lewę i zachowuje ${cardText(actual)} na później.`
      };
    }
    if (bestDiscard && ledSuit) {
      return {
        en: `The ${cardText(actual)} wins this trick, but it uses a card from the led suit; the ${cardText(best)} discards from ${SUIT_SYMBOLS[best.suit]} and keeps your length in ${SUIT_SYMBOLS[ledSuit]}.`,
        pl: `${cardText(actual)} bierze tę lewę, ale zużywa kartę z zagranego koloru; ${cardText(best)} zrzuca z koloru ${SUIT_SYMBOLS[best.suit]} i zachowuje długość w kolorze ${SUIT_SYMBOLS[ledSuit]}.`
      };
    }
    if (bestRuff && !bestWins) {
      return {
        en: `The ${cardText(best)} ruff would be overruffed; the ${cardText(actual)} wins the trick without spending a trump.`,
        pl: `Przebicie ${cardText(best)} zostałoby przebite; ${cardText(actual)} bierze lewę bez zużywania atutu.`
      };
    }
  }

  if (bestWins && actualWins) {
    if (sameSuit && bestLower) {
      return {
        en: `Both cards win the trick, but the ${cardText(best)} wins more cheaply and keeps the ${cardText(actual)} for later.`,
        pl: `Obie karty biorą lewę, ale ${cardText(best)} wygrywa taniej i zachowuje ${cardText(actual)} na później.`
      };
    }
    if (bestOutcome && actualOutcome && bestOutcome.winner === partner && actualOutcome.winner === seat) {
      return {
        en: `Both cards win the trick for your side, but the ${cardText(best)} leaves partner's ${bestWinner} on lead; the ${cardText(actual)} overtakes and uses up a card you still need.`,
        pl: `Obie karty biorą lewę dla twojej strony, ale ${cardText(best)} pozostawia na wyjściu kartę partnera ${bestWinner}; ${cardText(actual)} przejmuje lewę i zużywa kartę, której jeszcze potrzebujesz.`
      };
    }
    return {
      en: `Both cards win this trick for your side, but the ${cardText(best)} keeps a more useful card for the rest of the deal; the ${cardText(actual)} uses up a card you still need.`,
      pl: `Obie karty biorą tę lewę dla twojej strony, ale ${cardText(best)} zachowuje przydatniejszą kartę na dalszą część rozdania; ${cardText(actual)} zużywa kartę, której jeszcze potrzebujesz.`
    };
  }

  if (!bestWins && !actualWins) {
    if (
      bestOutcome &&
      actualOutcome &&
      sideOf(seat) !== sideOf(state.declarer) &&
      bestOutcome.winner === state.dummy &&
      actualOutcome.winner !== state.dummy
    ) {
      return {
        en: `The ${cardText(best)} forces dummy to win the trick; the ${cardText(actual)} lets declarer win and keep the lead.`,
        pl: `${cardText(best)} zmusza dziadka do wzięcia lewy; ${cardText(actual)} pozwala rozgrywającemu wziąć lewę i zachować wyjście.`
      };
    }
    if (sameSuit && bestLower) {
      return {
        en: `Neither card wins the trick, but the ${cardText(best)} keeps the ${cardText(actual)} for later; the ${cardText(actual)} spends it without gaining.`,
        pl: `Żadna karta nie bierze lewy, ale ${cardText(best)} zachowuje ${cardText(actual)} na później; ${cardText(actual)} zużywa ją bez zysku.`
      };
    }
    if (bestRuff && bestOutcome && !bestOutcome.actorSideWon) {
      return {
        en: `The ${cardText(best)} ruff forces the opponents to spend a higher trump; the ${cardText(actual)} keeps their trump for later.`,
        pl: `Przebicie ${cardText(best)} zmusza przeciwników do zużycia wyższego atutu; ${cardText(actual)} zachowuje ich atut na później.`
      };
    }
    if (bestOutcome && actualOutcome && bestOutcome.winner !== actualOutcome.winner) {
      return {
        en: `The opponents win either way, but the ${cardText(best)} makes ${bestWinner} win the trick; the ${cardText(actual)} lets ${actualWinner} win and keep the lead.`,
        pl: `Przeciwnicy i tak biorą lewę, ale ${cardText(best)} pozwala wziąć ją ${bestWinner}; ${cardText(actual)} pozwala ${actualWinner} wziąć lewę i zachować wyjście.`
      };
    }
    return {
      en: `The opponents win this trick either way, but the ${cardText(best)} is the cheaper loser and keeps a more useful card for the rest of the deal.`,
      pl: `Przeciwnicy i tak biorą tę lewę, ale ${cardText(best)} to tańsza strata i zachowuje przydatniejszą kartę na dalszą część rozdania.`
    };
  }

  return {
    en: `With best play, the ${cardText(best)} saves ${lost} ${trickWord(lost)}; the ${cardText(actual)} lets the opponents score ${lost === 1 ? 'it' : 'them'}.`,
    pl: `Przy najlepszej grze ${cardText(best)} ratuje ${lost} ${trickWordPl(lost)}; ${cardText(actual)} oddaje ${lost === 1 ? 'ją' : 'je'} przeciwnikom.`
  };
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
  if (!board.contract || !board.play) return analysis;
  const partialTrick = board.play.currentTrick ?? [];
  if (board.play.tricks.length === 0 && partialTrick.length === 0) return analysis;
  const deal = boardDeal(board);
  if (!deal) return analysis;

  const contract = board.contract;
  const allTricks: Trick[] =
    partialTrick.length > 0
      ? [...board.play.tricks, { leader: partialTrick[0]!.seat, cards: partialTrick }]
      : board.play.tricks;
  const trace = allTricks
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

  for (const trick of allTricks) {
    for (let playedIndex = 0; playedIndex < trick.cards.length; playedIndex++) {
      const played = trick.cards[playedIndex]!;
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
              const actualOutcome = recordedTrickOutcome(state, trick.cards.slice(playedIndex));
              const bestOutcome = simulateTrick(dds, state, best.card);
              pushItem(analysis, {
                boardIndex: board.index,
                boardNumber: board.boardNumber,
                trick: trickNumber,
                seat: played.seat,
                card: played.card,
                bestCard: best.card,
                verdict: best.lost >= 2 ? 'blunder' : 'mistake',
                tricksLost: best.lost,
                reason: explainPlay(state, played.card, best.card, best.lost, actualOutcome, bestOutcome)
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
