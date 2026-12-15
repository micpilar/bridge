import type { Analysis, BidContext, BidSuggestion } from './core';
import {
  bid,
  hasHonor,
  isMajor,
  longestMajor,
  make,
  pass,
  stopper,
  suitFit,
  topHonors
} from './core';
import { callKey } from '../engine/auction';
import { suitLength, sideOf } from '../engine/cards';
import type { Card, Seat, Suit } from '../engine/types';

function fit(hand: Card[], suit: Suit, min = 3): boolean {
  return suitLength(hand, suit) >= min;
}

function hcp(analysis: Analysis): number {
  return analysis.features.hcp;
}

function shape(analysis: Analysis): string {
  const s = analysis.features.shape;
  return `${s.S}-${s.H}-${s.D}-${s.C}`;
}

function majorResponse(
  ctx: BidContext,
  analysis: Analysis,
  suits: { S: number; H: number },
  flexibility = true
): BidSuggestion[] {
  const hand = ctx.hand;
  const h = hcp(analysis);
  if (suits.H >= 4 && (suits.H >= suits.S || suits.S < 4)) {
    if (h >= 12 && suits.H >= 5 && flexibility) {
      return [
        make(bid(2, 'H'), 15, 'jump-2H-GF', '2♥ — 12+ HCP and at least five hearts, forcing to game.', '2♥ — od 12 PC i co najmniej pięć kierów, forsuje do końcówki.', false, 0.85)
      ];
    }
    return [
      make(bid(1, 'H'), 10, '1H-response', '1♥ — at least four hearts, 7+ HCP, forcing one round.', '1♥ — co najmniej cztery kiery, od 7 PC, forsuje na jedno okrążenie.', false, 0.9)
    ];
  }
  if (suits.S >= 4) {
    if (h >= 12 && suits.S >= 5 && flexibility) {
      return [
        make(bid(2, 'S'), 15, 'jump-2S-GF', '2♠ — 12+ HCP and at least five spades, forcing to game.', '2♠ — od 12 PC i co najmniej pięć pików, forsuje do końcówki.', false, 0.85)
      ];
    }
    return [
      make(bid(1, 'S'), 10, '1S-response', '1♠ — at least four spades, 7+ HCP, forcing one round.', '1♠ — co najmniej cztery piki, od 7 PC, forsuje na jedno okrążenie.', false, 0.9)
    ];
  }
  return [];
}

function respondTo1C(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const hand = ctx.hand;
  const h = hcp(analysis);
  const s = analysis.features.shape;

  if (h <= 6) {
    return [
      make(bid(1, 'D'), 5, '1C-1D-negative', `1♦ — negative: 0–6 HCP, any shape. (${shape(analysis)})`, `1♦ — negat: 0–6 PC, dowolny skład. (${shape(analysis)})`, true, 0.95)
    ];
  }

  const major = majorResponse(ctx, analysis, s);
  if (major.length > 0) return major;

  if (s.C >= 5 && h >= 10) {
    return [make(bid(2, 'C'), 10, '1C-2C', '2♣ — 10+ HCP and at least five clubs, forcing.', '2♣ — od 10 PC i co najmniej pięć trefli, forsuje.', false, 0.9)];
  }
  if (s.D >= 5 && h >= 10) {
    return [make(bid(2, 'D'), 10, '1C-2D', '2♦ — 10+ HCP and at least five diamonds, forcing.', '2♦ — od 10 PC i co najmniej pięć kar, forsuje.', false, 0.9)];
  }
  if (h >= 11 && h <= 12 && analysis.features.balanced) {
    return [make(bid(2, 'NT'), 10, '1C-2NT', '2NT — 11–12 HCP, no four-card major, invitational to 3NT.', '2BA — 11–12 PC, bez czwórki starszej, inwit do 3BA.', false, 0.9)];
  }
  if (h >= 13 && h <= 16 && !analysis.features.hasVoid && !analysis.features.singleton) {
    return [make(bid(3, 'NT'), 10, '1C-3NT', '3NT — 13–16 HCP, no four-card major and no five-card minor, to play.', '3BA — 13–16 PC, bez czwórki starszej i pięciokartu młodszego, kontrakt.', false, 0.9)];
  }
  if (h >= 17 && analysis.features.balanced) {
    return [make(bid(3, 'NT'), 10, '1C-3NT-strong', '3NT — 17+ HCP balanced, no four-card major and no five-card minor, to play.', '3BA — od 17 PC, skład zrównoważony, bez czwórki starszej i pięciokartu młodszego, kontrakt.', false, 0.9)];
  }
  return [make(bid(1, 'NT'), 10, '1C-1NT', '1NT — 7–10 HCP, no four-card major; may contain a five-card minor. Not forcing.', '1BA — 7–10 PC, bez czwórki starszej; może zawierać pięciokart młodszy. Nieforsująca.', false, 0.9)];
}

function respondTo1D(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const h = hcp(analysis);
  const s = analysis.features.shape;
  const hand = ctx.hand;

  // 1♦ is limited to 12–17; a weak responder is not forced to bid.
  if (h <= 6) {
    return [make(pass(), 20, '1D-pass-weak', 'Pass — 0–6 HCP; pass is the normal response to the limited 1♦ opening.', 'Pas — 0–6 PC; pas jest normalną odpowiedzią na ograniczone otwarcie 1♦.', false, 0.8)];
  }
  if (s.H >= 4 || s.S >= 4) {
    const major = majorResponse(ctx, analysis, s);
    if (major.length > 0) return major;
  }
  if (s.C >= 5 && h >= 10) {
    return [make(bid(2, 'C'), 10, '1D-2C', '2♣ — 10+ HCP and at least five clubs, forcing.', '2♣ — od 10 PC i co najmniej pięć trefli, forsuje.', false, 0.9)];
  }
  // A semibalanced hand with six diamonds is too strong for the 7–9
  // constructive raise and cannot use the balanced 1NT/2NT/3NT branches.
  if (s.D >= 6 && h >= 11 && h <= 16 && !analysis.features.balanced) {
    return [make(bid(3, 'D'), 10, '1D-3D-limit', '3♦ — 11–16 HCP with six diamonds, invitational to 5♦/3NT.', '3♦ — 11–16 PC z sześcioma karami, inwit do 5♦/3BA.', false, 0.85)];
  }
  if (s.D >= 3 && h >= 7 && h <= 9) {
    return [make(bid(2, 'D'), 10, '1D-2D', '2♦ — 7–9 HCP with a diamond fit; constructive raise, not forcing.', '2♦ — 7–9 PC z fitem karowym; podniesienie konstruktywne, nieforsujące.', false, 0.85)];
  }
  if (h >= 11 && h <= 12 && analysis.features.balanced) {
    return [make(bid(2, 'NT'), 10, '1D-2NT', '2NT — 11–12 HCP, no four-card major, invitational to 3NT.', '2BA — 11–12 PC, bez czwórki starszej, inwit do 3BA.', false, 0.9)];
  }
  if (h >= 13 && h <= 16 && analysis.features.balanced) {
    return [make(bid(3, 'NT'), 10, '1D-3NT', '3NT — (12)13–16 HCP, no four-card major and no five-card minor, to play.', '3BA — (12)13–16 PC, bez czwórki starszej i pięciokartu młodszego, kontrakt.', false, 0.9)];
  }
  if (h >= 17) {
    return [make(bid(3, 'NT'), 10, '1D-3NT-strong', '3NT — 17+ HCP, no four-card major, to play opposite the diamond opening.', '3BA — od 17 PC, bez czwórki starszej, kontrakt po otwarciu 1♦.', false, 0.9)];
  }
  if (h >= 7 && h <= 10) {
    return [make(bid(1, 'NT'), 10, '1D-1NT', '1NT — 7–10 HCP, no four-card major, not forcing.', '1BA — 7–10 PC, bez czwórki starszej, nieforsująca.', false, 0.9)];
  }
  if (h < 7) {
    return [make(pass(), 20, '1D-pass', 'Pass — too weak to make a forcing response; partner may be balanced 12–14.', 'Pas — ręka zbyt słaba na forsującą odpowiedź; partner może mieć 12–14 PC.', false, 0.7)];
  }
  return [make(pass(), 30, '1D-pass', 'Pass — no descriptive bid is available.', 'Pas — brak opisowej odzywki.', false, 0.6)];
}

function respondTo1H(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const h = hcp(analysis);
  const s = analysis.features.shape;
  const fitH = s.H >= 3;

  if (s.S >= 4) {
    if (h >= 12 && s.S >= 5) {
      return [make(bid(2, 'S'), 10, '1H-2S', '2♠ — 12+ HCP and at least five spades, forcing to game.', '2♠ — od 12 PC i co najmniej pięć pików, forsuje do końcówki.', false, 0.9)];
    }
    if (h >= 7) {
      return [make(bid(1, 'S'), 10, '1H-1S', '1♠ — at least four spades, 7+ HCP, forcing one round.', '1♠ — co najmniej cztery piki, od 7 PC, forsuje na jedno okrążenie.', false, 0.9)];
    }
  }
  if (h >= 12 && fitH) {
    return [make(bid(4, 'H'), 10, '1H-4H', '4♥ — 12–16 HCP with a heart fit, to play.', '4♥ — 12–16 PC z fitem kierowym, kontrakt.', false, 0.9)];
  }
  if (h >= 10 && h <= 11 && fitH) {
    return [make(bid(3, 'H'), 10, '1H-3H', '3♥ — 10–11 HCP with a heart fit, invitational to 4♥.', '3♥ — 10–11 PC z fitem kierowym, inwit do 4♥.', false, 0.9)];
  }
  if (h >= 7 && h <= 10 && fitH) {
    return [make(bid(2, 'H'), 10, '1H-2H', '2♥ — 7–9(10) HCP with a heart fit, not forcing.', '2♥ — 7–9(10) PC z fitem kierowym, nieforsująca.', false, 0.9)];
  }
  if (s.C >= 5 && h >= 10) {
    return [make(bid(2, 'C'), 10, '1H-2C', '2♣ — 10+ HCP and at least five clubs, forcing one round.', '2♣ — od 10 PC i co najmniej pięć trefli, forsuje na jedno okrążenie.', false, 0.9)];
  }
  if (s.D >= 5 && h >= 10) {
    return [make(bid(2, 'D'), 10, '1H-2D', '2♦ — 10+ HCP and at least five diamonds, forcing one round.', '2♦ — od 10 PC i co najmniej pięć kar, forsuje na jedno okrążenie.', false, 0.9)];
  }
  if (h >= 12 && h <= 16 && !fitH && s.S < 4) {
    return [make(bid(3, 'NT'), 10, '1H-3NT', '3NT — 12–16 HCP, no four-card spade suit and no heart fit, to play.', '3BA — 12–16 PC, bez czwórki pików i fitu kierowego, kontrakt.', false, 0.9)];
  }
  if (h >= 17 && !fitH && s.S < 4) {
    return [make(bid(3, 'NT'), 10, '1H-3NT-strong', '3NT — 17+ HCP, no four-card spade suit and no heart fit, to play.', '3BA — od 17 PC, bez czwórki pików i fitu kierowego, kontrakt.', false, 0.9)];
  }
  if (h >= 11 && h <= 12 && !fitH && s.S < 4) {
    return [make(bid(2, 'NT'), 10, '1H-2NT', '2NT — 11–12 HCP, no four-card spade and no heart fit, invitational to 3NT.', '2BA — 11–12 PC, bez czwórki pików i fitu kierowego, inwit do 3BA.', false, 0.9)];
  }
  if (h >= 7) {
    return [make(bid(1, 'NT'), 10, '1H-1NT', '1NT — 7–9(10) HCP, no four-card spade suit, not forcing.', '1BA — 7–9(10) PC, bez czwórki pików, nieforsująca.', false, 0.9)];
  }
  return [make(pass(), 20, '1H-pass', 'Pass — too weak to respond.', 'Pas — ręka zbyt słaba na odpowiedź.', false, 0.7)];
}

function respondTo1S(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const h = hcp(analysis);
  const s = analysis.features.shape;
  const fitS = s.S >= 3;

  if (h >= 12 && fitS) {
    return [make(bid(4, 'S'), 10, '1S-4S', '4♠ — 12–16 HCP with a spade fit, to play.', '4♠ — 12–16 PC z fitem pikowym, kontrakt.', false, 0.9)];
  }
  if (h >= 10 && h <= 11 && fitS) {
    return [make(bid(3, 'S'), 10, '1S-3S', '3♠ — 10–11 HCP with a spade fit, invitational to 4♠.', '3♠ — 10–11 PC z fitem pikowym, inwit do 4♠.', false, 0.9)];
  }
  if (h >= 7 && h <= 10 && fitS) {
    return [make(bid(2, 'S'), 10, '1S-2S', '2♠ — 7–9(10) HCP with a spade fit, not forcing.', '2♠ — 7–9(10) PC z fitem pikowym, nieforsująca.', false, 0.9)];
  }
  if (s.H >= 5 && h >= 10) {
    return [make(bid(2, 'H'), 10, '1S-2H', '2♥ — 10+ HCP and at least five hearts, forcing one round.', '2♥ — od 10 PC i co najmniej pięć kierów, forsuje na jedno okrążenie.', false, 0.9)];
  }
  if (s.C >= 5 && h >= 10) {
    return [make(bid(2, 'C'), 10, '1S-2C', '2♣ — 10+ HCP and at least five clubs, forcing one round.', '2♣ — od 10 PC i co najmniej pięć trefli, forsuje na jedno okrążenie.', false, 0.9)];
  }
  if (s.D >= 5 && h >= 10) {
    return [make(bid(2, 'D'), 10, '1S-2D', '2♦ — 10+ HCP and at least five diamonds, forcing one round.', '2♦ — od 10 PC i co najmniej pięć kar, forsuje na jedno okrążenie.', false, 0.9)];
  }
  if (h >= 12 && h <= 16 && !fitS) {
    return [make(bid(3, 'NT'), 10, '1S-3NT', '3NT — 12–16 HCP with no spade fit, to play.', '3BA — 12–16 PC bez fitu pikowego, kontrakt.', false, 0.9)];
  }
  if (h >= 17 && !fitS) {
    return [make(bid(3, 'NT'), 10, '1S-3NT-strong', '3NT — 17+ HCP with no spade fit, to play.', '3BA — od 17 PC bez fitu pikowego, kontrakt.', false, 0.9)];
  }
  if (h >= 10 && h <= 12 && !fitS) {
    return [make(bid(2, 'NT'), 10, '1S-2NT', '(10)11–12 HCP with no spade fit, invitational to 3NT.', '(10)11–12 PC bez fitu pikowego, inwit do 3BA.', false, 0.9)];
  }
  if (h >= 7) {
    return [make(bid(1, 'NT'), 10, '1S-1NT', '1NT — 7–9(10) HCP, no spade fit, not forcing.', '1BA — 7–9(10) PC, bez fitu pikowego, nieforsująca.', false, 0.9)];
  }
  return [make(pass(), 20, '1S-pass', 'Pass — too weak to respond.', 'Pas — ręka zbyt słaba na odpowiedź.', false, 0.7)];
}

function respondTo1NT(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const s = analysis.features.shape;
  const h = hcp(analysis);
  const hand = ctx.hand;
  const majors = s.H >= 4 || s.S >= 4;

  if (s.H >= 5) {
    return [make(bid(2, 'D'), 5, '1NT-2D-transfer-hearts', '2♦ — transfer to hearts: at least five hearts, any strength. Partner bids 2♥.', '2♦ — teksas na kiery: co najmniej pięć kierów, bez względu na siłę. Partner licytuje 2♥.', true, 0.95)];
  }
  if (s.S >= 5) {
    return [make(bid(2, 'H'), 5, '1NT-2H-transfer-spades', '2♥ — transfer to spades: at least five spades, any strength. Partner bids 2♠.', '2♥ — teksas na piki: co najmniej pięć pików, bez względu na siłę. Partner licytuje 2♠.', true, 0.95)];
  }
  if (s.C >= 6) {
    return [make(bid(2, 'S'), 5, '1NT-2S-transfer-clubs', '2♠ — transfer to clubs: at least six clubs, any strength. Partner bids 3♣.', '2♠ — teksas na trefle: co najmniej sześć trefli, bez względu na siłę. Partner licytuje 3♣.', true, 0.95)];
  }
  if (s.D >= 6) {
    return [make(bid(3, 'C'), 5, '1NT-3C-transfer-diamonds', '3♣ — transfer to diamonds: at least six diamonds, any strength. Partner bids 3♦.', '3♣ — teksas na kara: co najmniej sześć kar, bez względu na siłę. Partner licytuje 3♦.', true, 0.95)];
  }
  if (h >= 8 && majors) {
    return [make(bid(2, 'C'), 5, '1NT-2C-stayman', '2♣ — Stayman: 8+ HCP, asking for a four-card major. You must hold at least one four-card major.', '2♣ — Stayman: od 8 PC, pytanie o czwórkę starszą. Pytający musi mieć co najmniej jedną czwórkę starszą.', true, 0.95)];
  }
  if (h >= 8 && h <= 9) {
    return [make(bid(2, 'NT'), 10, '1NT-2NT', '2NT — 8–9 HCP, invitational to 3NT.', '2BA — 8–9 PC, inwit do 3BA.', false, 0.9)];
  }
  if (h >= 9 && h <= 15) {
    return [make(bid(3, 'NT'), 10, '1NT-3NT', '3NT — 9–15 HCP, balanced, no four-card major, to play.', '3BA — 9–15 PC, skład zrównoważony, bez czwórki starszej, kontrakt.', false, 0.9)];
  }
  if (h >= 16) {
    return [make(bid(4, 'C'), 10, '1NT-4C-gerber', '4♣ — Gerber: asking for aces. Responses: 4♦ 0, 4♥ 1, 4♠ 2 + 0 kings, 4NT 2 + 1 king, 5♣ 2 + 2 kings, 5♦ 2 + 3 kings.', '4♣ — Gerber: pytanie o asy. Odpowiedzi: 4♦ 0, 4♥ 1, 4♠ 2 i 0 króli, 4BA 2 i 1 król, 5♣ 2 i 2 króle, 5♦ 2 i 3 króle.', true, 0.9)];
  }
  return [make(pass(), 10, '1NT-pass', 'Pass — fewer than 8 HCP and no long suit worth transferring.', 'Pas — mniej niż 8 PC i brak długiego koloru do teksasa.', false, 0.9)];
}

function respondTo2C(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const s = analysis.features.shape;
  const controls = analysis.features.controls;
  const text = '3 controls: ace = 2, king = 1';
  const textPl = '3 kontrole: as = 2, król = 1';

  if (controls < 3) {
    return [make(bid(2, 'D'), 5, '2C-2D-negative', '2♦ — negative: fewer than three controls (ace = 2, king = 1).', '2♦ — negat: mniej niż trzy kontrole (as = 2, król = 1).', true, 0.95)];
  }
  if (s.H >= 5) {
    return [make(bid(3, 'H'), 10, '2C-3H', `3♥ — ${text}. Shows five hearts. (Alert)`, `3♥ — ${textPl}. Pokazuje pięć kierów. (Alert)`, true, 0.9)];
  }
  if (s.S >= 5) {
    return [make(bid(3, 'S'), 10, '2C-3S', `3♠ — ${text}. Shows five spades. (Alert)`, `3♠ — ${textPl}. Pokazuje pięć pików. (Alert)`, true, 0.9)];
  }
  if (s.H >= 4) {
    return [make(bid(2, 'H'), 10, '2C-2H', `2♥ — ${text}. Shows four hearts. (Alert)`, `2♥ — ${textPl}. Pokazuje cztery kiery. (Alert)`, true, 0.9)];
  }
  if (s.S >= 4) {
    return [make(bid(2, 'S'), 10, '2C-2S', `2♠ — ${text}. Shows four spades. (Alert)`, `2♠ — ${textPl}. Pokazuje cztery piki. (Alert)`, true, 0.9)];
  }
  if (s.C >= 5) {
    return [make(bid(3, 'C'), 10, '2C-3C', `3♣ — ${text}. Shows five clubs. (Alert)`, `3♣ — ${textPl}. Pokazuje pięć trefli. (Alert)`, true, 0.9)];
  }
  if (s.D >= 5) {
    return [make(bid(3, 'D'), 10, '2C-3D', `3♦ — ${text}. Shows five diamonds. (Alert)`, `3♦ — ${textPl}. Pokazuje pięć kar. (Alert)`, true, 0.9)];
  }
  return [make(bid(2, 'NT'), 10, '2C-2NT', `2NT — ${text}. No four-card major and no five-card minor. (Alert)`, `2BA — ${textPl}. Bez czwórki starszej i pięciokartu młodszego. (Alert)`, true, 0.9)];
}

function respondToWeakTwo(ctx: BidContext, analysis: Analysis, openingSuit: 'D' | 'H' | 'S'): BidSuggestion[] {
  const h = hcp(analysis);
  const s = analysis.features.shape;
  const fitLength = s[openingSuit];
  const isHearts = openingSuit === 'H';
  const isSpades = openingSuit === 'S';
  const isDiamonds = openingSuit === 'D';

  if (isHearts && s.H >= 3) {
    if (h >= 12) {
      return [
        make(bid(2, 'S'), 5, '2H-2S-ask', '2♠ — asking for shortness: 12+ HCP, usually with heart support. (Alert)', '2♠ — pytanie o krótkość: od 12 PC, zwykle z fitem kierowym. (Alert)', true, 0.9)
      ];
    }
    if (h >= 10) return [make(bid(3, 'H'), 10, '2H-3H', '3♥ — 10+ HCP with a heart fit, invitational.', '3♥ — od 10 PC z fitem kierowym, inwit.', false, 0.85)];
    return [make(pass(), 60, '2H-pass', 'Pass — weak hand, no game interest opposite a weak two.', 'Pas — słaba ręka, brak zainteresowania końcówką po bloku.', false, 0.8)];
  }
  if (isSpades && s.S >= 3) {
    if (h >= 12) {
      return [
        make(bid(2, 'NT'), 5, '2S-2NT-ask', '2NT — asking for shortness: 12+ HCP, usually with spade support. (Alert)', '2BA — pytanie o krótkość: od 12 PC, zwykle z fitem pikowym. (Alert)', true, 0.9)
      ];
    }
    if (h >= 10) return [make(bid(3, 'S'), 10, '2S-3S', '3♠ — 10+ HCP with a spade fit, invitational.', '3♠ — od 10 PC z fitem pikowym, inwit.', false, 0.85)];
    return [make(pass(), 60, '2S-pass', 'Pass — weak hand, no game interest opposite a weak two.', 'Pas — słaba ręka, brak zainteresowania końcówką po bloku.', false, 0.8)];
  }
  if (isDiamonds && s.D >= 3) {
    if (h >= 10) return [make(bid(3, 'D'), 10, '2D-3D', '3♦ — 10+ HCP with a diamond fit, invitational.', '3♦ — od 10 PC z fitem karowym, inwit.', false, 0.85)];
    return [make(pass(), 60, '2D-pass', 'Pass — weak hand, no game interest opposite a weak two.', 'Pas — słaba ręka, brak zainteresowania końcówką po bloku.', false, 0.8)];
  }
  if (h >= 12) {
    return [make(bid(3, 'NT'), 10, 'weak-two-3NT', '3NT — 12+ HCP, no fit, to play opposite the weak two.', '3BA — od 12 PC, bez fitu, kontrakt po bloku.', false, 0.8)];
  }
  if (h < 10) {
    return [make(pass(), 20, 'weak-two-pass', 'Pass — fewer than 10 HCP and no fit; not enough for the 2NT enquiry.', 'Pas — mniej niż 10 PC i brak fitu; za mało na pytanie 2BA.', false, 0.8)];
  }
  return [make(bid(2, 'NT'), 20, 'weak-two-2NT', '2NT — invitational enquiry; no fit and 10–11 HCP.', '2BA — inwit; bez fitu i 10–11 PC.', true, 0.6)];
}

function respondTo2NT(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const s = analysis.features.shape;
  const h = hcp(analysis);
  if (s.H >= 5) return [make(bid(3, 'D'), 5, '2NT-3D-transfer-hearts', '3♦ — transfer to hearts: at least five hearts, any strength. Partner bids 3♥.', '3♦ — teksas na kiery: co najmniej pięć kierów. Partner licytuje 3♥.', true, 0.95)];
  if (s.S >= 5) return [make(bid(3, 'H'), 5, '2NT-3H-transfer-spades', '3♥ — transfer to spades: at least five spades, any strength. Partner bids 3♠.', '3♥ — teksas na piki: co najmniej pięć pików. Partner licytuje 3♠.', true, 0.95)];
  if (s.C >= 6) return [make(bid(3, 'S'), 5, '2NT-3S-transfer-clubs', '3♠ — transfer to clubs: at least six clubs. Partner bids 4♣.', '3♠ — teksas na trefle: co najmniej sześć trefli. Partner licytuje 4♣.', true, 0.95)];
  if (s.D >= 6) return [make(bid(4, 'D'), 5, '2NT-4D-transfer-diamonds', '4♦ — transfer to diamonds: at least six diamonds.', '4♦ — teksas na kara: co najmniej sześć kar.', true, 0.85)];
  if (s.H >= 4 || s.S >= 4) return [make(bid(3, 'C'), 5, '2NT-3C-stayman', '3♣ — Stayman: 3+ HCP, asking for a four-card major; you must hold at least one four-card major.', '3♣ — Stayman: od 3 PC, pytanie o czwórkę starszą; musisz mieć co najmniej jedną czwórkę starszą.', true, 0.95)];
  if (h >= 3 && h <= 4) return [make(bid(3, 'NT'), 10, '2NT-3NT', '3NT — 3–4 HCP, balanced, no four-card major, to play.', '3BA — 3–4 PC, zrównoważony, bez czwórki starszej, kontrakt.', false, 0.9)];
  if (h >= 5) return [make(bid(4, 'C'), 10, '2NT-4C-gerber', '4♣ — Gerber: asking for aces.', '4♣ — Gerber: pytanie o asy.', true, 0.9)];
  return [make(pass(), 10, '2NT-pass', 'Pass — balanced and not enough for slam investigation.', 'Pas — ręka zrównoważona i za mało na szukanie szlemika.', false, 0.8)];
}

function respondTo3NT(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const s = analysis.features.shape;
  if (s.H >= 6) return [make(bid(4, 'H'), 10, '3NT-4H', '4♥ — natural, a long heart suit; to play.', '4♥ — odzywka naturalna: długi kolor kierowy; kontrakt.', false, 0.9)];
  if (s.S >= 6) return [make(bid(4, 'S'), 10, '3NT-4S', '4♠ — natural, a long spade suit; to play.', '4♠ — odzywka naturalna: długi kolor pikowy; kontrakt.', false, 0.9)];
  if (s.D >= 3) return [make(bid(4, 'C'), 10, '3NT-4C-passcorrect', '4♣ — pass/correct: partner passes with clubs or corrects to 4♦/5♦ with diamonds.', '4♣ — do koloru partnera: partner pasuje z treflami lub znosi do 4♦/5♦ z karami.', true, 0.9)];
  return [make(pass(), 10, '3NT-pass', 'Pass — you have club tolerance and stoppers; partner’s long minor should run.', 'Pas — masz tolerancję trefli i zatrzymania; długi młodszy kolor partnera powinien się wyrobić.', false, 0.9)];
}

export function responseToOpening(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const opening = analysis.ourBids[0];
  if (!opening) return [];
  const call = opening.call;
  switch (call.strain) {
    case 'C':
      if (call.level === 1) return respondTo1C(ctx, analysis);
      if (call.level === 2) return respondTo2C(ctx, analysis);
      if (call.level === 3) return [make(pass(), 10, 'preempt-pass', 'Pass — partner has a pre-empt; no constructive move is available.', 'Pas — partner blokuje; brak konstruktywnej odzywki.', false, 0.8)];
      return [make(pass(), 10, 'preempt-pass', 'Pass — partner’s pre-empt is the final contract.', 'Pas — blok partnera jest kontraktem końcowym.', false, 0.8)];
    case 'D':
      if (call.level === 1) return respondTo1D(ctx, analysis);
      if (call.level === 2) return respondToWeakTwo(ctx, analysis, 'D');
      if (call.level === 3) {
        if (analysis.features.stoppers.S && analysis.features.stoppers.H && hcp(analysis) >= 10) return [make(bid(3, 'NT'), 10, 'preempt-3NT', '3NT — stoppers in the majors and enough values, to play.', '3BA — zatrzymania w starszych i odpowiednia siła, kontrakt.', false, 0.85)];
        return [make(pass(), 10, 'preempt-pass', 'Pass — partner’s pre-empt is the final contract.', 'Pas — blok partnera jest kontraktem końcowym.', false, 0.8)];
      }
      return [make(pass(), 10, 'preempt-pass', 'Pass — partner’s pre-empt is the final contract.', 'Pas — blok partnera jest kontraktem końcowym.', false, 0.8)];
    case 'H':
      if (call.level === 1) return respondTo1H(ctx, analysis);
      if (call.level === 2) return respondToWeakTwo(ctx, analysis, 'H');
      if (call.level === 3) return [make(pass(), 10, 'preempt-pass', 'Pass — partner’s pre-empt is the final contract.', 'Pas — blok partnera jest kontraktem końcowym.', false, 0.8)];
      return [make(pass(), 10, 'preempt-pass', 'Pass — partner’s pre-empt is the final contract.', 'Pas — blok partnera jest kontraktem końcowym.', false, 0.8)];
    case 'S':
      if (call.level === 1) return respondTo1S(ctx, analysis);
      if (call.level === 2) return respondToWeakTwo(ctx, analysis, 'S');
      if (call.level === 3) return [make(pass(), 10, 'preempt-pass', 'Pass — partner’s pre-empt is the final contract.', 'Pas — blok partnera jest kontraktem końcowym.', false, 0.8)];
      return [make(pass(), 10, 'preempt-pass', 'Pass — partner’s pre-empt is the final contract.', 'Pas — blok partnera jest kontraktem końcowym.', false, 0.8)];
    case 'NT':
      if (call.level === 1) return respondTo1NT(ctx, analysis);
      if (call.level === 2) return respondTo2NT(ctx, analysis);
      if (call.level === 3) return respondTo3NT(ctx, analysis);
      return [make(pass(), 10, 'NT-pass', 'Pass — partner’s no-trump opening is the final contract.', 'Pas — otwarcie bez atu partnera jest kontraktem końcowym.', false, 0.8)];
  }
}
