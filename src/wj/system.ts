import type { BidContext, BidSuggestion } from './core';
import { analyze, chooseFrom, legalSuggestions, make, pass } from './core';
import { openingSuggestions } from './opening';
import { responseToOpening } from './responses';
import { openerRebid } from './rebids';
import { responderRebid } from './responder';
import { slamContinuation, slamResponseSuggestions } from './slam';
import {
  advancePartnerTakeoutDouble,
  competitiveOpenerRebid,
  competitiveOvercall,
  competitiveResponseCandidates,
  isOpponentOvercall,
  opponentSuit,
  partnerTakeoutDouble,
  penaltyDoubleSuggestion,
  stopperInquiryResponses
} from './competitive';
import { callKey, isBid } from '../engine/auction';
import { auctionComplete } from '../engine/auction';
import { stopper } from './core';
import { systemicMeaning } from './meanings';
import { SUIT_SYMBOLS, type Call, type Suit } from '../engine/types';

const STRAIN_ORDER = ['C', 'D', 'H', 'S', 'NT'] as const;

function mergeCandidates(primary: BidSuggestion[], secondary: BidSuggestion[]): BidSuggestion[] {
  return [...primary, ...secondary];
}

/**
 * Transfer, Stayman, Gerber and Blackwood responses are charted for an
 * uncontested auction. Keeping their uncontested explanations after an
 * opponent overcalls would tell the bidder a meaning the chart no longer
 * assigns to that call.
 */
function isUncontestedConvention(suggestion: BidSuggestion): boolean {
  return /transfer|stayman|gerber|blackwood/i.test(suggestion.rule);
}

function dropNoTrumpWithoutStopper(
  suggestions: BidSuggestion[],
  ctx: BidContext,
  their: Suit | null
): BidSuggestion[] {
  if (!their) return suggestions;
  return suggestions.filter((suggestion) => {
    if (suggestion.call.type !== 'bid' || suggestion.call.strain !== 'NT') return true;
    if (stopper(ctx.hand, their)) return true;
    return false;
  });
}

/**
 * Return the WJ Mini suggestions for the current bid, best first.
 *
 * The auction is analysed from our partnership's point of view. Exact
 * sequence matchers cover the PDF. Sequences the chart does not define are
 * treated conservatively: the engine offers the legal descriptive calls it
 * knows and always includes a pass, without inventing a labelled convention.
 */
export function suggestBids(ctx: BidContext): BidSuggestion[] {
  const analysis = analyze(ctx);
  if (auctionComplete(ctx.auction)) {
    return [make(pass(), 1, 'auction-complete', 'Pass — the auction is complete.', 'Pas — licytacja zakończona.', false, 1)];
  }

  const their = opponentSuit(analysis);
  let candidates: BidSuggestion[] = [];
  const noBidsYet = !analysis.calls.some((entry) => entry.call.type === 'bid');

  if (noBidsYet) {
    // A run of passes does not turn the auction competitive. Every seat
    // still evaluates its normal opening, including the fourth hand.
    candidates = openingSuggestions(ctx, analysis);
  } else if (analysis.ourBids.length === 0) {
    // Neither partner nor we have bid. Passes are not "our calls": this is
    // the direct or balancing seat against an opponent opening, including
    // partner's earlier pass, so competitive actions must stay reachable.
    if (partnerTakeoutDouble(analysis)) {
      candidates = advancePartnerTakeoutDouble(ctx, analysis) ?? competitiveOvercall(ctx, analysis);
    } else {
      candidates = competitiveOvercall(ctx, analysis);
    }
  } else if (analysis.currentRole === 'opener') {
    const lastOur = analysis.ourBids[analysis.ourBids.length - 1];
    const partnerBid = lastOur && lastOur.seat === analysis.partner ? lastOur : null;
    if (partnerBid) {
      const slam = slamResponseSuggestions(ctx, analysis);
      const continuation = slamContinuation(ctx, analysis);
      const stopperAnswer = stopperInquiryResponses(ctx, analysis);
      if (slam) candidates = slam;
      else if (continuation) candidates = continuation;
      else if (stopperAnswer) candidates = stopperAnswer;
      else candidates = openerRebid(ctx, analysis);
    } else if (analysis.lastOppCall && isBid(analysis.lastOppCall.call)) {
      candidates = competitiveOpenerRebid(ctx, analysis);
    } else {
      candidates = openerRebid(ctx, analysis);
    }
  } else {
    const weBid = analysis.ourBids.some((item) => item.seat === analysis.seat);
    if (!weBid) {
      const overlay = competitiveResponseCandidates(ctx, analysis);
      const overcalled = isOpponentOvercall(analysis);
      let base = responseToOpening(ctx, analysis);
      if (overcalled && overlay.length > 0) {
        base = base.filter((suggestion) => !isUncontestedConvention(suggestion));
      }
      let merged = mergeCandidates(overlay, base);
      // WJ XVI: after 1NT is doubled, transfers and Stayman are off.
      if (overlay.some((s) => s.rule.startsWith('1NT-X-'))) {
        merged = overlay;
      }
      candidates = merged;
    } else {
      const slam = slamResponseSuggestions(ctx, analysis);
      if (slam) {
        candidates = slam;
      } else if (partnerTakeoutDouble(analysis)) {
        const takeout = advancePartnerTakeoutDouble(ctx, analysis);
        candidates = takeout ?? responderRebid(ctx, analysis);
      } else {
        candidates = responderRebid(ctx, analysis);
      }
    }
  }

  if (isOpponentOvercall(analysis) && their) {
    candidates = dropNoTrumpWithoutStopper(candidates, ctx, their);
  }

  const penalty = penaltyDoubleSuggestion(ctx, analysis);
  if (penalty) candidates = [...candidates, penalty];

  // If partner has just made the final call and no descriptive option exists,
  // make sure pass is available.
  candidates.push(make(pass(), 60, 'pass-default', 'Pass — no better descriptive call.', 'Pas — brak lepszej opisowej odzywki.', false, 0.5));

  const legal = legalSuggestions(ctx, candidates);
  if (!legal.length) {
    return [make(pass(), 1, 'pass-forced', 'Pass — the only legal call.', 'Pas — jedyna dozwolona odzywka.', false, 1)];
  }
  // A call can be reachable from several strength/shape branches. Replace the
  // branch-specific wording with the canonical full-system meaning so the
  // explanation never presents one possible hand as the only meaning.
  return legal.map((suggestion) => {
    const meaning = systemicMeaning(analysis, suggestion.call);
    return meaning
      ? {
          ...suggestion,
          explanation: meaning.en,
          explanationPl: meaning.pl,
          alert: meaning.alert ?? suggestion.alert
        }
      : suggestion;
  });
}

/** Pick a call for a bot or for auto-play. */
export function chooseBid(ctx: BidContext): BidSuggestion {
  const suggestions = suggestBids(ctx);
  const rng = ctx.rng ?? Math.random;
  return chooseFrom(suggestions, rng, ctx.difficulty ?? 'club');
}

export function explainSuggestion(suggestion: BidSuggestion, language: 'en' | 'pl' = 'en'): string {
  return language === 'pl' ? suggestion.explanationPl : suggestion.explanation;
}

/** Validate a human call and return the matching suggestion, if known. */
export function findSuggestion(ctx: BidContext, call: Call): BidSuggestion | null {
  const suggestions = suggestBids(ctx);
  const key = callKey(call);
  return suggestions.find((suggestion) => callKey(suggestion.call) === key) ?? null;
}

export function bidHints(ctx: BidContext, count = 3): BidSuggestion[] {
  const suggestions = suggestBids(ctx);
  return suggestions.slice(0, count);
}

export function alertFor(ctx: BidContext, call: Call): { alert: boolean; explanation: string; explanationPl: string } {
  const suggestion = findSuggestion(ctx, call);
  if (suggestion) {
    return {
      alert: suggestion.alert,
      explanation: suggestion.explanation,
      explanationPl: suggestion.explanationPl
    };
  }
  // The player's hand may not match the branch that normally produces this
  // call. A canonical meaning still lets us disclose the systemic agreement.
  const meaning = systemicMeaning(analyze(ctx), call);
  if (meaning) {
    return {
      alert: meaning.alert ?? true,
      explanation: meaning.en,
      explanationPl: meaning.pl
    };
  }
  if (call.type === 'bid') {
    return {
      alert: false,
      explanation: `${call.level}${call.strain === 'NT' ? 'NT' : SUIT_SYMBOLS[call.strain]} — the player’s own call; no systemic WJ Mini meaning is defined for this sequence.`,
      explanationPl: `${call.level}${call.strain === 'NT' ? 'BA' : SUIT_SYMBOLS[call.strain]} — odzywka gracza; dla tej sekwencji nie zdefiniowano znaczenia systemowego WJ Mini.`
    };
  }
  if (call.type === 'double') {
    return { alert: true, explanation: 'Double — takeout or penalty, according to context.', explanationPl: 'Kontra — wywoławcza lub karna, zależnie od kontekstu.' };
  }
  if (call.type === 'redouble') {
    return { alert: true, explanation: 'Redouble — strength and penalty interest.', explanationPl: 'Rekontra — siła i zainteresowanie kontrą karną.' };
  }
  return { alert: false, explanation: 'Pass.', explanationPl: 'Pas.' };
}

/** The four-strain order used by the bidding box. */
export const BID_STRAINS = STRAIN_ORDER;
