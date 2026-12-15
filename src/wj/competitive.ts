import type { Analysis, BidContext, BidSuggestion } from './core';
import {
  bid,
  hasHonor,
  make,
  pass,
  stopper,
  topHonors,
  weHaveAgreedSuit
} from './core';
import { isBid, lastBid } from '../engine/auction';
import { suitLength } from '../engine/cards';
import type { Suit } from '../engine/types';

function h(analysis: Analysis): number {
  return analysis.features.hcp;
}

function B(
  level: number,
  strain: 'C' | 'D' | 'H' | 'S' | 'NT',
  priority: number,
  rule: string,
  en: string,
  pl: string,
  alert = false,
  confidence = 0.86
): BidSuggestion {
  return make(bid(level, strain), priority, rule, en, pl, alert, confidence);
}

function X(priority: number, rule: string, en: string, pl: string, confidence = 0.84): BidSuggestion {
  return make({ type: 'double' }, priority, rule, en, pl, true, confidence);
}

function P(priority = 30): BidSuggestion {
  return make(pass(), priority, 'pass', 'Pass — no better competitive action.', 'Pas — brak lepszej odzywki konkurencyjnej.', false, 0.7);
}

/** Number of unbid suits (excluding the opponents' suit) with at least three cards. */
function unbidSupport(analysis: Analysis, theirSuit: Suit): number {
  return (['S', 'H', 'D', 'C'] as Suit[]).filter(
    (suit) => suit !== theirSuit && analysis.features.shape[suit] >= 3
  ).length;
}

function takeoutShape(analysis: Analysis, theirSuit: Suit): boolean {
  return analysis.features.shape[theirSuit] <= 2 && unbidSupport(analysis, theirSuit) >= 2;
}

const STRAIN_ORDER: readonly string[] = ['C', 'D', 'H', 'S', 'NT'];

/** Lowest legal level for `strain` above the last bid, or null if none. */
function lowestLegalLevel(analysis: Analysis, strain: Suit | 'NT', minLevel = 1): number | null {
  let last: { level: number; strain: string } | null = null;
  for (let i = analysis.calls.length - 1; i >= 0; i--) {
    const call = analysis.calls[i]!.call;
    if (isBid(call)) {
      last = call;
      break;
    }
  }
  for (let level = Math.max(1, minLevel); level <= 7; level++) {
    if (!last || level * 5 + STRAIN_ORDER.indexOf(strain) > last.level * 5 + STRAIN_ORDER.indexOf(last.strain)) {
      return level;
    }
  }
  return null;
}

export function opponentSuit(analysis: Analysis): Suit | null {
  // The suit of the opponents' last bid, if it is a suit contract.
  for (let i = analysis.calls.length - 1; i >= 0; i--) {
    const entry = analysis.calls[i]!;
    if (analysis.interference.some((item) => item.index === i) && isBid(entry.call) && entry.call.strain !== 'NT') {
      return entry.call.strain;
    }
  }
  return null;
}

export function isOpponentTakeoutDouble(analysis: Analysis): boolean {
  const last = analysis.calls[analysis.calls.length - 1];
  return !!last && last.call.type === 'double' && analysis.oppCalls.includes(last);
}

export function isOpponentOvercall(analysis: Analysis): boolean {
  const last = analysis.calls[analysis.calls.length - 1];
  return !!last && isBid(last.call) && analysis.oppCalls.includes(last);
}

export function partnerOpened(analysis: Analysis): boolean {
  return analysis.partnerOpened;
}

/** Calls available to the opening side after partner's opening was doubled. */
export function afterPartnerTakeoutDouble(ctx: BidContext, analysis: Analysis): BidSuggestion[] | null {
  const opening = analysis.ourBids[0];
  if (!opening || opening.seat !== analysis.partner) return null;
  const open = opening.call;
  const H = h(analysis);
  const s = analysis.features.shape;
  const suggestions: BidSuggestion[] = [];

  if (open.strain === 'C' && open.level === 1) {
    // WJ XIV: pass is 0–6 with three clubs; 1♦ is 0–6 without three clubs.
    if (H <= 6 && s.C >= 3) {
      suggestions.push(make(pass(), 5, 'X-1C-pass', 'Pass — 0–6 HCP with three-card club support; converts the double.', 'Pas — 0–6 PC z trzema treflami; karze kontrę.', false, 0.95));
    }
    if (H <= 6 && s.C < 3) {
      suggestions.push(B(1, 'D', 5, 'X-1C-1D', '1♦ — negative: 0–6 HCP without three clubs.', '1♦ — negat: 0–6 PC bez trzech trefli.', true, 0.95));
    }
    // WJ XIV has no redouble here: every other response means exactly what it
    // means without the double, so the normal response chart supplies them.
    return suggestions.length ? suggestions : null;
  }

  // WJ XV: after a double of 1♦/1♥/1♠, pass is 0–6, one/two-level responses
  // are unchanged, and redouble is 10+ penalty interest.
  if (H <= 6) {
    suggestions.push(make(pass(), 5, 'X-pass-weak', 'Pass — 0–6 HCP; no constructive response.', 'Pas — 0–6 PC; brak konstruktywnej odpowiedzi.', false, 0.95));
  }
  if (H >= 10) {
    suggestions.push(make({ type: 'redouble' }, 6, 'X-redouble', 'Redouble — 10+ HCP, penalty interest.', 'Rekontra — od 10 PC, zainteresowanie kontrą karną.', true, 0.9));
  }
  return suggestions.length ? suggestions : null;
}

/** WJ XVI: responses after partner's 1NT is doubled. */
export function after1NTDouble(ctx: BidContext, analysis: Analysis): BidSuggestion[] | null {
  const opening = analysis.ourBids[0];
  if (!opening || opening.seat !== analysis.partner || opening.call.strain !== 'NT' || opening.call.level !== 1) return null;
  const H = h(analysis);
  const s = analysis.features.shape;
  const suggestions: BidSuggestion[] = [];
  if (H <= 7) {
    suggestions.push(make(pass(), 5, '1NT-X-pass', 'Pass — 0–7 HCP; partner’s 1NT stands doubled.', 'Pas — 0–7 PC; 1BA partnera pozostaje z kontrą.', false, 0.95));
  }
  if (H >= 8) {
    suggestions.push(make({ type: 'redouble' }, 6, '1NT-X-XX', 'Redouble — 8+ HCP, penalty interest.', 'Rekontra — od 8 PC, zainteresowanie kontrą karną.', true, 0.92));
  }
  if (H >= 8) {
    for (const suit of ['S', 'H', 'D', 'C'] as Suit[]) {
      if (s[suit] >= 5) {
        const level = 2;
        suggestions.push(B(level, suit, 12, `1NT-X-${suit}`, `${level}${suit} — natural, five-card suit, 8+ HCP; not forcing and transfers are off.`, `${level}${suit} — odzywka naturalna: pięciokartowy kolor, od 8 PC; nieforsująca, teksasy wyłączone.`));
      }
    }
    // WJ XVI(d): a jump to the three level is forcing to game, 8+ HCP and a
    // five-card suit. It outranks the redouble so a long suit is shown first.
    for (const suit of ['S', 'H', 'D', 'C'] as Suit[]) {
      if (s[suit] >= 5) {
        suggestions.push(B(3, suit, 4, `1NT-X-3${suit}`, `3${suit} — forcing to game: 8+ HCP and a five-card suit; transfers are off.`, `3${suit} — forsuje do końcówki: od 8 PC i pięciokartowy kolor; teksasy wyłączone.`));
      }
    }
  }
  return suggestions.length ? suggestions : null;
}

/** WJ XVII: responses after an opponent suit overcall. */
export function afterPartnerOvercall(ctx: BidContext, analysis: Analysis): BidSuggestion[] | null {
  if (!analysis.partnerOpened) return null;
  const opening = analysis.ourBids[0];
  if (!opening) return null;
  const their = opponentSuit(analysis);
  if (!their) return null;
  if (analysis.interferenceBeforeOurFirst) return null;
  const theirCall = [...analysis.calls].reverse().find((entry) => analysis.oppCalls.includes(entry) && isBid(entry.call));
  const theirLevel = theirCall && isBid(theirCall.call) ? theirCall.call.level : 1;
  const H = h(analysis);
  const s = analysis.features.shape;
  const openingCall = opening.call;
  const suggestions: BidSuggestion[] = [];

  // Responses must clear the opponent's overcall.
  const unbidMajor: 'S' | 'H' | null =
    their === 'S' ? 'H' : their === 'H' ? 'S' : s.S >= 4 ? 'S' : s.H >= 4 ? 'H' : null;
  const majorLevel = unbidMajor ? lowestLegalLevel(analysis, unbidMajor, 1) : null;

  // Sputnik double and the sputnik-style double with spades.
  if (H >= 7 && their === 'S' && s.H >= 4 && s.S < 4 && openingCall.strain !== 'NT') {
    suggestions.push(X(3, 'sputnik-hearts', 'Double — Sputnik: four hearts, 7+ HCP, forcing one round. (Alert)', 'Kontra — Sputnik: cztery kiery, od 7 PC, forsuje na jedno okrążenie. (Alert)', 0.95));
  }
  if (H >= 7 && their === 'H' && s.S === 4 && openingCall.strain !== 'NT') {
    suggestions.push(X(3, 'double-spades', 'Double — exactly four spades, 7+ HCP, forcing one round. (Alert)', 'Kontra — dokładnie cztery piki, od 7 PC, forsuje na jedno okrążenie. (Alert)', 0.95));
  }
  if (H >= 7 && their === 'H' && s.S >= 5 && majorLevel !== null) {
    suggestions.push(B(majorLevel, 'S', 3, `overcall-${majorLevel}S`, `${majorLevel}♠ — five or six spades, 7+ HCP, forcing one round.`, `${majorLevel}♠ — pięć lub sześć pików, od 7 PC, forsuje na jedno okrążenie.`));
  }

  // Cue-bid of the opponent's suit: stopper inquiry, 12+.
  if (H >= 12) {
    const cue = cueBidAbove(analysis, their);
    if (cue) {
      suggestions.push(
        B(cue.level, cue.strain, 4, 'cue-stopper', `${cue.level}${cue.strain} — cue-bid of the opponent’s suit: forcing, asks for a stopper. (Alert)`, `${cue.level}${cue.strain} — cue-bid koloru przeciwnika: forsuje, pyta o zatrzymanie. (Alert)`, true, 0.9)
      );
    }
  }

  // 1NT/2NT: with a stopper and no four-card major.
  if (H >= 7 && H <= 9 && stopper(analysis.hand, their) && s.S < 4 && s.H < 4) {
    const ntLevel = lowestLegalLevel(analysis, 'NT', theirLevel >= 2 ? 2 : 1);
    if (ntLevel !== null) {
      suggestions.push(B(ntLevel, 'NT', 8, 'overcall-1NT', `${ntLevel}NT — 7–9 HCP, no four-card major, a stopper in the opponent’s suit; not forcing.`, `${ntLevel}BA — 7–9 PC, bez czwórki starszej, zatrzymanie w kolorze przeciwnika; nieforsująca.`));
    }
  }
  if (H >= 10 && H <= 11 && stopper(analysis.hand, their)) {
    const ntLevel = lowestLegalLevel(analysis, 'NT', 2);
    if (ntLevel !== null) {
      suggestions.push(B(ntLevel, 'NT', 8, 'overcall-2NT', `${ntLevel}NT — 10–11 HCP with a stopper in the opponent’s suit; invitational to 3NT.`, `${ntLevel}BA — 10–11 PC z zatrzymaniem w kolorze przeciwnika; inwit do 3BA.`));
    }
  }

  // Natural responses in the unbid major.
  if (unbidMajor && majorLevel !== null && H >= 7 && s[unbidMajor] >= 4) {
    suggestions.push(B(majorLevel, unbidMajor, 10, `overcall-${majorLevel}${unbidMajor}`, `${majorLevel}${unbidMajor} — at least four cards, 7+ HCP; forced above the overcall.`, `${majorLevel}${unbidMajor} — co najmniej cztery karty, od 7 PC; odzywka powyżej wejścia.`));
  }
  if (H >= 10) {
    for (const suit of ['S', 'H', 'D', 'C'] as Suit[]) {
      if (suit === their || suit === unbidMajor || s[suit] < 5) continue;
      const level = lowestLegalLevel(analysis, suit, 2);
      if (level === null) continue;
      suggestions.push(B(level, suit, 12, `overcall-${level}${suit}`, `${level}${suit} — natural, five-card suit, 10+ HCP; forcing one round.`, `${level}${suit} — odzywka naturalna: pięciokartowy kolor, od 10 PC; forsuje na jedno okrążenie.`));
    }
  }

  // Support partner's opening suit.
  const openSuit = openingCall.strain;
  if (openSuit !== 'NT' && s[openSuit] >= 3) {
    if (H >= 10) {
      const level = lowestLegalLevel(analysis, openSuit, 3);
      if (level !== null) {
        suggestions.push(B(level, openSuit, 8, 'overcall-raise', `${level}${openSuit} — 10+ HCP with a fit, invitational or better.`, `${level}${openSuit} — od 10 PC z fitem, inwit lub lepiej.`));
      }
    } else if (H >= 7) {
      const level = lowestLegalLevel(analysis, openSuit, 2);
      if (level !== null && level <= 3) {
        suggestions.push(B(level, openSuit, 10, 'overcall-simple-raise', `${level}${openSuit} — 7–9 HCP with a fit, not forcing.`, `${level}${openSuit} — 7–9 PC z fitem, nieforsująca.`));
      }
    }
  }
  return suggestions.length ? suggestions : null;
}

function cueBidAbove(analysis: Analysis, their: Suit): { level: number; strain: Suit } | null {
  let last: { level: number; strain: string } | null = null;
  for (let i = analysis.calls.length - 1; i >= 0; i--) {
    const entry = analysis.calls[i]!;
    if (isBid(entry.call)) {
      last = entry.call;
      break;
    }
  }
  for (let level = 1; level <= 7; level++) {
    const candidate = { type: 'bid' as const, level, strain: their };
    if (!last || candidate.level * 5 + ['C', 'D', 'H', 'S', 'NT'].indexOf(candidate.strain) > last.level * 5 + ['C', 'D', 'H', 'S', 'NT'].indexOf(last.strain)) {
      return { level, strain: their };
    }
  }
  return null;
}

/** Our overcalls and takeout doubles when the opponents open. */
export function competitiveOvercall(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  const theirEntry = [...analysis.calls].reverse().find((entry) => analysis.oppCalls.includes(entry) && isBid(entry.call));
  if (!theirEntry) return [P(10)];
  const their = theirEntry.call as { type: 'bid'; level: number; strain: 'C' | 'D' | 'H' | 'S' | 'NT' };
  const suggestions: BidSuggestion[] = [];

  if (their.strain === 'NT') {
    // Penalty double against a weak 1NT; a strong 2NT opening (23–24 here)
    // needs a much bigger hand before doubling is credible.
    if (their.level === 1 && H >= 16) {
      suggestions.push(X(4, 'penalty-1NT', 'Double — penalty: 16+ HCP opposite a 1NT opening.', 'Kontra — karna: od 16 PC przeciwko otwarciu 1BA.', 0.9));
    }
    if (their.level >= 2 && H >= 20) {
      suggestions.push(X(4, 'penalty-2NT', `Double — penalty: 20+ HCP opposite a ${their.level}NT opening.`, `Kontra — karna: od 20 PC przeciwko otwarciu ${their.level}BA.`, 0.9));
    }
    for (const suit of ['S', 'H', 'D', 'C'] as Suit[]) {
      if (s[suit] >= 6 && H >= 10) {
        suggestions.push(B(2, suit, 8, `overcall-2${suit}`, `2${suit} — natural, six-card suit, 10+ HCP.`, `2${suit} — odzywka naturalna: sześciokartowy kolor, od 10 PC.`));
      }
    }
    suggestions.push(P(20));
    return suggestions;
  }

  if (their.strain === 'C' && their.level === 2) {
    // Strong 2♣: intervene only with a very good suit.
    for (const suit of ['S', 'H', 'D', 'C'] as Suit[]) {
      if (s[suit] >= 6 && H >= 12 && topHonors(analysis.hand, suit) >= 2) {
        suggestions.push(B(2, suit, 12, `overcall-2C-2${suit}`, `2${suit} — natural, a good six-card suit, 12+ HCP.`, `2${suit} — odzywka naturalna: dobry sześciokart, od 12 PC.`));
      }
    }
    suggestions.push(P(5));
    return suggestions;
  }

  // Takeout double: 12+ with short cards in their suit and support for the unbid suits.
  if (H >= 12 && takeoutShape(analysis, their.strain)) {
    suggestions.push(X(5, 'takeout-double', `Double — takeout: 12+ HCP, short ${their.strain}, support for the unbid suits.`, `Kontra — wywoławcza: od 12 PC, krótkość w kolorze przeciwnika, fit w pozostałych kolorach.`, 0.9));
  }

  // 1NT overcall: 15–18 with a stopper.
  if (their.level === 1 && H >= 15 && H <= 18 && stopper(analysis.hand, their.strain) && analysis.features.balanced) {
    suggestions.push(B(1, 'NT', 6, 'overcall-1NT', '1NT — 15–18 balanced with a stopper in the opponent’s suit.', '1BA — 15–18 PC, zrównoważony, z zatrzymaniem w kolorze przeciwnika.'));
  }

  // Simple overcall: a five-card suit at the one-level or six-card at the two-level.
  for (const suit of ['S', 'H', 'D', 'C'] as Suit[]) {
    if (suit === their.strain) continue;
    if (s[suit] >= 5 && H >= 8 && H <= 17) {
      const level = their.level === 1 && suit !== 'C' ? 1 : 2;
      const ok = level === 1 || s[suit] >= 6 || (H >= 12 && topHonors(analysis.hand, suit) >= 2);
      if (ok && hasHonor(analysis.hand, suit, 12)) {
        const strengthEn =
          level === 1 ? '8–17 HCP' : s[suit] >= 6 ? '8–17 HCP' : '12–17 HCP with two top honours';
        const strengthPl =
          level === 1 ? '8–17 PC' : s[suit] >= 6 ? '8–17 PC' : '12–17 PC z dwiema starszymi figurami';
        suggestions.push(B(level, suit, 10, `overcall-${level}${suit}`, `${level}${suit} — natural overcall: ${s[suit]}-card suit, ${strengthEn}.`, `${level}${suit} — naturalne wejście: ${s[suit]}-kartowy kolor, ${strengthPl}.`));
      }
    }
  }

  // Weak jump overcall.
  if (their.level === 1) {
    for (const suit of ['S', 'H', 'D'] as Suit[]) {
      if (s[suit] >= 6 && H >= 5 && H <= 10 && suit !== their.strain) {
        suggestions.push(B(2, suit, 14, `jump-overcall-${suit}`, `2${suit} — weak jump overcall: six-card suit, 5–10 HCP.`, `2${suit} — wejście zaporowe: sześciokartowy kolor, 5–10 PC.`, false, 0.8));
      }
    }
  }

  if (suggestions.length === 0) {
    suggestions.push(P(10));
  }
  return suggestions;
}

/** Opener's continuation after partner passes and the opponents compete. */
export function competitiveOpenerRebid(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  const opening = analysis.ourBids.find((item) => item.seat === analysis.seat);
  const their = opponentSuit(analysis);
  const suggestions: BidSuggestion[] = [];
  if (!opening) return [P(20)];
  const openSuit = opening.call.strain;

  if (their) {
    if (H >= 12 && s[their] <= 2 && unbidSupport(analysis, their) >= 2) {
      suggestions.push(X(5, 'reopen-double', `Double — reopening takeout: 12+ HCP, short ${their}, support for the unbid suits.`, `Kontra — wywoławcza wznawiająca: od 12 PC, krótkość w kolorze przeciwnika, fit w pozostałych kolorach.`, 0.88));
    }
    if (openSuit !== 'NT' && s[openSuit] >= 6) {
      const level = lowestLegalLevel(analysis, openSuit, 2);
      if (level !== null) {
        suggestions.push(B(level, openSuit, 8, 'rebid-six', `${level}${openSuit} — rebid of the six-card opening suit.`, `${level}${openSuit} — powtórzenie sześciokartowego koloru otwarcia.`));
      }
    }
    if (openSuit === 'NT' && stopper(analysis.hand, their) && H >= 15) {
      const level = lowestLegalLevel(analysis, 'NT', 2);
      if (level !== null) {
        suggestions.push(B(level, 'NT', 8, 'rebid-NT', `${level}NT — 15+ HCP with a stopper in the opponent’s suit.`, `${level}BA — od 15 PC z zatrzymaniem w kolorze przeciwnika.`));
      }
    }
  }
  if (suggestions.length === 0) suggestions.push(P(20));
  return suggestions;
}

/** Opener's answers to responder's cue-bid stopper inquiry (WJ XVIII). */
export function stopperInquiryResponses(ctx: BidContext, analysis: Analysis): BidSuggestion[] | null {
  const their = opponentSuit(analysis);
  if (!their) return null;
  const partnerBid = analysis.ourBids[analysis.ourBids.length - 1];
  if (!partnerBid || partnerBid.seat !== analysis.partner) return null;
  if (partnerBid.call.strain !== their) return null;
  const opening = analysis.ourBids[0];
  if (!opening || opening.seat !== analysis.seat) return null;
  const openSuit = opening.call.strain;
  const H = h(analysis);
  const s = analysis.features.shape;
  const suggestions: BidSuggestion[] = [];

  if (openSuit === 'NT') {
    const ntLevel = lowestLegalLevel(analysis, 'NT', 3);
    if (ntLevel !== null) {
      suggestions.push(B(ntLevel, 'NT', 5, 'stopper-3NT', `${ntLevel}NT — the stopper is held; to play.`, `${ntLevel}BA — zatrzymanie jest; kontrakt.`));
    }
    return suggestions.length ? suggestions : null;
  }

  if (stopper(analysis.hand, their)) {
    const ntLevel = lowestLegalLevel(analysis, 'NT', 2);
    if (ntLevel !== null) {
      suggestions.push(B(ntLevel, 'NT', 5, 'stopper-NT', `${ntLevel}NT — stopper in the opponent’s suit; suggests no-trump.`, `${ntLevel}BA — zatrzymanie w kolorze przeciwnika; propozycja bez atu.`));
    }
  }
  if (s[openSuit] >= 6 && H >= 15 && s[their] <= 2) {
    const cue = lowestLegalLevel(analysis, their, 2);
    if (cue !== null) {
      suggestions.push(B(cue, their, 8, 'stopper-shortness', `${cue}${their} — 15–17 HCP with a six-card suit and shortness in the opponent’s suit.`, `${cue}${their} — 15–17 PC z sześciokartowym kolorem i krótkością w kolorze przeciwnika.`));
    }
  }
  if (s[openSuit] >= 5 && s.C >= 4 && openSuit !== 'C') {
    const clubLevel = lowestLegalLevel(analysis, 'C', 3);
    if (clubLevel !== null) {
      suggestions.push(B(clubLevel, 'C', 10, 'stopper-3C', `${clubLevel}♣ — five-card opening suit and four or five clubs, no stopper.`, `${clubLevel}♣ — pięciokartowy kolor otwarcia i cztery lub pięć trefli, brak zatrzymania.`));
    }
  }
  if (s[openSuit] >= 5) {
    const suitLevel = lowestLegalLevel(analysis, openSuit, 3);
    if (suitLevel !== null) {
      suggestions.push(B(suitLevel, openSuit, 12, 'stopper-3D', `${suitLevel}${openSuit} — five-card opening suit, no stopper in the opponent’s suit.`, `${suitLevel}${openSuit} — pięciokartowy kolor otwarcia, brak zatrzymania w kolorze przeciwnika.`));
    }
  }
  return suggestions.length ? suggestions : null;
}

/** Our side's penalty/doubles when the opponents have bid beyond our comfort. */
export function penaltyDoubleSuggestion(ctx: BidContext, analysis: Analysis): BidSuggestion | null {
  const last = analysis.calls[analysis.calls.length - 1];
  if (!last || !analysis.oppCalls.includes(last) || !isBid(last.call)) return null;
  const call = last.call;
  if (call.level < 3) return null;
  const H = h(analysis);
  if (call.strain === 'NT') {
    if (H >= 15) return X(10, 'penalty-3NT', 'Double — penalty: strong balanced hand against their no-trump.', 'Kontra — karna: silna zrównoważona ręka przeciwko ich bez atu.', 0.8);
    return null;
  }
  const theirLength = suitLength(analysis.hand, call.strain);
  if (theirLength >= 4 && H >= 10) {
    return X(12, 'penalty-suit', `Double — penalty: four or more trumps and 10+ HCP behind the bidder.`, `Kontra — karna: co najmniej cztery atuty i od 10 PC za licytującym.`, 0.78);
  }
  return null;
}

export function competitiveResponseCandidates(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const candidates: BidSuggestion[] = [];
  if (isOpponentTakeoutDouble(analysis)) {
    const doubled = afterPartnerTakeoutDouble(ctx, analysis);
    if (doubled) candidates.push(...doubled);
    const nt = after1NTDouble(ctx, analysis);
    if (nt) candidates.push(...nt);
  }
  if (isOpponentOvercall(analysis)) {
    const overcall = afterPartnerOvercall(ctx, analysis);
    if (overcall) candidates.push(...overcall);
  }
  return candidates;
}

export function isCueBidOfOpponent(analysis: Analysis): boolean {
  const their = opponentSuit(analysis);
  if (!their) return false;
  const last = analysis.ourBids[analysis.ourBids.length - 1];
  return !!last && last.call.strain === their;
}

/** Partner's last non-pass call was a takeout double; we must choose a suit. */
export function partnerTakeoutDouble(analysis: Analysis): boolean {
  for (let i = analysis.calls.length - 1; i >= 0; i--) {
    const entry = analysis.calls[i]!;
    if (entry.call.type === 'pass') continue;
    return entry.seat === analysis.partner && entry.call.type === 'double';
  }
  return false;
}

export function advancePartnerTakeoutDouble(ctx: BidContext, analysis: Analysis): BidSuggestion[] | null {
  if (!partnerTakeoutDouble(analysis)) return null;
  const H = h(analysis);
  const s = analysis.features.shape;
  const their = opponentSuit(analysis);
  const suggestions: BidSuggestion[] = [];
  if (!their) return null;

  if (s[their] >= 5 && H >= 10) {
    suggestions.push(make(pass(), 4, 'takeout-penalty-pass', `Pass — penalty: five trumps in their suit and 10+ HCP; converts partner’s takeout double.`, `Pas — karna: pięć atutów w kolorze przeciwnika i od 10 PC; zamienia kontrę wywoławczą partnera na karną.`, true, 0.9));
  }
  if (H >= 12) {
    const cue = cueBidAbove(analysis, their);
    if (cue) {
      suggestions.push(B(cue.level, cue.strain, 6, 'takeout-cue', `${cue.level}${cue.strain} — cue-bid: 12+ HCP, forcing; partner should describe their hand.`, `${cue.level}${cue.strain} — cue-bid: od 12 PC, forsuje; partner opisuje rękę.`, true, 0.85));
    }
  }
  if (stopper(analysis.hand, their) && H >= 8 && H <= 11 && s.S < 4 && s.H < 4) {
    suggestions.push(B(1, 'NT', 8, 'takeout-1NT', '1NT — 8–11 HCP with a stopper in their suit, no four-card major.', '1BA — 8–11 PC z zatrzymaniem w ich kolorze, bez czwórki starszej.'));
  }

  const order: Suit[] = ['S', 'H', 'D', 'C'];
  const suits = order
    .filter((suit) => suit !== their)
    .sort((a, b) => s[b] - s[a]);
  const longest = suits[0];
  if (longest) {
    const length = s[longest];
    if (H >= 9 && H <= 11 && length >= 4) {
      suggestions.push(B(2, longest, 10, `takeout-jump-${longest}`, `2${longest} — 9–11 HCP with a ${length}-card suit; invitational.`, `2${longest} — 9–11 PC z ${length}-kartowym kolorem; inwit.`));
    }
    if (length >= 3) {
      suggestions.push(B(1, longest, 12, `takeout-1${longest}`, `1${longest} — 0–8 HCP, the longest unbid suit.`, `1${longest} — 0–8 PC, najdłuższy z pozostałych kolorów.`));
    }
  }
  if (suggestions.length === 0) suggestions.push(P(20));
  return suggestions;
}

export function agreedSuitFallback(analysis: Analysis): Suit | null {
  return weHaveAgreedSuit(analysis);
}
