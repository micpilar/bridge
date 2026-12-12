import type { Analysis, BidContext, BidSuggestion } from './core';
import { bid, make, ourLastBid, weHaveAgreedSuit } from './core';
import type { Card, Suit } from '../engine/types';

function aces(hand: Card[]): number {
  return hand.filter((card) => card.rank === 14).length;
}

function kings(hand: Card[]): number {
  return hand.filter((card) => card.rank === 13).length;
}

function sideKings(hand: Card[], trump: Suit | null): number {
  return hand.filter((card) => card.rank === 13 && card.suit !== trump).length;
}

function trumpFor(analysis: Analysis): Suit | null {
  const agreed = weHaveAgreedSuit(analysis);
  if (agreed) return agreed;
  // Blackwood names the last suit bid by either partner as trumps.
  for (let i = analysis.ourBids.length - 1; i >= 0; i--) {
    const call = analysis.ourBids[i]!.call;
    if (call.strain !== 'NT') return call.strain;
  }
  return null;
}

function previousOurBid(analysis: Analysis, beforeIndex: number) {
  for (let i = analysis.ourBids.length - 1; i >= 0; i--) {
    const item = analysis.ourBids[i]!;
    if (item.index < beforeIndex) return item;
  }
  return null;
}

function isNtContext(analysis: Analysis): boolean {
  const first = analysis.ourBids[0];
  return !!first && first.call.strain === 'NT';
}

function isGerberAskCandidate(analysis: Analysis): boolean {
  const last = ourLastBid(analysis);
  if (!last || last.call.strain !== 'C' || last.call.level !== 4) return false;
  if (isNtContext(analysis)) return true;
  return weHaveAgreedSuit(analysis) != null;
}

function isBlackwoodAskCandidate(analysis: Analysis): boolean {
  const last = ourLastBid(analysis);
  if (!last || last.call.strain !== 'NT' || last.call.level !== 4) return false;
  return trumpFor(analysis) != null && !isNtContext(analysis);
}

export function isGerberAsk(analysis: Analysis): boolean {
  const last = ourLastBid(analysis);
  return !!last && last.seat === analysis.partner && isGerberAskCandidate(analysis);
}

export function isBlackwoodAsk(analysis: Analysis): boolean {
  const last = ourLastBid(analysis);
  return !!last && last.seat === analysis.partner && isBlackwoodAskCandidate(analysis);
}

const GERBER_FIVE_DIAMONDS = {
  en: '5♦ — Gerber response: 2 aces and 3 kings; or an unusual 3-ace hand (with three aces, agree a suit and use Blackwood).',
  pl: '5♦ — odpowiedź Gerbera: 2 asy i 3 króle; albo nietypowa ręka z trzema asami (z trzema asami uzgodnij kolor i użyj Blackwooda).'
};

export function gerberResponseSuggestions(analysis: Analysis): BidSuggestion[] {
  const a = aces(analysis.hand);
  const k = kings(analysis.hand);
  if (a === 0) {
    return [make(bid(4, 'D'), 5, 'gerber-0', '4♦ — Gerber response: 0 aces.', '4♦ — odpowiedź Gerbera: 0 asów.', true, 0.98)];
  }
  if (a === 1) {
    return [make(bid(4, 'H'), 5, 'gerber-1', '4♥ — Gerber response: 1 ace.', '4♥ — odpowiedź Gerbera: 1 as.', true, 0.98)];
  }
  if (a === 2) {
    if (k === 0) return [make(bid(4, 'S'), 5, 'gerber-2-0', '4♠ — Gerber response: 2 aces and 0 kings.', '4♠ — odpowiedź Gerbera: 2 asy i 0 króli.', true, 0.98)];
    if (k === 1) return [make(bid(4, 'NT'), 5, 'gerber-2-1', '4NT — Gerber response: 2 aces and 1 king.', '4BA — odpowiedź Gerbera: 2 asy i 1 król.', true, 0.98)];
    if (k === 2) return [make(bid(5, 'C'), 5, 'gerber-2-2', '5♣ — Gerber response: 2 aces and 2 kings.', '5♣ — odpowiedź Gerbera: 2 asy i 2 króle.', true, 0.98)];
    return [make(bid(5, 'D'), 5, 'gerber-2-3', GERBER_FIVE_DIAMONDS.en, GERBER_FIVE_DIAMONDS.pl, true, 0.98)];
  }
  return [make(bid(5, 'D'), 20, 'gerber-3', GERBER_FIVE_DIAMONDS.en, GERBER_FIVE_DIAMONDS.pl, true, 0.5)];
}

export function blackwoodResponseSuggestions(analysis: Analysis): BidSuggestion[] {
  const trump = trumpFor(analysis);
  const a = aces(analysis.hand);
  const trumpKing = trump ? analysis.hand.some((card) => card.suit === trump && card.rank === 13) : false;
  const values = a + (trumpKing ? 1 : 0);
  const queen = trump ? analysis.hand.some((card) => card.suit === trump && card.rank === 12) : false;
  const sk = sideKings(analysis.hand, trump);
  if (values === 0 || values === 3) {
    return [make(bid(5, 'C'), 5, 'blackwood-0-3', '5♣ — Blackwood response: 0 or 3 of the five values (four aces plus the trump king).', '5♣ — odpowiedź Blackwooda: 0 lub 3 wartości z pięciu (cztery asy plus król atu).', true, 0.95)];
  }
  if (values === 1 || values === 4) {
    return [make(bid(5, 'D'), 5, 'blackwood-1-4', '5♦ — Blackwood response: 1 or 4 of the five values.', '5♦ — odpowiedź Blackwooda: 1 lub 4 wartości z pięciu.', true, 0.95)];
  }
  if (!queen) {
    return [make(bid(5, 'H'), 5, 'blackwood-2-noQ', '5♥ — Blackwood response: 2 of the five values, without the trump queen.', '5♥ — odpowiedź Blackwooda: 2 wartości z pięciu, bez damy atu.', true, 0.95)];
  }
  if (sk === 0) {
    return [make(bid(5, 'S'), 5, 'blackwood-2-Q', '5♠ — Blackwood response: 2 of the five values with the trump queen, no side king.', '5♠ — odpowiedź Blackwooda: 2 wartości z pięciu z damą atu, bez bocznego króla.', true, 0.95)];
  }
  if (sk === 1) {
    return [make(bid(5, 'NT'), 5, 'blackwood-2-Q-1', '5NT — Blackwood response: 2 of the five values, trump queen and 1 side king.', '5BA — odpowiedź Blackwooda: 2 wartości z pięciu, dama atu i jeden boczny król.', true, 0.95)];
  }
  if (sk === 2) {
    return [make(bid(6, 'C'), 5, 'blackwood-2-Q-2', '6♣ — Blackwood response: 2 of the five values, trump queen and 2 side kings.', '6♣ — odpowiedź Blackwooda: 2 wartości z pięciu, dama atu i dwa boczne króle.', true, 0.95)];
  }
  return [make(bid(6, 'D'), 5, 'blackwood-2-Q-3', '6♦ — Blackwood response: 2 of the five values, trump queen and 3 side kings.', '6♦ — odpowiedź Blackwooda: 2 wartości z pięciu, dama atu i trzy boczne króle.', true, 0.95)];
}

/** The asker's continuation after a 4♦/4♥ Gerber response. */
export function kingAskSuggestions(analysis: Analysis): BidSuggestion[] | null {
  const last = ourLastBid(analysis);
  if (!last || last.seat !== analysis.partner || last.call.level !== 4) return null;
  if (last.call.strain !== 'D' && last.call.strain !== 'H') return null;
  const prior = previousOurBid(analysis, last.index);
  if (!prior || prior.seat !== analysis.seat) return null;
  if (prior.call.strain !== 'C' || prior.call.level !== 4) return null;
  const ask = last.call.strain === 'D' ? bid(4, 'H') : bid(4, 'S');
  return [make(ask, 8, 'gerber-king-ask', `${ask.level}${ask.strain} — Gerber king ask: the next step at the same level asks for kings. (Alert)`, `${ask.level}${ask.strain} — pytanie o króle Gerbera: kolejny szczebel na tym samym poziomie pyta o króle. (Alert)`, true, 0.8)];
}

export function isGerberKingAsk(analysis: Analysis): boolean {
  const last = ourLastBid(analysis);
  if (!last || last.seat !== analysis.partner || last.call.level !== 4) return false;
  if (last.call.strain !== 'H' && last.call.strain !== 'S') return false;
  const prior = previousOurBid(analysis, last.index);
  if (!prior || prior.seat !== analysis.seat) return false;
  if (prior.call.level !== 4) return false;
  if (prior.call.strain !== 'D' && prior.call.strain !== 'H') return false;
  const ask = previousOurBid(analysis, prior.index);
  return !!ask && ask.seat === analysis.partner && ask.call.strain === 'C' && ask.call.level === 4;
}

export function gerberKingResponseSuggestions(analysis: Analysis): BidSuggestion[] {
  const k = kings(analysis.hand);
  const answers: { level: number; strain: 'NT' | 'C' | 'D' | 'H' | 'S' }[] = [
    { level: 4, strain: 'NT' },
    { level: 5, strain: 'C' },
    { level: 5, strain: 'D' },
    { level: 5, strain: 'H' },
    { level: 5, strain: 'S' }
  ];
  const answer = answers[Math.min(k, 4)]!;
  return [make(bid(answer.level, answer.strain), 5, `gerber-kings-${k}`, `${answer.level}${answer.strain} — Gerber king response: ${Math.min(k, 4)} king${k === 1 ? '' : 's'}.`, `${answer.level}${answer.strain} — odpowiedź na pytanie o króle: ${k === 1 ? '1 król' : k >= 2 && k <= 4 ? `${Math.min(k, 4)} króle` : '0 króli'}.`, true, 0.95)];
}

/** The asker's continuation after a 5♣/5♦ Blackwood response. */
export function hoytAskSuggestions(analysis: Analysis): BidSuggestion[] | null {
  const last = ourLastBid(analysis);
  if (!last || last.seat !== analysis.partner || last.call.level !== 5) return null;
  if (last.call.strain !== 'C' && last.call.strain !== 'D') return null;
  const prior = previousOurBid(analysis, last.index);
  if (!prior || prior.seat !== analysis.seat) return null;
  if (prior.call.strain !== 'NT' || prior.call.level !== 4) return null;
  const trump = trumpFor(analysis);
  const candidates: ('C' | 'D' | 'H' | 'S')[] = ['C', 'D', 'H', 'S'];
  const askSuit = candidates.find((suit) => suit !== trump && suit !== last.call.strain) ?? 'H';
  const ask = bid(5, askSuit);
  return [make(ask, 8, 'hoyt-ask', `${ask.level}${askSuit} — Hoyt: asking for kings; the next suit at the five-level is the ask. (Alert)`, `${ask.level}${askSuit} — Hoyt: pytanie o króle; kolejny kolor na wysokości pięciu to pytanie. (Alert)`, true, 0.8)];
}

export function isHoytAsk(analysis: Analysis): boolean {
  const last = ourLastBid(analysis);
  if (!last || last.seat !== analysis.partner || last.call.level !== 5) return false;
  const prior = previousOurBid(analysis, last.index);
  if (!prior || prior.seat !== analysis.seat || prior.call.level !== 5) return false;
  if (prior.call.strain !== 'C' && prior.call.strain !== 'D') return false;
  const ask = previousOurBid(analysis, prior.index);
  return !!ask && ask.seat === analysis.partner && ask.call.strain === 'NT' && ask.call.level === 4;
}

export function blackwoodKingResponse(analysis: Analysis): BidSuggestion[] {
  const trump = trumpFor(analysis);
  const k = sideKings(analysis.hand, trump);
  const answers: { level: number; strain: 'NT' | 'C' | 'D' | 'H' | 'S' }[] = [
    { level: 5, strain: 'NT' },
    { level: 6, strain: 'C' },
    { level: 6, strain: 'D' },
    { level: 6, strain: 'H' },
    { level: 6, strain: 'S' }
  ];
  const answer = answers[Math.min(Math.max(k, 0), 4)]!;
  return [make(bid(answer.level, answer.strain), 5, `hoyt-${k}`, `${answer.level}${answer.strain} — Hoyt response: ${Math.min(Math.max(k, 0), 4)} side king${k === 1 ? '' : 's'}.`, `${answer.level}${answer.strain} — odpowiedź Hoyta: ${k === 1 ? '1 boczny król' : k === 0 ? '0 bocznych króli' : `${k} boczne króle`}.`, true, 0.9)];
}

export function slamResponseSuggestions(ctx: BidContext, analysis: Analysis): BidSuggestion[] | null {
  if (isGerberAsk(analysis)) return gerberResponseSuggestions(analysis);
  if (isBlackwoodAsk(analysis)) return blackwoodResponseSuggestions(analysis);
  if (isGerberKingAsk(analysis)) return gerberKingResponseSuggestions(analysis);
  if (isHoytAsk(analysis)) return blackwoodKingResponse(analysis);
  return null;
}

export function slamContinuation(ctx: BidContext, analysis: Analysis): BidSuggestion[] | null {
  if (!ctx) return null;
  return kingAskSuggestions(analysis) ?? hoytAskSuggestions(analysis);
}
