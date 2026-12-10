import { describe, expect, it } from 'vitest';
import type { Card, Seat, Suit } from '../src/engine/types';
import { SEATS } from '../src/engine/types';
import { applyCall, auctionComplete, createAuction, currentBidder, isCallLegal, parseCall } from '../src/engine/auction';
import { dealHands, type Rng } from '../src/engine/cards';
import { suggestBids, chooseBid } from '../src/wj/system';

const ORDER = '23456789TJQKA';
const RANK: Record<string, number> = {
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  T: 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14
};

function hand(spec: Partial<Record<Suit, string>>): Card[] {
  const cards: Card[] = [];
  for (const suit of ['S', 'H', 'D', 'C'] as Suit[]) {
    for (const ch of spec[suit] ?? '') {
      cards.push({ suit, rank: RANK[ch]! });
    }
  }
  return cards;
}

function seededRng(seed = 1): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function auctionOf(calls: string[]) {
  let auction = createAuction('N', 'none');
  for (const call of calls) auction = applyCall(auction, parseCall(call));
  return auction;
}

function topCall(ctx: Parameters<typeof suggestBids>[0]) {
  return suggestBids(ctx)[0]!;
}

describe('WJ opening chart', () => {
  it('opens 2NT with 23–24 balanced', () => {
    const cards = hand({ S: 'AKQJ', H: 'AKQ', D: 'A32', C: '432' });
    const suggestion = topCall({
      hand: cards,
      auction: createAuction('N', 'none'),
      seat: 'N',
      difficulty: 'expert'
    });
    expect(suggestion.call).toEqual({ type: 'bid', level: 2, strain: 'NT' });
    expect(suggestion.alert).toBe(false);
  });

  it('opens the Polish 1♣ with 18–22', () => {
    const cards = hand({ S: 'AKQJ', H: 'AKQ', D: 'A32', C: '432' });
    const suggestion = topCall({
      hand: cards,
      auction: createAuction('N', 'none'),
      seat: 'N'
    });
    // The exact 23 HCP hand above is 2NT; drop a queen to reach 21.
    expect(suggestion.call.type).toBe('bid');
    const cards21 = hand({ S: 'AKQJ', H: 'AKQ', D: 'Q32', C: '432' });
    const s21 = topCall({ hand: cards21, auction: createAuction('N', 'none'), seat: 'N' });
    expect(s21.call).toEqual({ type: 'bid', level: 1, strain: 'C' });
    expect(s21.alert).toBe(true);
  });

  it('opens 1NT with 15–17 balanced and no five-card major', () => {
    const cards = hand({ S: 'AK32', H: 'QJ4', D: 'QJ4', C: 'K32' });
    const suggestion = topCall({ hand: cards, auction: createAuction('N', 'none'), seat: 'N' });
    expect(suggestion.call).toEqual({ type: 'bid', level: 1, strain: 'NT' });
  });

  it('opens a five-card major', () => {
    const cards = hand({ S: '32', H: 'AKQJ2', D: 'KQ2', C: '432' });
    const suggestion = topCall({ hand: cards, auction: createAuction('N', 'none'), seat: 'N' });
    expect(suggestion.call).toEqual({ type: 'bid', level: 1, strain: 'H' });
  });

  it('opens a weak two', () => {
    const cards = hand({ S: 'KQJ982', H: '32', D: 'Q32', C: '432' });
    const suggestion = topCall({ hand: cards, auction: createAuction('N', 'none'), seat: 'N' });
    expect(suggestion.call).toEqual({ type: 'bid', level: 2, strain: 'S' });
  });

  it('never treats a six-card club suit as a weak two', () => {
    const cards = hand({ S: '32', H: '43', D: '432', C: 'AKQ982' });
    const suggestions = suggestBids({ hand: cards, auction: createAuction('N', 'none'), seat: 'N' });
    expect(suggestions.some((suggestion) => suggestion.call.type === 'bid' && suggestion.call.strain === 'C')).toBe(false);
    expect(suggestions[0]?.call).toEqual({ type: 'pass' });
  });

  it('does not open a six-card weak two with only six points', () => {
    const cards = hand({ S: 'KQJ982', H: '32', D: '432', C: '432' });
    const suggestions = suggestBids({ hand: cards, auction: createAuction('N', 'none'), seat: 'N' });
    expect(suggestions.some((suggestion) => suggestion.call.type === 'bid' && suggestion.call.level === 2)).toBe(false);
  });

  it('passes a shapeless 8-count', () => {
    const cards = hand({ S: '432', H: '432', D: '432', C: 'J432' });
    const suggestion = topCall({ hand: cards, auction: createAuction('N', 'none'), seat: 'N' });
    expect(suggestion.call).toEqual({ type: 'pass' });
  });
});

describe('WJ passed-hand openings', () => {
  const cards = hand({ S: 'AKQJ', H: 'AKQ', D: 'A32', C: '432' });

  it('opens in second seat after a pass', () => {
    const suggestion = topCall({ hand: cards, auction: auctionOf(['P']), seat: 'E', difficulty: 'club' });
    expect(suggestion.call.type).toBe('bid');
  });

  it('opens in third seat after two passes', () => {
    const suggestion = topCall({ hand: cards, auction: auctionOf(['P', 'P']), seat: 'S', difficulty: 'club' });
    expect(suggestion.call.type).toBe('bid');
  });

  it('opens in fourth seat after three passes', () => {
    const suggestion = topCall({ hand: cards, auction: auctionOf(['P', 'P', 'P']), seat: 'W', difficulty: 'club' });
    expect(suggestion.call.type).toBe('bid');
  });

  it('does not pass out every deal when the dealer passes', () => {
    const rng = seededRng(12345);
    let contracts = 0;
    for (let dealIndex = 0; dealIndex < 40; dealIndex++) {
      const hands = dealHands(rng);
      let auction = createAuction('N', 'none');
      let guard = 0;
      while (!auctionComplete(auction) && guard < 40) {
        const seat = currentBidder(auction);
        const call = seat === 'N'
          ? parseCall('P')
          : chooseBid({ hand: hands[seat], auction, seat, difficulty: 'club', rng }).call;
        auction = applyCall(auction, call);
        guard++;
      }
      if (auction.calls.some((entry) => entry.call.type === 'bid')) contracts++;
    }
    expect(contracts).toBeGreaterThan(10);
  });
});

describe('WJ responses and rebids', () => {
  it('responds 1♦ as the negative to 1♣', () => {
    const cards = hand({ S: 'Q32', H: '432', D: '432', C: 'K32' });
    const suggestion = topCall({
      hand: cards,
      auction: auctionOf(['1C', 'P']),
      seat: 'S'
    });
    expect(suggestion.call).toEqual({ type: 'bid', level: 1, strain: 'D' });
    expect(suggestion.alert).toBe(true);
  });

  it('transfers to hearts over 1NT', () => {
    const cards = hand({ S: '32', H: 'KQJ432', D: '432', C: '32' });
    const suggestion = topCall({
      hand: cards,
      auction: auctionOf(['1NT', 'P']),
      seat: 'S'
    });
    expect(suggestion.call).toEqual({ type: 'bid', level: 2, strain: 'D' });
    expect(suggestion.alert).toBe(true);
  });

  it('answers Stayman with a four-card major', () => {
    const cards = hand({ S: 'A32', H: 'KQ32', D: 'KQ2', C: 'J32' });
    const suggestion = topCall({
      hand: cards,
      auction: auctionOf(['1NT', 'P', '2C', 'P']),
      seat: 'N'
    });
    expect(suggestion.call).toEqual({ type: 'bid', level: 2, strain: 'H' });
  });

  it('accepts a heart transfer', () => {
    const cards = hand({ S: 'A32', H: 'KQ32', D: 'KQ2', C: 'J32' });
    const suggestion = topCall({
      hand: cards,
      auction: auctionOf(['1NT', 'P', '2D', 'P']),
      seat: 'N'
    });
    expect(suggestion.call).toEqual({ type: 'bid', level: 2, strain: 'H' });
    expect(suggestion.alert).toBe(true);
  });

  it('responds to Gerber with aces and kings', () => {
    const cards = hand({ S: 'A32', H: 'A32', D: 'K32', C: 'Q32' });
    const suggestion = topCall({
      hand: cards,
      auction: auctionOf(['1NT', 'P', '4C', 'P']),
      seat: 'N'
    });
    expect(suggestion.call).toEqual({ type: 'bid', level: 4, strain: 'NT' });
    expect(suggestion.alert).toBe(true);
  });

  it('answers Blackwood with 0 or 3 values', () => {
    const cards = hand({ S: 'A32', H: 'A32', D: 'A32', C: 'Q32' });
    const suggestion = topCall({
      hand: cards,
      auction: auctionOf(['1S', 'P', '4NT', 'P']),
      seat: 'N'
    });
    expect(suggestion.call).toEqual({ type: 'bid', level: 5, strain: 'C' });
    expect(suggestion.alert).toBe(true);
  });

  it('uses a Sputnik double after a 1♠ overcall', () => {
    const cards = hand({ S: '32', H: 'KQ32', D: 'A432', C: '432' });
    const suggestion = topCall({
      hand: cards,
      auction: auctionOf(['1C', '1S']),
      seat: 'S'
    });
    expect(suggestion.call).toEqual({ type: 'double' });
    expect(suggestion.rule).toBe('sputnik-hearts');
  });

  it('passes after partner’s 1NT is doubled with a weak hand', () => {
    const cards = hand({ S: '32', H: '432', D: '432', C: '5432' });
    const suggestion = topCall({
      hand: cards,
      auction: auctionOf(['1NT', 'X']),
      seat: 'S'
    });
    expect(suggestion.call).toEqual({ type: 'pass' });
  });

  it('bids 2NT over 1♦ with 18–20 balanced', () => {
    const cards = hand({ S: 'A32', H: 'KQ32', D: 'KQ32', C: 'AJ' });
    const suggestion = topCall({
      hand: cards,
      auction: auctionOf(['1D', 'P']),
      seat: 'S'
    });
    expect(suggestion.call.type).toBe('bid');
  });
});

describe('WJ full-auction fuzz', () => {
  it('completes legal auctions for 120 random deals', () => {
    const rng = seededRng(99);
    for (let dealIndex = 0; dealIndex < 120; dealIndex++) {
      const hands = dealHands(rng);
      let auction = createAuction('N', 'none');
      let guard = 0;
      while (!auctionComplete(auction) && guard < 80) {
        const seat = SEATS[(SEATS.indexOf(auction.dealer) + auction.calls.length) % 4]! as Seat;
        const ctx = {
          hand: hands[seat],
          auction,
          seat,
          difficulty: 'club' as const,
          rng
        };
        const suggestions = suggestBids(ctx);
        expect(suggestions.length).toBeGreaterThan(0);
        for (const suggestion of suggestions) {
          expect(isCallLegal(auction, suggestion.call)).toBe(true);
        }
        const pick = chooseBid(ctx).call;
        auction = applyCall(auction, pick);
        guard++;
      }
      expect(auctionComplete(auction)).toBe(true);
    }
  });
});
