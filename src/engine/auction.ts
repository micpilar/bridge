import type {
  AuctionCall,
  AuctionState,
  BidCall,
  Call,
  Contract,
  Seat,
  Strain,
  Vulnerability
} from './types';
import { SEATS, STRAINS, SUIT_SYMBOLS } from './types';
import { nextSeat, sideOf } from './cards';

export function createAuction(dealer: Seat, vulnerability: Vulnerability): AuctionState {
  return { dealer, vulnerability, calls: [] };
}

export function currentBidder(auction: AuctionState): Seat {
  return SEATS[(SEATS.indexOf(auction.dealer) + auction.calls.length) % 4]!;
}

export function isBid(call: Call): call is BidCall {
  return call.type === 'bid';
}

export function isPass(call: Call): boolean {
  return call.type === 'pass';
}

export function isDouble(call: Call): boolean {
  return call.type === 'double';
}

export function isRedouble(call: Call): boolean {
  return call.type === 'redouble';
}

export function strainIndex(strain: Strain): number {
  return STRAINS.indexOf(strain);
}

export function bidValue(call: BidCall): number {
  return call.level * 5 + strainIndex(call.strain);
}

export function lastBidIndex(auction: AuctionState): number {
  for (let i = auction.calls.length - 1; i >= 0; i--) {
    if (isBid(auction.calls[i]!.call)) return i;
  }
  return -1;
}

export function lastBid(auction: AuctionState): BidCall | null {
  const index = lastBidIndex(auction);
  return index >= 0 ? (auction.calls[index]!.call as BidCall) : null;
}

export function lastBidder(auction: AuctionState): Seat | null {
  const index = lastBidIndex(auction);
  return index >= 0 ? auction.calls[index]!.seat : null;
}

export function lastNonPassIndex(auction: AuctionState): number {
  for (let i = auction.calls.length - 1; i >= 0; i--) {
    if (auction.calls[i]!.call.type !== 'pass') return i;
  }
  return -1;
}

export function lastNonPass(auction: AuctionState): AuctionCall | null {
  const index = lastNonPassIndex(auction);
  return index >= 0 ? auction.calls[index]! : null;
}

export function trailingPasses(auction: AuctionState): number {
  let count = 0;
  for (let i = auction.calls.length - 1; i >= 0; i--) {
    if (auction.calls[i]!.call.type === 'pass') count++;
    else break;
  }
  return count;
}

export function hasAnyNonPass(auction: AuctionState): boolean {
  return auction.calls.some((call) => call.call.type !== 'pass');
}

export function canBid(auction: AuctionState, bid: BidCall): boolean {
  if (bid.level < 1 || bid.level > 7) return false;
  if (!STRAINS.includes(bid.strain)) return false;
  const last = lastBid(auction);
  return !last || bidValue(bid) > bidValue(last);
}

export function canDouble(auction: AuctionState): boolean {
  const last = lastNonPass(auction);
  if (!last || last.call.type !== 'bid') return false;
  const bidder = last.seat;
  const current = currentBidder(auction);
  return sideOf(bidder) !== sideOf(current);
}

export function canRedouble(auction: AuctionState): boolean {
  const last = lastNonPass(auction);
  if (!last || last.call.type !== 'double') return false;
  const lastBidIndexValue = lastBidIndex(auction);
  if (lastBidIndexValue < 0) return false;
  const bidSeat = auction.calls[lastBidIndexValue]!.seat;
  const current = currentBidder(auction);
  return sideOf(bidSeat) === sideOf(current);
}

export function legalCalls(auction: AuctionState): Call[] {
  const calls: Call[] = [{ type: 'pass' }];
  for (let level = 1; level <= 7; level++) {
    for (const strain of STRAINS) {
      const bid: BidCall = { type: 'bid', level, strain };
      if (canBid(auction, bid)) calls.push(bid);
    }
  }
  if (canDouble(auction)) calls.push({ type: 'double' });
  if (canRedouble(auction)) calls.push({ type: 'redouble' });
  return calls;
}

export function isCallLegal(auction: AuctionState, call: Call): boolean {
  if (call.type === 'pass') return true;
  if (call.type === 'bid') return canBid(auction, call);
  if (call.type === 'double') return canDouble(auction);
  if (call.type === 'redouble') return canRedouble(auction);
  return false;
}

export function auctionComplete(auction: AuctionState): boolean {
  const passes = trailingPasses(auction);
  if (hasAnyNonPass(auction)) return passes >= 3;
  return passes >= 4;
}

export function isPassedOut(auction: AuctionState): boolean {
  return auctionComplete(auction) && !hasAnyNonPass(auction);
}

export function doubledState(auction: AuctionState): 0 | 1 | 2 {
  const bidIndex = lastBidIndex(auction);
  if (bidIndex < 0) return 0;
  let state: 0 | 1 | 2 = 0;
  for (let i = bidIndex + 1; i < auction.calls.length; i++) {
    const call = auction.calls[i]!.call;
    if (call.type === 'double') state = 1;
    if (call.type === 'redouble') state = 2;
  }
  return state;
}

export function getContract(auction: AuctionState): Contract | null {
  if (!auctionComplete(auction)) return null;
  const bidIndex = lastBidIndex(auction);
  if (bidIndex < 0) return null;
  const bid = auction.calls[bidIndex]!.call as BidCall;
  const winningSide = sideOf(auction.calls[bidIndex]!.seat);
  let declarer: Seat | null = null;
  for (let i = 0; i <= bidIndex; i++) {
    const entry = auction.calls[i]!;
    if (
      entry.call.type === 'bid' &&
      entry.call.strain === bid.strain &&
      sideOf(entry.seat) === winningSide
    ) {
      declarer = entry.seat;
      break;
    }
  }
  if (!declarer) return null;
  return {
    level: bid.level,
    strain: bid.strain,
    declarer,
    doubled: doubledState(auction)
  };
}

export function applyCall(
  auction: AuctionState,
  call: Call,
  meta: Pick<AuctionCall, 'alert' | 'explanation' | 'explanationPl'> = {}
): AuctionState {
  if (auctionComplete(auction)) throw new Error('Auction is already complete');
  const seat = currentBidder(auction);
  if (!isCallLegal(auction, call)) throw new Error('Illegal call');
  return {
    ...auction,
    calls: [...auction.calls, { seat, call, ...meta }]
  };
}

export function applyCallForSeat(
  auction: AuctionState,
  seat: Seat,
  call: Call,
  meta: Pick<AuctionCall, 'alert' | 'explanation' | 'explanationPl'> = {}
): AuctionState {
  if (currentBidder(auction) !== seat) throw new Error('Not this seat’s turn');
  return applyCall(auction, call, meta);
}

export function callKey(call: Call): string {
  if (call.type === 'pass') return 'P';
  if (call.type === 'double') return 'X';
  if (call.type === 'redouble') return 'XX';
  const bidCall = call as BidCall;
  return `${bidCall.level}${bidCall.strain}`;
}

export function bidKey(bid: BidCall): string {
  return `${bid.level}${bid.strain}`;
}

export function parseCall(input: string): Call {
  const value = input.trim().toUpperCase();
  if (value === 'P' || value === 'PASS') return { type: 'pass' };
  if (value === 'X' || value === 'DBL' || value === 'DOUBLE') return { type: 'double' };
  if (value === 'XX' || value === 'RDBL' || value === 'REDOUBLE') return { type: 'redouble' };
  const match = /^([1-7])(C|D|H|S|NT)$/.exec(value);
  if (!match) throw new Error(`Invalid call: ${input}`);
  return { type: 'bid', level: Number(match[1]), strain: match[2] as Strain };
}

export function auctionKey(auction: AuctionState): string {
  return auction.calls.map((entry) => `${entry.seat}:${callKey(entry.call)}`).join(' ');
}

export function bidSequence(auction: AuctionState): string {
  return auction.calls
    .filter((entry) => entry.call.type === 'bid')
    .map((entry) => `${entry.seat}:${callKey(entry.call)}`)
    .join(' ');
}

export function contractToString(contract: Contract | null): string {
  if (!contract) return 'Passed out';
  const strain = contract.strain === 'NT' ? 'NT' : contract.strain;
  const suffix = contract.doubled === 2 ? 'XX' : contract.doubled === 1 ? 'X' : '';
  return `${contract.level}${strain}${suffix} by ${contract.declarer}`;
}

export function formatCall(call: Call, style: 'letters' | 'symbols' = 'symbols'): string {
  if (call.type === 'pass') return 'Pass';
  if (call.type === 'double') return 'X';
  if (call.type === 'redouble') return 'XX';
  const bidCall = call as BidCall;
  const strain = bidCall.strain === 'NT' ? 'NT' : style === 'symbols' ? SUIT_SYMBOLS[bidCall.strain] : bidCall.strain;
  return `${bidCall.level}${strain}`;
}

export function formatCallPl(call: Call, style: 'letters' | 'symbols' = 'symbols'): string {
  if (call.type === 'pass') return 'Pas';
  if (call.type === 'double') return 'Ktr.';
  if (call.type === 'redouble') return 'Rktr.';
  const bidCall = call as BidCall;
  const strain = bidCall.strain === 'NT' ? 'BA' : style === 'symbols' ? SUIT_SYMBOLS[bidCall.strain] : bidCall.strain;
  return `${bidCall.level}${strain}`;
}

export function contractSuitSymbol(contract: Contract): string {
  return contract.strain === 'NT' ? 'NT' : SUIT_SYMBOLS[contract.strain];
}

export function firstBidderOfStrain(auction: AuctionState, strain: Strain): Seat | null {
  for (const entry of auction.calls) {
    if (entry.call.type === 'bid' && entry.call.strain === strain) return entry.seat;
  }
  return null;
}

export function nextToActIsDealer(auction: AuctionState): boolean {
  return auction.calls.length === 0;
}

export function canStartPlay(auction: AuctionState): boolean {
  return auctionComplete(auction) && !!getContract(auction);
}

export function sideOfContract(contract: Contract): 'NS' | 'EW' {
  return sideOf(contract.declarer);
}

export function biddingSide(auction: AuctionState): 'NS' | 'EW' | null {
  const bid = lastBid(auction);
  const bidder = lastBidder(auction);
  if (!bid || !bidder) return null;
  return sideOf(bidder);
}

export function openingLeader(contract: Contract): Seat {
  return nextSeat(contract.declarer);
}

export function isAuctionCallEqual(a: Call, b: Call): boolean {
  return callKey(a) === callKey(b);
}
