import { describe, expect, it } from 'vitest';
import type { AuctionState, Card, Contract, Deal, Seat, Suit } from '../src/engine/types';
import { SEATS } from '../src/engine/types';
import { makeDeck, dealHands, hcp, sortHand, suitLength, vulnerabilityForChicago, createDeal } from '../src/engine/cards';
import {
  applyCall,
  auctionComplete,
  canDouble,
  canRedouble,
  createAuction,
  currentBidder,
  getContract,
  legalCalls,
  parseCall
} from '../src/engine/auction';
import { applyPlay, createPlayState, legalCards, playComplete, trickWinner } from '../src/engine/play';
import {
  chicagoApply,
  createChicagoScoreState,
  createRubberScoreState,
  duplicateScore,
  rubberApply
} from '../src/engine/scoring';
import { createMatch, applyAuctionCall, proposeClaim, resolveClaim } from '../src/engine/match';
import type { Rng } from '../src/engine/cards';

const card = (suit: Suit, rank: number): Card => ({ suit, rank });

function seededRng(seed = 1): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function auction(calls: string[]): AuctionState {
  let state = createAuction('N', 'none');
  for (const call of calls) state = applyCall(state, parseCall(call));
  return state;
}

function contract(level: number, strain: Suit | 'NT', declarer: Seat, doubled: 0 | 1 | 2 = 0): Contract {
  return { level, strain, declarer, doubled };
}

describe('cards and deals', () => {
  it('builds a complete unique deck', () => {
    const deck = makeDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck.map((c) => `${c.suit}${c.rank}`)).size).toBe(52);
  });

  it('deals 13 cards to each seat', () => {
    const hands = dealHands(seededRng(7));
    for (const seat of SEATS) expect(hands[seat]).toHaveLength(13);
    expect(hcp(hands.N) + hcp(hands.E) + hcp(hands.S) + hcp(hands.W)).toBe(40);
  });

  it('sorts hands by suit and rank', () => {
    const hand = sortHand([card('C', 2), card('S', 14), card('S', 10)]);
    expect(hand[0]).toEqual(card('S', 14));
    expect(hand[1]).toEqual(card('S', 10));
    expect(hand[2]).toEqual(card('C', 2));
  });

  it('uses the Chicago vulnerability schedule', () => {
    expect([0, 1, 2, 3].map((i) => vulnerabilityForChicago(i, 'N'))).toEqual(['none', 'EW', 'NS', 'both']);
    expect([0, 1, 2, 3].map((i) => vulnerabilityForChicago(i, 'E'))).toEqual(['none', 'NS', 'EW', 'both']);
  });
});

describe('auction', () => {
  it('starts with the dealer and rotates', () => {
    const state = createAuction('W', 'none');
    expect(currentBidder(state)).toBe('W');
    expect(currentBidder({ ...state, calls: [{ seat: 'W', call: parseCall('P') }] })).toBe('N');
  });

  it('validates ascending bids and doubles', () => {
    const state = auction(['1S']);
    const calls = legalCalls(state);
    expect(calls.some((c) => c.type === 'bid' && c.level === 1 && c.strain === 'NT')).toBe(true);
    expect(calls.some((c) => c.type === 'bid' && c.level === 1 && c.strain === 'S')).toBe(false);
    expect(canDouble(state)).toBe(true);
  });

  it('completes after three passes following a bid', () => {
    const state = auction(['1NT', 'P', '3NT', 'P', 'P', 'P']);
    expect(auctionComplete(state)).toBe(true);
    const made = getContract(state);
    expect(made).toEqual({ level: 3, strain: 'NT', declarer: 'N', doubled: 0 });
  });

  it('finds the declarer as the first player of the winning side to bid the strain', () => {
    const state = auction(['1C', 'P', '1S', 'P', '2S', 'P', '4S', 'P', 'P', 'P']);
    expect(getContract(state)).toEqual({ level: 4, strain: 'S', declarer: 'S', doubled: 0 });
  });

  it('records doubles and redoubles', () => {
    const state = auction(['1S', 'X', 'XX', 'P', 'P', 'P']);
    expect(canDouble(auction(['1S']))).toBe(true);
    expect(canRedouble(auction(['1S', 'X']))).toBe(true);
    expect(getContract(state)).toEqual({ level: 1, strain: 'S', declarer: 'N', doubled: 2 });
  });

  it('recognises a passed-out deal', () => {
    const state = auction(['P', 'P', 'P', 'P']);
    expect(auctionComplete(state)).toBe(true);
    expect(getContract(state)).toBeNull();
  });

  it('rejects illegal calls', () => {
    const state = auction(['1S']);
    expect(() => applyCall(state, parseCall('1H'))).toThrow();
    expect(() => applyCall(auction(['P', '1S']), parseCall('X'))).not.toThrow();
  });

  it('parses all special calls', () => {
    expect(parseCall('P')).toEqual({ type: 'pass' });
    expect(parseCall('X')).toEqual({ type: 'double' });
    expect(parseCall('XX')).toEqual({ type: 'redouble' });
    expect(parseCall('7NT')).toEqual({ type: 'bid', level: 7, strain: 'NT' });
  });
});

describe('play', () => {
  const deal: Deal = {
    boardNumber: 1,
    dealer: 'N',
    vulnerability: 'none',
    hands: {
      N: [card('S', 14), card('S', 13), card('H', 2)],
      E: [card('S', 2), card('H', 14), card('H', 13)],
      S: [card('S', 3), card('D', 14), card('C', 2)],
      W: [card('C', 14), card('C', 13), card('D', 2)]
    }
  };

  it('enforces following suit', () => {
    const play = createPlayState(deal, contract(1, 'S', 'N'));
    const afterLead = applyPlay(play, 'E', card('S', 2));
    expect(legalCards(afterLead, 'S').every((c) => c.suit === 'S')).toBe(true);
    expect(() => applyPlay(afterLead, 'S', card('D', 14))).toThrow();
  });  it('awards the trick to the highest trump', () => {
    const trick = [
      { seat: 'E' as Seat, card: card('S', 14) },
      { seat: 'S' as Seat, card: card('H', 2) },
      { seat: 'W' as Seat, card: card('S', 2) },
      { seat: 'N' as Seat, card: card('S', 13) }
    ];
    expect(trickWinner(trick, 'H')).toBe('S');
    expect(trickWinner(trick, 'NT')).toBe('E');
  });

  it('completes when all cards are played', () => {
    const fullDeal = createDeal(1, 'N', 'none', seededRng(3));
    let play = createPlayState(fullDeal, contract(1, 'NT', 'N'));
    while (!playComplete(play)) {
      const seat = play.currentPlayer;
      const cardToPlay = legalCards(play, seat)[0]!;
      play = applyPlay(play, seat, cardToPlay);
    }
    expect(play.tricks).toHaveLength(13);
    expect(play.tricksWon.NS + play.tricksWon.EW).toBe(13);
  });
});

describe('scoring', () => {
  it('scores a non-vulnerable game', () => {
    const score = duplicateScore(contract(4, 'S', 'S'), 10, 'none');
    expect(score.made).toBe(true);
    expect(score.declarerScore).toBe(420);
  });

  it('scores a vulnerable game', () => {
    const score = duplicateScore(contract(4, 'S', 'S'), 10, 'NS');
    expect(score.declarerScore).toBe(620);
  });

  it('scores 3NT with an overtrick', () => {
    const score = duplicateScore(contract(3, 'NT', 'N'), 10, 'none');
    expect(score.declarerScore).toBe(430);
  });

  it('scores doubled undertricks', () => {
    expect(duplicateScore(contract(4, 'S', 'S', 1), 8, 'none').declarerScore).toBe(-300);
    expect(duplicateScore(contract(4, 'S', 'S', 1), 7, 'none').declarerScore).toBe(-500);
    expect(duplicateScore(contract(4, 'S', 'S', 1), 8, 'NS').declarerScore).toBe(-500);
  });

  it('scores slams and insults', () => {
    expect(duplicateScore(contract(6, 'NT', 'N'), 12, 'NS').declarerScore).toBe(1440);
    expect(duplicateScore(contract(7, 'NT', 'N'), 13, 'none').declarerScore).toBe(1520);
    expect(duplicateScore(contract(4, 'S', 'S', 1), 10, 'none').declarerScore).toBe(590);
  });

  it('applies rubber legs and games', () => {
    let state = createRubberScoreState();
    state = rubberApply(state, duplicateScore(contract(2, 'H', 'N'), 8, 'none'), 'none');
    expect(state.legs.NS).toBe(60);
    expect(state.games.NS).toBe(0);
    expect(state.totals.NS).toBe(110);
    state = rubberApply(state, duplicateScore(contract(2, 'H', 'N'), 8, 'none'), 'none');
    expect(state.legs.NS).toBe(0);
    expect(state.games.NS).toBe(1);
    expect(state.totals.NS).toBe(470);
  });

  it('carries partscores in Chicago and awards 100 at the end', () => {
    let state = createChicagoScoreState();
    state = chicagoApply(state, duplicateScore(contract(2, 'H', 'N'), 8, 'none'), 'none', 0, false);
    expect(state.legs.NS).toBe(60);
    state = chicagoApply(state, duplicateScore(contract(2, 'S', 'N'), 8, 'none'), 'none', 1, false);
    expect(state.legs.NS).toBe(0);
    expect(state.totals.NS).toBe(110 + 60 + 300);
    expect(state.games.NS).toBe(1);

    let finalState = createChicagoScoreState();
    finalState = chicagoApply(finalState, duplicateScore(contract(1, 'NT', 'N'), 7, 'none'), 'none', 3, true);
    expect(finalState.totals.NS).toBe(40 + 50 + 100);
  });
});

describe('match orchestration', () => {
  it('creates four Chicago boards with the right vulnerability', () => {
    const match = createMatch({ mode: 'chicago', startDealer: 'N', rng: seededRng(11) });
    expect(match.boards).toHaveLength(4);
    expect(match.boards.map((board) => board.deal.vulnerability)).toEqual(['none', 'EW', 'NS', 'both']);
  });

  it('redeals a passed-out board with the supplied rng', () => {
    const redeal = (rng: Rng) => {
      let match = createMatch({ mode: 'chicago', startDealer: 'N', rng: seededRng(77) });
      for (const call of ['P', 'P', 'P', 'P']) {
        const seat = SEATS[match.boards[0]!.auction.calls.length % 4]!;
        match = applyAuctionCall(match, seat, parseCall(call), {}, rng);
      }
      return match.boards[0]!.deal.hands;
    };
    expect(redeal(seededRng(123))).toEqual(redeal(seededRng(123)));
  });

  it('moves to play after the auction and scores after all tricks', () => {
    let match = createMatch({ mode: 'single', startDealer: 'N', rng: seededRng(21) });
    const calls = ['1S', 'P', '4S', 'P', 'P', 'P'];
    for (const call of calls) {
      const seat = match.boards[0]!.auction.calls.length;
      match = applyAuctionCall(match, SEATS[seat % 4]!, parseCall(call));
    }
    expect(match.boards[0]!.status).toBe('play');
    expect(match.boards[0]!.play).not.toBeNull();
  });

  it('keeps a claim pending until it is accepted, and resumes play if rejected', () => {
    let match = createMatch({ mode: 'single', startDealer: 'N', rng: seededRng(31) });
    for (const call of ['1S', 'P', '4S', 'P', 'P', 'P']) {
      const seat = match.boards[0]!.auction.calls.length;
      match = applyAuctionCall(match, SEATS[seat % 4]!, parseCall(call));
    }

    match = proposeClaim(match, 'N', 9);
    expect(match.boards[0]!.status).toBe('play');
    expect(match.boards[0]!.result).toBeNull();
    expect(match.boards[0]!.play?.status).toBe('claim');
    expect(match.boards[0]!.play?.claim).toMatchObject({ by: 'N', tricks: 9, accepted: false });

    match = resolveClaim(match, false);
    expect(match.boards[0]!.play?.status).toBe('playing');
    expect(match.boards[0]!.play?.claim).toBeUndefined();
  });

  it('scores a claim only after acceptance', () => {
    let match = createMatch({ mode: 'single', startDealer: 'N', rng: seededRng(41) });
    for (const call of ['1S', 'P', '4S', 'P', 'P', 'P']) {
      const seat = match.boards[0]!.auction.calls.length;
      match = applyAuctionCall(match, SEATS[seat % 4]!, parseCall(call));
    }

    match = proposeClaim(match, 'N', 10);
    expect(match.boards[0]!.status).toBe('play');
    match = resolveClaim(match, true);
    expect(match.boards[0]!.status).toBe('scored');
    expect(match.boards[0]!.play?.status).toBe('complete');
    expect(match.boards[0]!.result?.contract).toMatchObject({ level: 4, strain: 'S', declarer: 'N' });
    expect(match.boards[0]!.result?.score).toBe(420);
  });

  it('gives the unclaimed tricks to the other side when a defender claims', () => {
    let match = createMatch({ mode: 'single', startDealer: 'N', rng: seededRng(51) });
    for (const call of ['1S', 'P', '4S', 'P', 'P', 'P']) {
      const seat = match.boards[0]!.auction.calls.length;
      match = applyAuctionCall(match, SEATS[seat % 4]!, parseCall(call));
    }

    match = proposeClaim(match, 'E', 2);
    match = resolveClaim(match, true);
    expect(match.boards[0]!.play?.tricksWon).toEqual({ NS: 11, EW: 2 });
    expect(match.boards[0]!.result?.tricksTaken).toBe(11);
    expect(match.boards[0]!.result?.score).toBe(450);
  });
});
