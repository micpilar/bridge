import type {
  AuctionCall,
  AuctionState,
  BidCall,
  BotLevel,
  Call,
  Card,
  Seat,
  Suit,
  Vulnerability
} from '../engine/types';
import { SEATS } from '../engine/types';
import { bidValue, callKey, isBid, isCallLegal, lastBid, lastNonPass } from '../engine/auction';
import { partnerOf, sideOf, suitLength } from '../engine/cards';
import { evaluateHand, type EvaluatedHand } from './evaluate';

export interface BidContext {
  hand: Card[];
  auction: AuctionState;
  seat: Seat;
  vulnerability?: Vulnerability;
  difficulty?: BotLevel;
  rng?: () => number;
}

export interface BidSuggestion {
  call: Call;
  priority: number;
  alert: boolean;
  explanation: string;
  explanationPl: string;
  rule: string;
  confidence: number;
}

export interface OurBid {
  entry: AuctionCall;
  index: number;
  seat: Seat;
  role: 'opener' | 'responder';
  call: BidCall;
}

export interface InterfaceEntry {
  entry: AuctionCall;
  index: number;
  kind: 'bid' | 'double' | 'redouble';
}

export interface Analysis {
  ctx: BidContext;
  hand: Card[];
  features: EvaluatedHand;
  seat: Seat;
  partner: Seat;
  opponents: [Seat, Seat];
  side: 'NS' | 'EW';
  calls: AuctionCall[];
  ourCalls: AuctionCall[];
  oppCalls: AuctionCall[];
  ourBids: OurBid[];
  oppBids: OurBid[];
  opener: Seat | null;
  openerIsMe: boolean;
  partnerOpened: boolean;
  weOpened: boolean;
  currentRole: 'opener' | 'responder' | null;
  noInterference: boolean;
  interference: InterfaceEntry[];
  lastOurCall: AuctionCall | null;
  lastOppCall: AuctionCall | null;
  interferenceBeforeOurFirst: boolean;
  interferenceAfterOpening: boolean;
  fourBid: number;
  vulnerabilities: Vulnerability;
}

export function analyze(ctx: BidContext): Analysis {
  const seat = ctx.seat;
  const partner = partnerOf(seat);
  const side = sideOf(seat);
  const opponents = SEATS.filter((s) => s !== seat && s !== partner) as [Seat, Seat];
  const calls = ctx.auction.calls;
  const ourCalls = calls.filter((entry) => sideOf(entry.seat) === side);
  const oppCalls = calls.filter((entry) => sideOf(entry.seat) !== side);
  const openerEntry = ourCalls.find((entry) => isBid(entry.call)) ?? null;
  const opener = openerEntry?.seat ?? null;
  const ourBids: OurBid[] = [];
  for (let i = 0; i < calls.length; i++) {
    const entry = calls[i]!;
    if (sideOf(entry.seat) !== side || !isBid(entry.call)) continue;
    ourBids.push({
      entry,
      index: i,
      seat: entry.seat,
      role: entry.seat === opener ? 'opener' : 'responder',
      call: entry.call
    });
  }
  const oppBids: OurBid[] = [];
  for (let i = 0; i < calls.length; i++) {
    const entry = calls[i]!;
    if (sideOf(entry.seat) === side || !isBid(entry.call)) continue;
    oppBids.push({
      entry,
      index: i,
      seat: entry.seat,
      role: 'opener',
      call: entry.call
    });
  }
  const interference: InterfaceEntry[] = [];
  for (let i = 0; i < calls.length; i++) {
    const entry = calls[i]!;
    if (sideOf(entry.seat) === side || entry.call.type === 'pass') continue;
    interference.push({ entry, index: i, kind: entry.call.type });
  }
  const firstOurIndex = calls.findIndex((entry) => sideOf(entry.seat) === side);
  const interferenceBeforeOurFirst =
    firstOurIndex < 0
      ? interference.length > 0
      : interference.some((item) => item.index < firstOurIndex);
  const interferenceAfterOpening =
    opener != null && interference.some((item) => item.index > (ourBids[0]?.index ?? -1));
  const noInterference = interference.length === 0;
  const currentRole: 'opener' | 'responder' | null =
    opener == null ? null : opener === seat ? 'opener' : 'responder';
  const lastOurCall =
    [...calls].reverse().find((entry) => sideOf(entry.seat) === side) ?? null;
  const lastOppCall =
    [...oppCalls].reverse().find((entry) => entry.call.type !== 'pass') ?? null;
  return {
    ctx,
    hand: ctx.hand,
    features: evaluateHand(ctx.hand),
    seat,
    partner,
    opponents,
    side,
    calls,
    ourCalls,
    oppCalls,
    ourBids,
    oppBids,
    opener,
    openerIsMe: opener === seat,
    partnerOpened: opener === partner,
    weOpened: opener === seat,
    currentRole,
    noInterference,
    interference,
    lastOurCall,
    lastOppCall,
    interferenceBeforeOurFirst,
    interferenceAfterOpening,
    fourBid: 4,
    vulnerabilities: ctx.vulnerability ?? ctx.auction.vulnerability
  };
}

export function make(
  call: Call,
  priority: number,
  rule: string,
  explanation: string,
  explanationPl: string,
  alert = false,
  confidence = 0.82
): BidSuggestion {
  return { call, priority, rule, explanation, explanationPl, alert, confidence };
}

export function bid(level: number, strain: BidCall['strain']): BidCall {
  return { type: 'bid', level, strain };
}

export function pass(): Call {
  return { type: 'pass' };
}

export function legalSuggestions(ctx: BidContext, candidates: BidSuggestion[]): BidSuggestion[] {
  const seen = new Set<string>();
  return candidates
    .filter((candidate) => isCallLegal(ctx.auction, candidate.call))
    .sort((a, b) => a.priority - b.priority || b.confidence - a.confidence)
    .filter((candidate) => {
      const key = callKey(candidate.call);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function longestSuit(hand: Card[], exclude?: Suit): { suit: Suit; length: number } {
  let best: { suit: Suit; length: number } = { suit: 'C', length: 0 };
  for (const suit of ['S', 'H', 'D', 'C'] as Suit[]) {
    if (suit === exclude) continue;
    const length = suitLength(hand, suit);
    if (length > best.length) best = { suit, length };
  }
  return best;
}

export function longestMajor(hand: Card[]): { suit: 'S' | 'H'; length: number } | null {
  const spades = suitLength(hand, 'S');
  const hearts = suitLength(hand, 'H');
  if (spades >= 5 && spades >= hearts) return { suit: 'S', length: spades };
  if (hearts >= 5) return { suit: 'H', length: hearts };
  return null;
}

export function suitFit(hand: Card[], suit: Suit, minimum = 3): boolean {
  return suitLength(hand, suit) >= minimum;
}

export function topHonors(hand: Card[], suit: Suit): number {
  return hand.filter((card) => card.suit === suit && card.rank >= 13).length;
}

export function hasHonor(hand: Card[], suit: Suit, minRank = 12): boolean {
  return hand.some((card) => card.suit === suit && card.rank >= minRank);
}

export function stopper(hand: Card[], suit: Suit): boolean {
  const cards = hand.filter((card) => card.suit === suit);
  if (cards.some((card) => card.rank === 14 || card.rank === 13)) return true;
  if (cards.some((card) => card.rank === 12) && cards.length >= 2) return true;
  if (cards.some((card) => card.rank === 11) && cards.length >= 3) return true;
  return false;
}

export function quickTrickEstimate(hand: Card[]): number {
  let tricks = 0;
  for (const suit of ['S', 'H', 'D', 'C'] as Suit[]) {
    const cards = hand.filter((card) => card.suit === suit).sort((a, b) => b.rank - a.rank);
    if (cards[0]?.rank === 14) tricks += 1;
    if (cards[1]?.rank === 13) tricks += 1;
    else if (cards[0]?.rank === 13) tricks += 1;
    if (cards[2]?.rank === 12) tricks += 0.5;
  }
  return tricks;
}

export function hasTwoTopHonors(hand: Card[], suit: Suit): boolean {
  const ranks = hand.filter((card) => card.suit === suit).map((card) => card.rank);
  return ranks.filter((rank) => rank >= 13).length >= 2;
}

export function isGameLevel(level: number, strain: BidCall['strain']): boolean {
  if (strain === 'NT') return level >= 3;
  if (strain === 'H' || strain === 'S') return level >= 4;
  return level >= 5;
}

export function nextLegalBidAbove(auction: AuctionState, level: number, strain: BidCall['strain']): BidCall | null {
  const candidate = bid(level, strain);
  const last = lastBid(auction);
  if (!last || bidValue(candidate) > bidValue(last)) return candidate;
  return null;
}

export function lastBidBy(analysis: Analysis, seat: Seat): BidCall | null {
  for (let i = analysis.calls.length - 1; i >= 0; i--) {
    const entry = analysis.calls[i]!;
    if (entry.seat === seat && isBid(entry.call)) return entry.call;
  }
  return null;
}

export function lastCallBy(analysis: Analysis, seat: Seat): AuctionCall | null {
  for (let i = analysis.calls.length - 1; i >= 0; i--) {
    const entry = analysis.calls[i]!;
    if (entry.seat === seat) return entry;
  }
  return null;
}

export function partnerLastBid(analysis: Analysis): BidCall | null {
  return lastBidBy(analysis, analysis.partner);
}

export function weHaveAgreedSuit(analysis: Analysis): Suit | null {
  for (let i = analysis.ourBids.length - 1; i >= 0; i--) {
    const entry = analysis.ourBids[i]!;
    if (entry.call.strain === 'NT') continue;
    const prior = analysis.ourBids
      .slice(0, i)
      .reverse()
      .find((item) => item.call.strain === entry.call.strain);
    if (prior && entry.seat !== prior.seat) return entry.call.strain;
    if (entry.call.level >= 3 && analysis.ourBids.some((item) => item.call.strain === entry.call.strain && item.seat !== entry.seat)) {
      return entry.call.strain;
    }
  }
  return null;
}

export function ourLastBid(analysis: Analysis): OurBid | null {
  return analysis.ourBids[analysis.ourBids.length - 1] ?? null;
}

export function partnerLastOurBid(analysis: Analysis): OurBid | null {
  for (let i = analysis.ourBids.length - 1; i >= 0; i--) {
    if (analysis.ourBids[i]!.seat === analysis.partner) return analysis.ourBids[i]!;
  }
  return null;
}

export function ourLastOurBidBy(analysis: Analysis, seat: Seat): OurBid | null {
  for (let i = analysis.ourBids.length - 1; i >= 0; i--) {
    if (analysis.ourBids[i]!.seat === seat) return analysis.ourBids[i]!;
  }
  return null;
}

export function contractLevel(call: BidCall): number {
  return call.level;
}

export function isMinor(suit: Suit): boolean {
  return suit === 'C' || suit === 'D';
}

export function isMajor(suit: Suit): boolean {
  return suit === 'H' || suit === 'S';
}

export function fitText(analysis: Analysis, suit: Suit): string {
  return `${suitLength(analysis.hand, suit)}-card support`;
}

export function describeHandShape(analysis: Analysis): string {
  const s = analysis.features.shape;
  return `${s.S}-${s.H}-${s.D}-${s.C}`;
}

export function hasVoidOrSingleton(hand: Card[]): boolean {
  return (['S', 'H', 'D', 'C'] as Suit[]).some((suit) => suitLength(hand, suit) <= 1);
}

export function chooseFrom(suggestions: BidSuggestion[], rng: () => number, level: BotLevel = 'club'): BidSuggestion {
  if (suggestions.length === 0) {
    return make(pass(), 99, 'fallback', 'No descriptive call is available.', 'Brak opisowej odzywki.');
  }
  if (level === 'friendly') {
    const pool = suggestions.slice(0, Math.min(3, suggestions.length));
    const roll = rng();
    if (roll < 0.55) return pool[0]!;
    return pool[Math.floor(rng() * pool.length)] ?? pool[0]!;
  }
  if (level === 'club') {
    const pool = suggestions.slice(0, Math.min(2, suggestions.length));
    return rng() < 0.75 ? pool[0]! : (pool[1] ?? pool[0]!);
  }
  return suggestions[0]!;
}

export function formatBid(call: Call): string {
  if (call.type === 'pass') return 'Pass';
  if (call.type === 'double') return 'Double';
  if (call.type === 'redouble') return 'Redouble';
  const bidCall = call as BidCall;
  return `${bidCall.level}${bidCall.strain}`;
}

export function genericExplanation(call: Call, hand: Card[]): { text: string; textPl: string; alert: boolean } {
  if (call.type === 'pass') {
    return { text: 'Pass — no suitable action.', textPl: 'Pas — brak odpowiedniej odzywki.', alert: false };
  }
  if (call.type === 'double') {
    return { text: 'Double — competitive or takeout.', textPl: 'Kontra — konkurencyjna lub wywoławcza.', alert: true };
  }
  if (call.type === 'redouble') {
    return { text: 'Redouble — strength and penalty interest.', textPl: 'Rekontra — siła i zainteresowanie kontrą karną.', alert: true };
  }
  const bidCall = call as BidCall;
  const suit = bidCall.strain;
  if (suit === 'NT') {
    return { text: `${bidCall.level}NT — natural no-trump bid.`, textPl: `${bidCall.level}BA — naturalna odzywka bez atu.`, alert: false };
  }
  const length = suitLength(hand, suit);
  return {
    text: `${bidCall.level}${suit} — natural, ${length}-card suit.`,
    textPl: `${bidCall.level}${suit} — odzywka naturalna: kolor ${length}-kartowy.`,
    alert: false
  };
}
