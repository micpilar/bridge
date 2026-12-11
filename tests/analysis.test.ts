import { describe, expect, it } from 'vitest';
import type { BoardSummary } from '../src/shared/protocol';
import type { Rng } from '../src/engine/cards';
import type { BoardState } from '../src/engine/types';
import { createMatch, applyAuctionCall, applyCardPlay, currentBoard } from '../src/engine/match';
import { auctionComplete, currentBidder } from '../src/engine/auction';
import { applyPlay, createPlayState, legalCards } from '../src/engine/play';
import { chooseBid } from '../src/wj/system';
import { chooseCard } from '../src/bots/play';
import { analyseMatch, equivalentCardGroups } from '../src/shared/analysis';

function seededRng(seed = 1): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function toSummary(board: BoardState): BoardSummary {
  return {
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
    allHands: board.status === 'scored' ? board.deal.hands : undefined
  };
}

function playBoard(seed: number): BoardState {
  const rng = seededRng(seed);
  let match = createMatch({ mode: 'single', startDealer: 'N', rng });
  let board = currentBoard(match)!;
  while (!auctionComplete(board.auction)) {
    const seat = currentBidder(board.auction);
    const choice = chooseBid({
      hand: board.deal.hands[seat],
      auction: board.auction,
      seat,
      difficulty: 'club',
      rng
    });
    match = applyAuctionCall(match, seat, choice.call);
    board = currentBoard(match)!;
  }
  let guard = 0;
  while (board.status === 'play' && board.play?.status === 'playing' && guard < 200) {
    const seat = board.play.currentPlayer;
    const card = chooseCard(board.play, seat, { level: 'club' });
    match = applyCardPlay(match, seat, card);
    board = currentBoard(match)!;
    guard += 1;
  }
  return board;
}

describe('match analysis', () => {
  it('reviews every card played with more than one legal choice', () => {
    const board = playBoard(7);
    expect(board.status).toBe('scored');
    expect(board.play).not.toBeNull();

    let replay = createPlayState(board.deal, board.play!.contract);
    let expectedReviewed = 0;
    for (const trick of board.play!.tricks) {
      for (const played of trick.cards) {
        if (legalCards(replay, played.seat).length > 1) expectedReviewed += 1;
        replay = applyPlay(replay, played.seat, played.card);
      }
    }

    const analysis = analyseMatch([toSummary(board)]);
    expect(analysis.cardsReviewed).toBe(expectedReviewed);
    expect(analysis.cardsReviewed).toBeGreaterThan(0);
    expect(analysis.boards).toHaveLength(1);
    expect(analysis.boards[0]!.items.length).toBeGreaterThan(0);

    for (const item of analysis.boards[0]!.items) {
      expect(item.tricksLost).toBeGreaterThanOrEqual(1);
      expect(item.verdict).toBe(item.tricksLost >= 2 ? 'blunder' : 'mistake');
    }

    for (const seat of ['N', 'E', 'S', 'W'] as const) {
      const counts = analysis.seats[seat];
      const items = analysis.boards[0]!.items.filter((item) => item.seat === seat);
      expect(counts.blunders).toBe(items.filter((item) => item.verdict === 'blunder').length);
      expect(counts.mistakes).toBe(items.filter((item) => item.verdict === 'mistake').length);
      expect(counts.tricksLost).toBe(items.reduce((total, item) => total + item.tricksLost, 0));
    }
  });

  it('groups touching cards in the same suit as one equivalent choice', () => {
    const groups = equivalentCardGroups([
      { suit: 'S', rank: 14 },
      { suit: 'S', rank: 13 },
      { suit: 'S', rank: 12 },
      { suit: 'H', rank: 12 },
      { suit: 'H', rank: 10 },
      { suit: 'D', rank: 11 },
      { suit: 'D', rank: 10 },
      { suit: 'C', rank: 2 }
    ]);
    const ranks = groups.map((group) => group.map((card) => `${card.suit}${card.rank}`));
    expect(ranks).toEqual([
      ['S12', 'S13', 'S14'],
      ['H10'],
      ['H12'],
      ['D10', 'D11'],
      ['C2']
    ]);
  });

  it('does not report Q/J as different when they are touching cards', () => {
    const board = playBoard(14);
    const analysis = analyseMatch([toSummary(board)]);
    const touchingHonours = analysis.boards[0]!.items.find((item) => {
      const ranks = [item.card.rank, item.bestCard.rank].sort((a, b) => a - b);
      return item.card.suit === item.bestCard.suit && ranks[0] === 11 && ranks[1] === 12;
    });
    expect(touchingHonours).toBeUndefined();
  });

  it('ignores boards without a completed play', () => {
    const analysis = analyseMatch([
      {
        index: 0,
        boardNumber: 1,
        dealer: 'N',
        vulnerability: 'none',
        status: 'auction',
        auction: [],
        contract: null,
        play: null,
        result: null
      }
    ]);
    expect(analysis.cardsReviewed).toBe(0);
    expect(analysis.boards[0]!.items).toEqual([]);
  });
});
