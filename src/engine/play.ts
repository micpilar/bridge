import type {
  Card,
  Contract,
  Deal,
  PlayedCard,
  PlayState,
  Seat,
  Side,
  Suit,
  Trick
} from './types';
import { nextSeat, partnerOf, removeCard, sideOf } from './cards';

export function createPlayState(deal: Deal, contract: Contract): PlayState {
  const openingLeader = nextSeat(contract.declarer);
  return {
    contract,
    hands: {
      N: [...deal.hands.N],
      E: [...deal.hands.E],
      S: [...deal.hands.S],
      W: [...deal.hands.W]
    },
    declarer: contract.declarer,
    dummy: partnerOf(contract.declarer),
    openingLeader,
    currentPlayer: openingLeader,
    currentTrick: [],
    tricks: [],
    tricksWon: { NS: 0, EW: 0 },
    status: 'playing'
  };
}

export function trumpSuit(contract: Contract): Suit | null {
  return contract.strain === 'NT' ? null : contract.strain;
}

export function trickWinner(trick: Trick | PlayedCard[], strain: Suit | 'NT'): Seat | null {
  const cards = Array.isArray(trick) ? trick : trick.cards;
  if (cards.length === 0) return null;
  if (cards.length < 4) return null;
  const ledSuit = cards[0]!.card.suit;
  const trump = strain === 'NT' ? null : strain;
  let best = cards[0]!;
  for (let i = 1; i < cards.length; i++) {
    const candidate = cards[i]!;
    const bestIsTrump = trump !== null && best.card.suit === trump;
    const candidateIsTrump = trump !== null && candidate.card.suit === trump;
    if (candidateIsTrump && !bestIsTrump) {
      best = candidate;
    } else if (candidateIsTrump && bestIsTrump) {
      if (candidate.card.rank > best.card.rank) best = candidate;
    } else if (!bestIsTrump && candidate.card.suit === ledSuit) {
      if (best.card.suit !== ledSuit || candidate.card.rank > best.card.rank) best = candidate;
    }
  }
  return best.seat;
}

export function legalCards(state: PlayState, seat: Seat = state.currentPlayer): Card[] {
  const hand = state.hands[seat] ?? [];
  if (state.currentTrick.length === 0) return [...hand];
  const ledSuit = state.currentTrick[0]!.card.suit;
  const following = hand.filter((card) => card.suit === ledSuit);
  return following.length > 0 ? following : [...hand];
}

export function canPlayCard(state: PlayState, seat: Seat, card: Card): boolean {
  if (state.status !== 'playing') return false;
  if (state.currentPlayer !== seat) return false;
  return legalCards(state, seat).some((c) => c.suit === card.suit && c.rank === card.rank);
}

export function currentController(state: PlayState): Seat {
  return state.currentPlayer === state.dummy ? state.declarer : state.currentPlayer;
}

export function controllerOfSeat(state: PlayState, seat: Seat): Seat {
  return seat === state.dummy ? state.declarer : seat;
}

export function isDummyTurn(state: PlayState): boolean {
  return state.currentPlayer === state.dummy;
}

export function applyPlay(state: PlayState, seat: Seat, card: Card): PlayState {
  if (state.status !== 'playing') throw new Error('Play is not active');
  if (state.currentPlayer !== seat) throw new Error('Not this seat’s turn');
  if (!canPlayCard(state, seat, card)) throw new Error('Illegal card');
  const hand = state.hands[seat];
  const newHand = removeCard(hand, card);
  const newTrick: PlayedCard[] = [...state.currentTrick, { seat, card }];
  const hands = { ...state.hands, [seat]: newHand };
  if (newTrick.length < 4) {
    return {
      ...state,
      hands,
      currentTrick: newTrick,
      currentPlayer: nextSeat(seat)
    };
  }
  const winner = trickWinner(newTrick, state.contract.strain);
  if (!winner) throw new Error('Could not determine trick winner');
  const completedTrick: Trick = {
    leader: newTrick[0]!.seat,
    cards: newTrick,
    winner
  };
  const tricks = [...state.tricks, completedTrick];
  const winnerSide = sideOf(winner);
  const tricksWon = {
    ...state.tricksWon,
    [winnerSide]: state.tricksWon[winnerSide] + 1
  };
  if (tricks.length === 13) {
    return {
      ...state,
      hands,
      currentTrick: [],
      tricks,
      tricksWon,
      currentPlayer: winner,
      status: 'complete'
    };
  }
  return {
    ...state,
    hands,
    currentTrick: [],
    tricks,
    tricksWon,
    currentPlayer: winner
  };
}

export function currentTrickLeader(state: PlayState): Seat {
  return state.currentTrick[0]?.seat ?? state.currentPlayer;
}

export function tricksRemaining(state: PlayState): number {
  return 13 - state.tricks.length;
}

export function cardsRemaining(state: PlayState): number {
  return state.hands.N.length + state.hands.E.length + state.hands.S.length + state.hands.W.length;
}

export function playComplete(state: PlayState): boolean {
  return state.status === 'complete';
}

export function declarerSide(state: PlayState): Side {
  return sideOf(state.declarer);
}

export function defenderSide(state: PlayState): Side {
  return declarerSide(state) === 'NS' ? 'EW' : 'NS';
}

export function declarerTricks(state: PlayState): number {
  return state.tricksWon[declarerSide(state)];
}

export function defenderTricks(state: PlayState): number {
  return state.tricksWon[defenderSide(state)];
}

export function isCardInHand(hand: Card[], card: Card): boolean {
  return hand.some((c) => c.suit === card.suit && c.rank === card.rank);
}

export function claimTricks(state: PlayState, by: Seat, tricks: number, accepted: boolean, reason?: string): PlayState {
  if (state.status !== 'playing') throw new Error('Play is not active');
  if (tricks < 0 || tricks > tricksRemaining(state)) throw new Error('Invalid claim');
  return {
    ...state,
    status: accepted ? 'complete' : 'claim',
    claim: { by, tricks, accepted, reason }
  };
}

export function acceptClaim(state: PlayState): PlayState {
  if (!state.claim) return state;
  const claim = state.claim;
  const claimSide = sideOf(claim.by);
  const otherSide = claimSide === 'NS' ? 'EW' : 'NS';
  const remaining = tricksRemaining(state);
  const acceptedTricks = Math.min(claim.tricks, remaining);
  const concededTricks = remaining - acceptedTricks;
  const tricksWon = {
    ...state.tricksWon,
    [claimSide]: state.tricksWon[claimSide] + acceptedTricks,
    [otherSide]: state.tricksWon[otherSide] + concededTricks
  };
  return {
    ...state,
    tricksWon,
    claim: { ...claim, accepted: true },
    status: 'complete'
  };
}

export function rejectClaim(state: PlayState): PlayState {
  if (!state.claim || state.claim.accepted) return state;
  return {
    ...state,
    status: 'playing',
    claim: undefined
  };
}

export function concede(state: PlayState, by: Seat): PlayState {
  if (state.status !== 'playing') throw new Error('Play is not active');
  const remaining = tricksRemaining(state);
  const concedingSide = sideOf(by);
  const other = concedingSide === 'NS' ? 'EW' : 'NS';
  return {
    ...state,
    tricksWon: {
      ...state.tricksWon,
      [other]: state.tricksWon[other] + remaining
    },
    status: 'complete',
    claim: { by, tricks: 0, accepted: true, reason: 'concede' }
  };
}

export function trickToString(trick: Trick): string {
  return trick.cards.map((entry) => `${entry.seat}:${entry.card.rank}${entry.card.suit}`).join(' ');
}

export function lastTrick(state: PlayState): Trick | null {
  return state.tricks[state.tricks.length - 1] ?? null;
}

export function cardsPlayed(state: PlayState): Card[] {
  return [
    ...state.tricks.flatMap((trick) => trick.cards.map((entry) => entry.card)),
    ...state.currentTrick.map((entry) => entry.card)
  ];
}

export function playedCardsForSeat(state: PlayState, seat: Seat): Card[] {
  return [
    ...state.tricks.flatMap((trick) => trick.cards.filter((entry) => entry.seat === seat).map((entry) => entry.card)),
    ...state.currentTrick.filter((entry) => entry.seat === seat).map((entry) => entry.card)
  ];
}

export function allHandsEmpty(state: PlayState): boolean {
  return cardsRemaining(state) === 0;
}

export function handForSeat(state: PlayState, seat: Seat): Card[] {
  return state.hands[seat] ?? [];
}

export function emptyHandsForSeat(state: PlayState, seat: Seat): boolean {
  return (state.hands[seat] ?? []).length === 0;
}

export function trickCounts(state: PlayState): Record<Side, number> {
  return { ...state.tricksWon };
}

export function clonePlayState(state: PlayState): PlayState {
  return {
    ...state,
    hands: {
      N: [...state.hands.N],
      E: [...state.hands.E],
      S: [...state.hands.S],
      W: [...state.hands.W]
    },
    currentTrick: [...state.currentTrick],
    tricks: state.tricks.map((trick) => ({ ...trick, cards: [...trick.cards] })),
    tricksWon: { ...state.tricksWon },
    claim: state.claim ? { ...state.claim } : undefined
  };
}
