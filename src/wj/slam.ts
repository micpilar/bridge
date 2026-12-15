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
  // 4NT following our own 4♣ Gerber ask is the Gerber ace response (2 aces,
  // 1 king), not a Blackwood ask. The Gerber continuation handles it.
  const previous = previousOurBid(analysis, last.index);
  if (previous && previous.seat === analysis.seat && previous.call.strain === 'C' && previous.call.level === 4) {
    return false;
  }
  // NT openings are not a reason to ignore 4NT: after 1NT–2♦–2♥–4NT the
  // transfer has already named trumps, and trumpFor() resolves it.
  return trumpFor(analysis) != null;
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
  if (values === 5) {
    return [make(bid(5, 'NT'), 5, 'blackwood-5', '5NT — Blackwood response: all five values (four aces and the trump king).', '5BA — odpowiedź Blackwooda: wszystkie pięć wartości (cztery asy i król atu).', true, 0.95)];
  }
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

const GERBER_STEPS = ['D', 'H', 'S', 'NT', 'C', 'D', 'H', 'S'] as const;
type GerberStrain = (typeof GERBER_STEPS)[number];

interface GerberResponseInfo {
  response: { level: number; strain: GerberStrain };
  ask: { level: number; strain: GerberStrain } | null;
}

/** The partner's Gerber response and the next-step king ask, if any. */
function gerberResponseInfo(analysis: Analysis): GerberResponseInfo | null {
  const last = ourLastBid(analysis);
  if (!last || last.seat !== analysis.partner) return null;
  if (last.call.level < 4 || last.call.level > 5) return null;
  if (!GERBER_STEPS.includes(last.call.strain as GerberStrain)) return null;
  const gerber = previousOurBid(analysis, last.index);
  if (!gerber || gerber.seat !== analysis.seat) return null;
  if (gerber.call.strain !== 'C' || gerber.call.level !== 4) return null;
  const index = GERBER_STEPS.indexOf(last.call.strain as GerberStrain);
  const next = index >= 0 ? GERBER_STEPS[index + 1] : undefined;
  if (!next) return null;
  // 5♦ already shows 2 aces and 3 kings; there is nothing left to ask.
  if (last.call.level === 5 && last.call.strain === 'D') return null;
  // The steps wrap from 4NT to 5♣, not back to an illegal 4♣.
  const askLevel = last.call.strain === 'NT' ? last.call.level + 1 : last.call.level;
  return {
    response: { level: last.call.level, strain: last.call.strain as GerberStrain },
    ask: { level: askLevel, strain: next }
  };
}

/** The asker's continuation after any Gerber ace response. */
export function kingAskSuggestions(analysis: Analysis): BidSuggestion[] | null {
  const info = gerberResponseInfo(analysis);
  if (!info || !info.ask) return null;
  const ask = bid(info.ask.level, info.ask.strain);
  return [make(ask, 8, 'gerber-king-ask', `${ask.level}${ask.strain} — Gerber king ask: the next step at the same level asks for kings. (Alert)`, `${ask.level}${ask.strain} — pytanie o króle Gerbera: kolejny szczebel na tym samym poziomie pyta o króle. (Alert)`, true, 0.8)];
}

export function isGerberKingAsk(analysis: Analysis): boolean {
  const last = ourLastBid(analysis);
  if (!last || last.seat !== analysis.partner) return false;
  const response = previousOurBid(analysis, last.index);
  if (!response || response.seat !== analysis.seat) return false;
  const gerber = previousOurBid(analysis, response.index);
  if (!gerber || gerber.seat !== analysis.partner) return false;
  if (gerber.call.strain !== 'C' || gerber.call.level !== 4) return false;
  if (response.call.level < 4 || response.call.level > 5) return false;
  if (!GERBER_STEPS.includes(response.call.strain as GerberStrain)) return false;
  if (response.call.level === 5 && response.call.strain === 'D') return false;
  const index = GERBER_STEPS.indexOf(response.call.strain as GerberStrain);
  const next = GERBER_STEPS[index + 1];
  const askLevel = response.call.strain === 'NT' ? response.call.level + 1 : response.call.level;
  return !!next && last.call.strain === next && last.call.level === askLevel;
}

const BID_STEPS: GerberStrain[] = ['C', 'D', 'H', 'S', 'NT'];

/** The next legal bids above a king ask, in normal auction order. */
function stepsAbove(start: { level: number; strain: GerberStrain }, count: number): { level: number; strain: GerberStrain }[] {
  const steps: { level: number; strain: GerberStrain }[] = [];
  let level = start.level;
  let index = BID_STEPS.indexOf(start.strain);
  while (steps.length < count) {
    index += 1;
    if (index >= BID_STEPS.length) {
      index = 0;
      level += 1;
    }
    steps.push({ level, strain: BID_STEPS[index]! });
  }
  return steps;
}

export function gerberKingResponseSuggestions(analysis: Analysis): BidSuggestion[] {
  const last = ourLastBid(analysis);
  const k = Math.min(kings(analysis.hand), 4);
  const ask = last && last.seat === analysis.partner ? last.call : null;
  const answers = ask && GERBER_STEPS.includes(ask.strain as GerberStrain)
    ? stepsAbove({ level: ask.level, strain: ask.strain as GerberStrain }, 5)
    : stepsAbove({ level: 4, strain: 'H' }, 5);
  const answer = answers[k]!;
  return [make(bid(answer.level, answer.strain), 5, `gerber-kings-${k}`, `${answer.level}${answer.strain} — Gerber king response: ${k} king${k === 1 ? '' : 's'}.`, `${answer.level}${answer.strain} — odpowiedź na pytanie o króle: ${k === 1 ? '1 król' : k >= 2 && k <= 4 ? `${k} króle` : '0 króli'}.`, true, 0.95)];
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
  // The ask must be legal: take the first suit above the response, skipping
  // trumps. A 5♦ response therefore asks with 5♥/5♠, never the illegal 5♣.
  const responseIndex = (['C', 'D', 'H', 'S'] as const).indexOf(last.call.strain);
  const askSuit =
    (['C', 'D', 'H', 'S'] as const)
      .slice(responseIndex + 1)
      .find((suit) => suit !== trump) ?? null;
  if (!askSuit) return null;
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
  if (isGerberKingAsk(analysis)) return gerberKingResponseSuggestions(analysis);
  if (isBlackwoodAsk(analysis)) return blackwoodResponseSuggestions(analysis);
  if (isHoytAsk(analysis)) return blackwoodKingResponse(analysis);
  return null;
}

export function slamContinuation(ctx: BidContext, analysis: Analysis): BidSuggestion[] | null {
  if (!ctx) return null;
  return kingAskSuggestions(analysis) ?? hoytAskSuggestions(analysis);
}
