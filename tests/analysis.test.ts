import { describe, expect, it } from 'vitest';
import type { BoardSummary } from '../src/shared/protocol';
import type { Rng } from '../src/engine/cards';
import type { BoardState } from '../src/engine/types';
import { RANK_NAMES, SUIT_SYMBOLS } from '../src/engine/types';
import { createMatch, applyAuctionCall, applyCardPlay, applyClaim, applyConcede, currentBoard } from '../src/engine/match';
import { auctionComplete, currentBidder } from '../src/engine/auction';
import { applyPlay, createPlayState, legalCards } from '../src/engine/play';
import { chooseBid } from '../src/wj/system';
import { chooseCard } from '../src/bots/play';
import { analyseMatch } from '../src/shared/analysis';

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

function partialBoard(seed: number, tricks: number, finish: 'claim' | 'concede'): BoardState {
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
  while (board.status === 'play' && board.play?.status === 'playing' && board.play.tricks.length < tricks) {
    const seat = board.play.currentPlayer;
    const card = chooseCard(board.play, seat, { level: 'club' });
    match = applyCardPlay(match, seat, card);
    board = currentBoard(match)!;
  }
  if (finish === 'claim') {
    match = applyClaim(match, board.play!.declarer, 8, true);
  } else {
    match = applyConcede(match, board.play!.openingLeader);
  }
  return currentBoard(match)!;
}

function reviewedCards(board: BoardState): number {
  let replay = createPlayState(board.deal, board.play!.contract);
  let reviewed = 0;
  for (const trick of board.play!.tricks) {
    for (const played of trick.cards) {
      if (legalCards(replay, played.seat).length > 1) reviewed += 1;
      replay = applyPlay(replay, played.seat, played.card);
    }
  }
  return reviewed;
}

describe('match analysis', () => {
  it('reviews every card played with more than one legal choice', async () => {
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

    const analysis = await analyseMatch([toSummary(board)]);
    expect(analysis.cardsReviewed).toBe(expectedReviewed);
    expect(analysis.cardsReviewed).toBeGreaterThan(0);
    expect(analysis.boards).toHaveLength(1);
    expect(analysis.boards[0]!.items.length).toBeGreaterThan(0);

    for (const item of analysis.boards[0]!.items) {
      expect(item.tricksLost).toBeGreaterThanOrEqual(1);
      expect(item.verdict).toBe(item.tricksLost >= 2 ? 'blunder' : 'mistake');
      expect(item.bestCard).not.toEqual(item.card);
      expect(item.reason.en.length).toBeGreaterThan(20);
      expect(item.reason.pl.length).toBeGreaterThan(20);
      expect(item.reason.en).not.toBe(item.reason.pl);
      const actualLabel = `${RANK_NAMES[item.card.rank]}${SUIT_SYMBOLS[item.card.suit]}`;
      const bestLabel = `${RANK_NAMES[item.bestCard.rank]}${SUIT_SYMBOLS[item.bestCard.suit]}`;
      expect(item.reason.en).toContain(actualLabel);
      expect(item.reason.en).toContain(bestLabel);
      expect(item.reason.pl).toContain(actualLabel);
      expect(item.reason.pl).toContain(bestLabel);
    }

    for (const seat of ['N', 'E', 'S', 'W'] as const) {
      const counts = analysis.seats[seat];
      const items = analysis.boards[0]!.items.filter((item) => item.seat === seat);
      expect(counts.blunders).toBe(items.filter((item) => item.verdict === 'blunder').length);
      expect(counts.mistakes).toBe(items.filter((item) => item.verdict === 'mistake').length);
      expect(counts.tricksLost).toBe(items.reduce((total, item) => total + item.tricksLost, 0));
    }
  });

  it('does not flag touching cards in the same suit against each other', async () => {
    const boards = [14, 2, 3].map((seed) => toSummary(playBoard(seed)));
    const analysis = await analyseMatch(boards);
    for (const board of analysis.boards) {
      for (const item of board.items) {
        const sameSuitAndTouching =
          item.card.suit === item.bestCard.suit &&
          Math.abs(item.card.rank - item.bestCard.rank) <= 1;
        expect(sameSuitAndTouching).toBe(false);
      }
    }
  });

  it('reports the double-dummy blunder on a known board', async () => {
    const board = playBoard(14);
    const analysis = await analyseMatch([toSummary(board)]);
    const item = analysis.boards[0]!.items.find(
      (entry) => entry.trick === 6 && entry.seat === 'N' && entry.card.suit === 'D' && entry.card.rank === 9
    );
    expect(item).toBeDefined();
    expect(item!.bestCard.suit).toBe('D');
    expect(item!.bestCard.rank).toBe(14);
    expect(item!.tricksLost).toBe(1);
    expect(item!.verdict).toBe('mistake');
    expect(item!.reason.en).toContain('A♦');
    expect(item!.reason.en).toContain('9♦');
    expect(item!.reason.pl).toContain('A♦');
  });

  it('analyses a board that ended in an accepted claim', async () => {
    const board = partialBoard(7, 4, 'claim');
    expect(board.status).toBe('scored');
    expect(board.play?.status).toBe('complete');
    const analysis = await analyseMatch([toSummary(board)]);
    expect(analysis.cardsReviewed).toBe(reviewedCards(board));
    expect(analysis.cardsReviewed).toBeGreaterThan(0);
    expect(analysis.boards[0]!.items.length).toBeGreaterThan(0);
  });

  it('analyses a board that ended in a concession', async () => {
    const board = partialBoard(7, 4, 'concede');
    expect(board.status).toBe('scored');
    expect(board.play?.status).toBe('complete');
    const analysis = await analyseMatch([toSummary(board)]);
    expect(analysis.cardsReviewed).toBe(reviewedCards(board));
    expect(analysis.cardsReviewed).toBeGreaterThan(0);
  });

  it('ignores boards without a completed play', async () => {
    const analysis = await analyseMatch([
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
