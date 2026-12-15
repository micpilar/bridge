import type { Analysis, BidContext, BidSuggestion } from './core';
import { bid, make, ourLastBid, pass, partnerLastOurBid, suitFit } from './core';
import { slamContinuation } from './slam';
import { callKey } from '../engine/auction';
import { SUIT_SYMBOLS, type Suit } from '../engine/types';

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

function P(priority = 20): BidSuggestion {
  return make(pass(), priority, 'pass', 'Pass — no better call is available.', 'Pas — brak lepszej odzywki.', false, 0.7);
}

function fit(analysis: Analysis, suit: Suit, min = 3): boolean {
  return suitFit(analysis.hand, suit, min);
}

function preferenceOrGame(analysis: Analysis, suit: Suit, gameLevel: number, fitMin = 3): BidSuggestion[] {
  const s = analysis.features.shape;
  if (s[suit] >= fitMin) {
    if (h(analysis) >= 12) return [B(gameLevel, suit, 5, 'game-fit', `4${suit} — 12+ HCP with a fit, to play.`, `4${suit} — od 12 PC z fitem, kontrakt.`)];
    if (h(analysis) >= 9) return [B(gameLevel - 1, suit, 8, 'invite-fit', `3${suit} — 9–11 HCP with a fit, invitational.`, `3${suit} — 9–11 PC z fitem, inwit.`)];
    return [B(gameLevel - 2, suit, 8, 'preference', `2${suit} — preference, 7–8 HCP.`, `2${suit} — preferencja, 7–8 PC.`)];
  }
  if (h(analysis) >= 12) return [B(3, 'NT', 8, 'game-3NT', '3NT — no fit, to play.', '3BA — brak fitu, kontrakt.')];
  return [P()];
}

function after1C1D(analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const last = key.split('-').pop();

  // WJ II: after the negative 1♦, opener's 1♥/1♠ are 12–17 with 4(3) cards.
  if (last === '1H' || last === '1S') {
    const suit = last === '1H' ? 'H' : 'S';
    if (s[suit] >= 4) return [B(2, suit, 5, '1C-1D-preference', `2${suit} — preference with four cards, 0–6.`, `2${suit} — preferencja z czterema kartami, 0–6.`)];
    return [P(8)];
  }
  if (last === '1NT' || last === '3NT') return [P(5)];
  if (last === '2NT') return H >= 4 ? [B(3, 'NT', 5, '1C-1D-2NT-3NT', '3NT — enough for game opposite 21–22 balanced.', '3BA — wystarczająco na końcówkę naprzeciw 21–22 PC.')] : [P(5)];
  if (last === '2H' || last === '2S') {
    const suit = last === '2H' ? 'H' : 'S';
    if (s[suit] >= 3) {
      return H >= 5
        ? [B(4, suit, 5, '1C-1D-strong-fit-game', `4${suit} — five or six points with a fit opposite the 18–22 rebid, to play.`, `4${suit} — 5–6 PC z fitem naprzeciw rebidu 18–22, kontrakt.`)]
        : [B(3, suit, 5, '1C-1D-strong-fit', `3${suit} — weak preference opposite the 18–22 rebid.`, `3${suit} — słaba preferencja naprzeciw rebidu 18–22.`)];
    }
    // The 18–22 rebid is forcing, so a negative responder must not pass.
    return H >= 4
      ? [B(3, 'NT', 8, '1C-1D-strong-3NT', '3NT — no fit, enough for game opposite 18–22.', '3BA — brak fitu, wystarczająco na końcówkę naprzeciw 18–22.')]
      : [B(2, 'NT', 8, '1C-1D-strong-2NT', '2NT — negative: no fit and fewer than five points opposite the forcing 18–22 rebid.', '2BA — negat: brak fitu i mniej niż pięć PC naprzeciw forsującego rebidu 18–22.')];
  }
  if (last === '3C' || last === '3D' || last === '3H' || last === '3S') {
    const suit = last[1] as Suit;
    if (s[suit] >= 2) return [B(4, suit, 5, '1C-1D-strong-raise', `4${SUIT_SYMBOLS[suit]} — support opposite the strong six-card rebid, to play.`, `4${SUIT_SYMBOLS[suit]} — fit naprzeciw silnego rebidu z sześciokartem, kontrakt.`)];
    return [B(3, 'NT', 8, '1C-1D-strong-3NT', '3NT — no fit, enough for game opposite the 18–22 six-card rebid.', '3BA — brak fitu, wystarczająco na końcówkę naprzeciw silnego rebidu 18–22 z sześciokartem.')];
  }
  if (last === '2D') {
    // 2♦ is the forcing 18–22 rebid; 2♣ may be a weak five-card suit and is
    // passable, so only 2♦ needs a negative continuation.
    if (s.D >= 3) return [B(3, 'D', 8, '1C-1D-minor-fit', '3♦ — weak support opposite the forcing 18–22 rebid.', '3♦ — słabe poparcie naprzeciw forsującego rebidu 18–22.')];
    return [B(2, 'NT', 8, '1C-1D-strong-2NT', '2NT — negative: no fit and fewer than five points opposite the forcing 18–22 rebid.', '2BA — negat: brak fitu i mniej niż pięć PC naprzeciw forsującego rebidu 18–22.')];
  }
  return [P(20)];
}

function after1C1H(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  if (key === '1C-1H-2D') {
    const hearts = s.H;
    if (hearts === 4 && H <= 9) return [B(2, 'H', 5, 'odwrotka-2H', '2♥ — 7–9 HCP with four hearts.', '2♥ — 7–9 PC z czterema kierami.')];
    if (s.S >= 4 && H >= 11) return [B(2, 'S', 5, 'odwrotka-2S', '2♠ — 11+ HCP with four spades.', '2♠ — od 11 PC z czterema pikami.')];
    if (hearts === 5 && H <= 9) return [B(2, 'NT', 5, 'odwrotka-2NT', '2NT — 7–9 HCP with five hearts.', '2BA — 7–9 PC z pięcioma kierami.')];
    if (hearts === 5 && H >= 11) return [B(3, 'C', 5, 'odwrotka-3C', '3♣ — 11+ HCP with five hearts.', '3♣ — od 11 PC z pięcioma kierami.')];
    if (hearts >= 6 && H <= 9) return [B(3, 'D', 5, 'odwrotka-3D', '3♦ — 7–9 HCP with six hearts.', '3♦ — 7–9 PC z sześcioma kierami.')];
    return [B(3, 'H', 5, 'odwrotka-3H', '3♥ — 11+ HCP with six hearts.', '3♥ — od 11 PC z sześcioma kierami.')];
  }
  if (key === '1C-1H-1S') {
    if (s.H >= 6 && H >= 10) return [B(3, 'H', 8, '1C-1H-1S-3H', '3♥ — 10+ HCP with six hearts, invitational.', '3♥ — od 10 PC z sześcioma kierami, inwit.')];
    if (s.H >= 4) return [B(2, 'H', 5, '1C-1H-1S-2H', '2♥ — preference with four hearts, 7–9.', '2♥ — preferencja z czterema kierami, 7–9.')];
    if (s.S >= 4) return [B(2, 'S', 5, '1C-1H-1S-2S', '2♠ — four spades, 7–9.', '2♠ — cztery piki, 7–9.')];
    if (s.C >= 5) return [B(2, 'C', 8, '1C-1H-1S-2C', '2♣ — five clubs, 7–9.', '2♣ — pięć trefli, 7–9.')];
    if (s.D >= 5) return [B(2, 'D', 8, '1C-1H-1S-2D', '2♦ — five diamonds, 7–9.', '2♦ — pięć kar, 7–9.')];
    if (H >= 13) return [B(3, 'NT', 8, '1C-1H-1S-3NT', '3NT — 13+ HCP, to play.', '3BA — od 13 PC, kontrakt.')];
    return [B(2, 'NT', 8, '1C-1H-1S-2NT', '2NT — 10–12 HCP, invitational.', '2BA — 10–12 PC, inwit.')];
  }
  if (key === '1C-1H-2H') {
    if (H >= 13) return [B(4, 'H', 5, '1C-1H-2H-4H', '4♥ — 13+ HCP, to play.', '4♥ — od 13 PC, kontrakt.')];
    if (H >= 10) return [B(3, 'H', 8, '1C-1H-2H-3H', '3♥ — 10–12 HCP, invitational.', '3♥ — 10–12 PC, inwit.')];
    return [P(5)];
  }
  if (key === '1C-1H-2S') {
    if (s.H >= 3) return [B(4, 'H', 5, '1C-1H-2S-4H', '4♥ — heart fit, to play.', '4♥ — fit kierowy, kontrakt.')];
    return [B(3, 'NT', 8, '1C-1H-2S-3NT', '3NT — no heart fit, to play.', '3BA — bez fitu kierowego, kontrakt.')];
  }
  if (key === '1C-1H-2NT') {
    if (s.H >= 6) return [B(3, 'H', 5, '1C-1H-2NT-3H', '3♥ — six hearts, forcing.', '3♥ — sześć kierów, forsuje.')];
    if (H >= 10) return [B(3, 'NT', 8, '1C-1H-2NT-3NT', '3NT — to play.', '3BA — kontrakt.')];
    return [P(8)];
  }
  if (key === '1C-1H-1NT') {
    if (s.H >= 6 && H >= 11) return [B(3, 'H', 8, '1C-1H-1NT-3H', '3♥ — 11+ HCP with six hearts, invitational.', '3♥ — od 11 PC z sześcioma kierami, inwit.')];
    if (s.H >= 6) return [B(2, 'H', 8, '1C-1H-1NT-2H', '2♥ — six hearts, 7–10.', '2♥ — sześć kierów, 7–10.')];
    if (H >= 11) return [B(2, 'NT', 8, '1C-1H-1NT-2NT', '2NT — 11–12 HCP, invitational.', '2BA — 11–12 PC, inwit.')];
    return [P(8)];
  }
  if (key === '1C-1H-3C') {
    if (s.H >= 6) return [B(4, 'H', 5, '1C-1H-3C-4H', '4♥ — six hearts, to play.', '4♥ — sześć kierów, kontrakt.')];
    return [B(3, 'NT', 8, '1C-1H-3C-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1C-1H-3H') {
    // Opener's 3♥ is a forcing 15–17 raise; the 11+ HCP hand must not pass.
    return [B(4, 'H', 5, '1C-1H-3H-4H', '4♥ — accept the forcing raise, to play.', '4♥ — przyjęcie forsującego podniesienia, kontrakt.')];
  }
  return [P(20)];
}

function after1C1S(analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  if (key === '1C-1S-2D') {
    if (s.S === 4 && H <= 9) return [B(2, 'S', 5, 'odwrotka-2S', '2♠ — 7–9 HCP with four spades.', '2♠ — 7–9 PC z czterema pikami.')];
    if (s.S === 5 && H <= 9) return [B(2, 'NT', 5, 'odwrotka-2NT', '2NT — 7–9 HCP with five spades.', '2BA — 7–9 PC z pięcioma pikami.')];
    if (s.S === 5 && H >= 11) return [B(3, 'C', 5, 'odwrotka-3C', '3♣ — 11+ HCP with five spades.', '3♣ — od 11 PC z pięcioma pikami.')];
    if (s.H >= 4 && H >= 11) return [B(3, 'H', 5, 'odwrotka-3H', '3♥ — 11+ HCP with four hearts.', '3♥ — od 11 PC z czterema kierami.')];
    if (s.S >= 6 && H <= 9) return [B(3, 'D', 5, 'odwrotka-3D', '3♦ — 7–9 HCP with six spades.', '3♦ — 7–9 PC z sześcioma pikami.')];
    return [B(3, 'S', 5, 'odwrotka-3S', '3♠ — 11+ HCP with six spades.', '3♠ — od 11 PC z sześcioma pikami.')];
  }
  if (key === '1C-1S-2H') {
    if (s.S >= 3) return [B(2, 'S', 5, '1C-1S-2H-2S', '2♠ — spade preference, 7–10.', '2♠ — preferencja pikowa, 7–10.')];
    if (H >= 11) return [B(3, 'NT', 8, '1C-1S-2H-3NT', '3NT — to play.', '3BA — kontrakt.')];
    return [P(8)];
  }
  if (key === '1C-1S-1NT') {
    if (s.S >= 6 && H >= 11) return [B(3, 'S', 8, '1C-1S-1NT-3S', '3♠ — 11+ HCP with six spades, invitational.', '3♠ — od 11 PC z sześcioma pikami, inwit.')];
    if (s.S >= 6) return [B(2, 'S', 8, '1C-1S-1NT-2S', '2♠ — six spades, 7–10.', '2♠ — sześć pików, 7–10.')];
    if (H >= 11) return [B(2, 'NT', 8, '1C-1S-1NT-2NT', '2NT — 11–12 HCP, invitational.', '2BA — 11–12 PC, inwit.')];
    return [P(8)];
  }
  if (key === '1C-1S-2S') {
    if (H >= 13) return [B(4, 'S', 5, '1C-1S-2S-4S', '4♠ — 13+ HCP, to play.', '4♠ — od 13 PC, kontrakt.')];
    if (H >= 10) return [B(3, 'S', 8, '1C-1S-2S-3S', '3♠ — 10–12 HCP, invitational.', '3♠ — 10–12 PC, inwit.')];
    return [P(5)];
  }
  if (key === '1C-1S-2NT') {
    if (s.S >= 6) return [B(3, 'S', 5, '1C-1S-2NT-3S', '3♠ — six spades, forcing.', '3♠ — sześć pików, forsuje.')];
    return [B(3, 'NT', 8, '1C-1S-2NT-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1C-1S-3C') {
    if (s.S >= 6) return [B(4, 'S', 5, '1C-1S-3C-4S', '4♠ — six spades, to play.', '4♠ — sześć pików, kontrakt.')];
    return [B(3, 'NT', 8, '1C-1S-3C-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  return [P(20)];
}

function after1C1NT(analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const last = key.split('-').pop();
  if (last === '3NT') return [P(5)];
  if (last === '2NT') return H >= 9 ? [B(3, 'NT', 5, '1C-1NT-2NT-3NT', '3NT — accept the 18–20 invite.', '3BA — przyjęcie inwitu 18–20.')] : [P(5)];
  if (last === '2C') {
    if (s.C >= 4) return [P(5)];
    if (H >= 9) return [B(2, 'NT', 8, '1C-1NT-2C-2NT', '2NT — 9–10 HCP, invitational after the club rebid.', '2BA — 9–10 PC, inwit po powtórzeniu trefli.')];
    return [P(8)];
  }
  if (last === '2D' || last === '2H' || last === '2S') {
    const suit = last[1] as Suit;
    if (s[suit] >= 3) return [B(4, suit, 5, '1C-1NT-strong-fit', `4${SUIT_SYMBOLS[suit]} — support opposite the 18–22 rebid, to play.`, `4${SUIT_SYMBOLS[suit]} — fit naprzeciw rebidu 18–22, kontrakt.`)];
    return H >= 9 ? [B(3, 'NT', 8, '1C-1NT-strong-3NT', '3NT — no fit, enough for game opposite 18–22.', '3BA — brak fitu, wystarczająco na końcówkę naprzeciw 18–22.')] : [P(5)];
  }
  if (last === '3C') return [P(5)];
  return [P(20)];
}

function afterMinorTwoOverOne(analysis: Analysis, response: '2C' | '2D'): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const last = key.split('-').pop();
  if (!last || last === '3NT') return [P(5)];
  const fitSuit = response === '2C' ? 'C' : 'D';
  const fitLength = s[fitSuit];
  if (last === '3C' || last === '3D') {
    if (fitLength >= 3) return H >= 12
      ? [B(5, fitSuit, 5, 'minor-raise-game', `5${SUIT_SYMBOLS[fitSuit]} — 12+ HCP with a fit, to play.`, `5${SUIT_SYMBOLS[fitSuit]} — od 12 PC z fitem, kontrakt.`)]
      : [B(4, fitSuit, 8, 'minor-raise-invite', `4${SUIT_SYMBOLS[fitSuit]} — 10–11 HCP with a fit, invitational.`, `4${SUIT_SYMBOLS[fitSuit]} — 10–11 PC z fitem, inwit.`)];
    return H >= 12 ? [B(3, 'NT', 8, 'minor-raise-3NT', '3NT — no fit, to play.', '3BA — brak fitu, kontrakt.')] : [P(8)];
  }
  if (last === '2NT') return H >= 12 ? [B(3, 'NT', 5, 'minor-raise-3NT', '3NT — accept the invitation.', '3BA — przyjęcie inwitu.')] : [P(5)];
  if (last === '2D' || last === '2H' || last === '2S') {
    const suit = last[1] as Suit;
    if (s[suit] >= 4) return [B(4, suit, 5, 'minor-rebid-fit', `4${SUIT_SYMBOLS[suit]} — fit in partner’s second suit, to play.`, `4${SUIT_SYMBOLS[suit]} — fit w drugim kolorze partnera, kontrakt.`)];
    if (H >= 12) return [B(3, 'NT', 8, 'minor-rebid-3NT', '3NT — no fit, to play.', '3BA — brak fitu, kontrakt.')];
    if (fitLength >= 5) return [B(3, fitSuit, 8, 'minor-rebid-preference', `3${SUIT_SYMBOLS[fitSuit]} — preference for the five-card minor, 10–11 HCP.`, `3${SUIT_SYMBOLS[fitSuit]} — preferencja pięciokartowego młodszego, 10–11 PC.`)];
  }
  return [P(20)];
}

function after1C2C(analysis: Analysis): BidSuggestion[] {
  return afterMinorTwoOverOne(analysis, '2C');
}

function after1C2D(analysis: Analysis): BidSuggestion[] {
  return afterMinorTwoOverOne(analysis, '2D');
}

function after1D1NT(analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const last = key.split('-').pop();
  if (last === '2NT') {
    return H >= 9 ? [B(3, 'NT', 5, '1D-1NT-2NT-3NT', '3NT — accept the 18–20 invite.', '3BA — przyjęcie inwitu 18–20.')] : [P(5)];
  }
  if (last === '3D') {
    return H >= 9 && s.D >= 3
      ? [B(3, 'NT', 5, '1D-1NT-3D-3NT', '3NT — maximum opposite the strong diamond rebid, to play.', '3BA — maksimum naprzeciw silnego rebidu karowego, kontrakt.')]
      : [P(5)];
  }
  return [P(5)];
}

function after1D2C(analysis: Analysis): BidSuggestion[] {
  return afterMinorTwoOverOne(analysis, '2C');
}

function after1D2D(analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const last = key.split('-').pop();
  if (last === '3D') {
    if (H >= 9 && analysis.features.balanced) return [B(3, 'NT', 5, '1D-2D-3D-3NT', '3NT — accept the game try with a maximum.', '3BA — przyjęcie próby końcówki z maksimum.')];
    if (H >= 9) return [B(5, 'D', 5, '1D-2D-3D-5D', '5♦ — maximum opposite the game try, to play.', '5♦ — maksimum naprzeciw próby końcówki, kontrakt.')];
    return [P(5)];
  }
  if (last === '2NT') return H >= 8 ? [B(3, 'NT', 5, '1D-2D-2NT-3NT', '3NT — accept the invite.', '3BA — przyjęcie inwitu.')] : [P(5)];
  return [P(20)];
}

function after1D2NT(analysis: Analysis): BidSuggestion[] {
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  if (key.endsWith('-3NT')) return [P(5)];
  return [P(20)];
}

function after1H1NT(analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const last = key.split('-').pop();
  if (last === '2NT') {
    if (s.H >= 6 && H >= 9) return [B(4, 'H', 5, '1H-1NT-2NT-4H', '4♥ — six hearts opposite the 15–17 invite, to play.', '4♥ — sześć kierów naprzeciw inwitu 15–17, kontrakt.')];
    return H >= 8 ? [B(3, 'NT', 5, '1H-1NT-2NT-3NT', '3NT — accept the invite.', '3BA — przyjęcie inwitu.')] : [P(5)];
  }
  if (last === '3H') return H >= 9 ? [B(4, 'H', 5, '1H-1NT-3H-4H', '4♥ — accept the game try.', '4♥ — przyjęcie próby końcówki.')] : [P(5)];
  if (last === '3C' || last === '3D') {
    const suit = last[1] as Suit;
    if (s[suit] >= 4) return [B(5, suit, 5, '1H-1NT-3m-5m', `5${SUIT_SYMBOLS[suit]} — fit in partner’s minor, to play.`, `5${SUIT_SYMBOLS[suit]} — fit w kolorze partnera, kontrakt.`)];
    return [B(3, 'NT', 8, '1H-1NT-3m-3NT', '3NT — no minor fit, to play.', '3BA — brak fitu młodszego, kontrakt.')];
  }
  if (last === '2S') return H >= 10 ? [B(3, 'NT', 8, '1H-1NT-2S-3NT', '3NT — to play opposite the reverse.', '3BA — kontrakt naprzeciw rewersu.')] : [P(8)];
  if (last === '2H') return [P(5)];
  if (last === '2C' || last === '2D') {
    const suit = last[1] as Suit;
    if (s[suit] >= 4) return [B(3, suit, 8, '1H-1NT-2m-3m', `3${SUIT_SYMBOLS[suit]} — support for partner’s minor, invitational.`, `3${SUIT_SYMBOLS[suit]} — fit w kolorze partnera, inwit.`)];
    return H >= 10 ? [B(2, 'NT', 8, '1H-1NT-2m-2NT', '2NT — 10 HCP, invitational.', '2BA — 10 PC, inwit.')] : [P(8)];
  }
  return [P(20)];
}

function after1S1NT(analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const last = key.split('-').pop();
  if (last === '2NT') {
    if (s.S >= 6 && H >= 9) return [B(4, 'S', 5, '1S-1NT-2NT-4S', '4♠ — six spades opposite the 15–17 invite, to play.', '4♠ — sześć pików naprzeciw inwitu 15–17, kontrakt.')];
    return H >= 8 ? [B(3, 'NT', 5, '1S-1NT-2NT-3NT', '3NT — accept the invite.', '3BA — przyjęcie inwitu.')] : [P(5)];
  }
  if (last === '3S') return H >= 9 ? [B(4, 'S', 5, '1S-1NT-3S-4S', '4♠ — accept the game try.', '4♠ — przyjęcie próby końcówki.')] : [P(5)];
  if (last === '3C' || last === '3D') {
    const suit = last[1] as Suit;
    if (s[suit] >= 4) return [B(5, suit, 5, '1S-1NT-3m-5m', `5${SUIT_SYMBOLS[suit]} — fit in partner’s minor, to play.`, `5${SUIT_SYMBOLS[suit]} — fit w kolorze partnera, kontrakt.`)];
    return [B(3, 'NT', 8, '1S-1NT-3m-3NT', '3NT — no minor fit, to play.', '3BA — brak fitu młodszego, kontrakt.')];
  }
  if (last === '2H') return H >= 10 ? [B(3, 'NT', 8, '1S-1NT-2H-3NT', '3NT — to play opposite the reverse.', '3BA — kontrakt naprzeciw rewersu.')] : [P(8)];
  if (last === '2S') return [P(5)];
  if (last === '2C' || last === '2D') {
    const suit = last[1] as Suit;
    if (suit !== 'S' && s[suit] >= 4) return [B(3, suit, 8, '1S-1NT-2m-3m', `3${SUIT_SYMBOLS[suit]} — support for partner’s minor, invitational.`, `3${SUIT_SYMBOLS[suit]} — fit w kolorze partnera, inwit.`)];
    return H >= 10 ? [B(2, 'NT', 8, '1S-1NT-2m-2NT', '2NT — 10 HCP, invitational.', '2BA — 10 PC, inwit.')] : [P(8)];
  }
  return [P(20)];
}

function after1S2H(analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const last = key.split('-').pop();
  if (last === '3H') {
    if (s.H >= 3) return H >= 10 ? [B(4, 'H', 5, '1S-2H-3H-4H', '4♥ — accept the game try with a heart fit.', '4♥ — przyjęcie próby końcówki z fitem kierowym.')] : [P(5)];
    if (s.S >= 3) return [B(3, 'S', 5, '1S-2H-3H-3S', '3♠ — spade fit, forcing.', '3♠ — fit pikowy, forsuje.')];
    return [B(3, 'NT', 8, '1S-2H-3H-3NT', '3NT — no fit, to play.', '3BA — brak fitu, kontrakt.')];
  }
  if (last === '2S') {
    if (s.S >= 3) return H >= 10 ? [B(3, 'S', 8, '1S-2H-2S-3S', '3♠ — spade fit, invitational.', '3♠ — fit pikowy, inwit.')] : [P(5)];
    return H >= 11 ? [B(3, 'NT', 8, '1S-2H-2S-3NT', '3NT — no fit, to play.', '3BA — brak fitu, kontrakt.')] : [P(8)];
  }
  if (last === '2NT') return H >= 11 ? [B(3, 'NT', 8, '1S-2H-2NT-3NT', '3NT — to play.', '3BA — kontrakt.')] : [P(8)];
  if (last === '3C' || last === '3D') {
    const suit = last[1] as Suit;
    if (s[suit] >= 4) return [B(4, suit, 5, '1S-2H-3m-4m', `4${SUIT_SYMBOLS[suit]} — fit in partner’s minor, to play.`, `4${SUIT_SYMBOLS[suit]} — fit w kolorze partnera, kontrakt.`)];
    if (s.H >= 3) return [B(4, 'H', 8, '1S-2H-3m-4H', '4♥ — heart fit, to play.', '4♥ — fit kierowy, kontrakt.')];
    return [B(3, 'NT', 8, '1S-2H-3m-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (last === '3S') return H >= 10 ? [B(4, 'S', 5, '1S-2H-3S-4S', '4♠ — accept the game try.', '4♠ — przyjęcie próby końcówki.')] : [P(5)];
  if (last === '3NT' || last === '4S') return [P(5)];
  return [P(20)];
}

function after1D1H(analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  if (key === '1D-1H-1S') {
    if (s.H >= 4) return [B(2, 'H', 5, '1D-1H-1S-2H', '2♥ — preference, 7–10.', '2♥ — preferencja, 7–10.')];
    if (s.S >= 4) return [B(2, 'S', 5, '1D-1H-1S-2S', '2♠ — four spades, 7–10.', '2♠ — cztery piki, 7–10.')];
    if (H >= 11) return [B(2, 'NT', 8, '1D-1H-1S-2NT', '2NT — 11–12 HCP, invitational.', '2BA — 11–12 PC, inwit.')];
    return [B(1, 'NT', 8, '1D-1H-1S-1NT', '1NT — 7–10 HCP, no fit.', '1BA — 7–10 PC, bez fitu.')];
  }
  if (key === '1D-1H-1NT') {
    if (s.H >= 6) return [B(2, 'H', 8, '1D-1H-1NT-2H', '2♥ — six hearts, 7–10.', '2♥ — sześć kierów, 7–10.')];
    if (H >= 11) return [B(2, 'NT', 8, '1D-1H-1NT-2NT', '2NT — 11–12 HCP, invitational.', '2BA — 11–12 PC, inwit.')];
    return [P(8)];
  }
  if (key === '1D-1H-2H') {
    if (H >= 13) return [B(4, 'H', 5, '1D-1H-2H-4H', '4♥ — 13+ HCP, to play.', '4♥ — od 13 PC, kontrakt.')];
    if (H >= 10) return [B(3, 'H', 8, '1D-1H-2H-3H', '3♥ — 10–12 HCP, invitational.', '3♥ — 10–12 PC, inwit.')];
    return [P(5)];
  }
  if (key === '1D-1H-2S') {
    if (s.H >= 3) return [B(3, 'H', 5, '1D-1H-2S-3H', '3♥ — heart fit, forcing.', '3♥ — fit kierowy, forsuje.')];
    return [B(3, 'NT', 8, '1D-1H-2S-3NT', '3NT — no fit, to play.', '3BA — bez fitu, kontrakt.')];
  }
  if (key === '1D-1H-2NT') {
    if (s.H >= 6) return [B(3, 'H', 5, '1D-1H-2NT-3H', '3♥ — six hearts, forcing.', '3♥ — sześć kierów, forsuje.')];
    return [B(3, 'NT', 8, '1D-1H-2NT-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1D-1H-3D') {
    if (s.H >= 6) return [B(3, 'H', 5, '1D-1H-3D-3H', '3♥ — six hearts, forcing.', '3♥ — sześć kierów, forsuje.')];
    return [B(3, 'NT', 8, '1D-1H-3D-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1D-1H-2C') {
    if (s.H >= 4) return [B(2, 'H', 5, '1D-1H-2C-2H', '2♥ — preference, 7–10.', '2♥ — preferencja, 7–10.')];
    if (H >= 11) return [B(2, 'NT', 8, '1D-1H-2C-2NT', '2NT — 11–12 HCP, invitational.', '2BA — 11–12 PC, inwit.')];
    return [P(8)];
  }
  if (key === '1D-1H-3H') {
    if (suitFit(analysis.hand, 'H', 3)) return [B(4, 'H', 5, '1D-1H-3H-4H', '4♥ — accept the forcing heart raise, to play.', '4♥ — przyjęcie forsującego podniesienia kierowego, kontrakt.')];
    return [B(3, 'NT', 8, '1D-1H-3H-3NT', '3NT — no heart fit, to play.', '3BA — brak fitu kierowego, kontrakt.')];
  }
  if (key === '1D-1H-3C') {
    if (s.C >= 3) return [B(4, 'C', 5, '1D-1H-3C-4C', '4♣ — club fit opposite the forcing 5–5, to play.', '4♣ — fit treflowy naprzeciw forsującego 5–5, kontrakt.')];
    if (s.D >= 3) return [B(4, 'D', 8, '1D-1H-3C-4D', '4♦ — diamond preference opposite the forcing 5–5.', '4♦ — preferencja karowa naprzeciw forsującego 5–5.')];
    return [B(3, 'NT', 8, '1D-1H-3C-3NT', '3NT — no minor fit, to play.', '3BA — brak fitu młodszego, kontrakt.')];
  }
  return [P(20)];
}

function after1D1S(analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  if (key === '1D-1S-2H') {
    if (s.S >= 4) return [B(2, 'S', 5, '1D-1S-2H-2S', '2♠ — spade preference, 7–10.', '2♠ — preferencja pikowa, 7–10.')];
    if (s.H >= 4) return [B(3, 'H', 5, '1D-1S-2H-3H', '3♥ — heart fit, forcing.', '3♥ — fit kierowy, forsuje.')];
    return [B(3, 'NT', 8, '1D-1S-2H-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1D-1S-2S') {
    if (H >= 13) return [B(4, 'S', 5, '1D-1S-2S-4S', '4♠ — 13+ HCP, to play.', '4♠ — od 13 PC, kontrakt.')];
    if (H >= 10) return [B(3, 'S', 8, '1D-1S-2S-3S', '3♠ — 10–12 HCP, invitational.', '3♠ — 10–12 PC, inwit.')];
    return [P(5)];
  }
  if (key === '1D-1S-2NT') {
    if (s.S >= 6) return [B(3, 'S', 5, '1D-1S-2NT-3S', '3♠ — six spades, forcing.', '3♠ — sześć pików, forsuje.')];
    return [B(3, 'NT', 8, '1D-1S-2NT-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1D-1S-1NT') {
    if (s.S >= 6) return [B(2, 'S', 8, '1D-1S-1NT-2S', '2♠ — six spades, 7–10.', '2♠ — sześć pików, 7–10.')];
    if (H >= 11) return [B(2, 'NT', 8, '1D-1S-1NT-2NT', '2NT — 11–12 HCP, invitational.', '2BA — 11–12 PC, inwit.')];
    return [P(8)];
  }
  if (key === '1D-1S-3D') {
    if (s.S >= 6) return [B(3, 'S', 5, '1D-1S-3D-3S', '3♠ — six spades, forcing.', '3♠ — sześć pików, forsuje.')];
    return [B(3, 'NT', 8, '1D-1S-3D-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1D-1S-3S') {
    if (suitFit(analysis.hand, 'S', 3)) return [B(4, 'S', 5, '1D-1S-3S-4S', '4♠ — accept the forcing spade raise, to play.', '4♠ — przyjęcie forsującego podniesienia pikowego, kontrakt.')];
    return [B(3, 'NT', 8, '1D-1S-3S-3NT', '3NT — no spade fit, to play.', '3BA — brak fitu pikowego, kontrakt.')];
  }
  if (key === '1D-1S-3C') {
    if (s.C >= 3) return [B(4, 'C', 5, '1D-1S-3C-4C', '4♣ — club fit opposite the forcing 5–5, to play.', '4♣ — fit treflowy naprzeciw forsującego 5–5, kontrakt.')];
    if (s.D >= 3) return [B(4, 'D', 8, '1D-1S-3C-4D', '4♦ — diamond preference opposite the forcing 5–5.', '4♦ — preferencja karowa naprzeciw forsującego 5–5.')];
    return [B(3, 'NT', 8, '1D-1S-3C-3NT', '3NT — no minor fit, to play.', '3BA — brak fitu młodszego, kontrakt.')];
  }
  return [P(20)];
}

function afterMajorRaise(analysis: Analysis, strain: 'H' | 'S'): BidSuggestion[] {
  const last = analysis.ourBids[analysis.ourBids.length - 1];
  const level = last?.call.strain === strain ? last.call.level : 2;
  if (level >= 4) return [P(5)];
  if (level === 3) {
    // Opener already made the limit/forcing raise; repeating 3M would be illegal.
    return h(analysis) >= 11
      ? [B(4, strain, 5, 'major-raise-game', `4${strain} — accept the game try, to play.`, `4${strain} — przyjęcie próby końcówki, kontrakt.`)]
      : [P(5)];
  }
  if (h(analysis) >= 13) return [B(4, strain, 5, 'major-raise-game', `4${strain} — 13+ HCP with a fit, to play.`, `4${strain} — od 13 PC z fitem, kontrakt.`)];
  if (h(analysis) >= 10) return [B(3, strain, 8, 'major-raise-invite', `3${strain} — 10–12 HCP with a fit, invitational.`, `3${strain} — 10–12 PC z fitem, inwit.`)];
  return [P(5)];
}

function after1H1S(analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  if (key === '1H-1S-1NT') {
    if (s.S >= 6) return [B(2, 'S', 8, '1H-1S-1NT-2S', '2♠ — six spades, 7–10.', '2♠ — sześć pików, 7–10.')];
    if (s.H >= 3) return [B(2, 'H', 8, '1H-1S-1NT-2H', '2♥ — heart preference, 7–10.', '2♥ — preferencja kierowa, 7–10.')];
    if (H >= 11) return [B(2, 'NT', 8, '1H-1S-1NT-2NT', '2NT — 11–12 HCP, invitational.', '2BA — 11–12 PC, inwit.')];
    return [P(8)];
  }
  if (key === '1H-1S-2C' || key === '1H-1S-2D') {
    const minor = key.endsWith('2C') ? 'C' : 'D';
    if (s.H >= 3) return [B(2, 'H', 5, '1H-1S-2m-2H', '2♥ — heart preference, 7–10.', '2♥ — preferencja kierowa, 7–10.')];
    if (s.S >= 5) return [B(2, 'S', 8, '1H-1S-2m-2S', '2♠ — five spades, 7–10.', '2♠ — pięć pików, 7–10.')];
    if (s[minor] >= 3) return [B(3, minor, 8, '1H-1S-2m-3m', `3${minor} — support for partner’s minor, 9–11.`, `3${minor} — fit w kolorze partnera, 9–11.`)];
    if (H >= 11) return [B(2, 'NT', 8, '1H-1S-2m-2NT', '2NT — 11–12 HCP, invitational.', '2BA — 11–12 PC, inwit.')];
    return [P(10)];
  }
  if (key === '1H-1S-2H') {
    if (s.S >= 6) return [B(2, 'S', 8, '1H-1S-2H-2S', '2♠ — six spades, 7–10.', '2♠ — sześć pików, 7–10.')];
    if (H >= 12) return [B(3, 'NT', 8, '1H-1S-2H-3NT', '3NT — to play.', '3BA — kontrakt.')];
    return [P(8)];
  }
  if (key === '1H-1S-2S') {
    if (H >= 13) return [B(4, 'S', 5, '1H-1S-2S-4S', '4♠ — 13+ HCP, to play.', '4♠ — od 13 PC, kontrakt.')];
    if (H >= 10) return [B(3, 'S', 8, '1H-1S-2S-3S', '3♠ — 10–12 HCP, invitational.', '3♠ — 10–12 PC, inwit.')];
    return [P(5)];
  }
  if (key === '1H-1S-2NT') {
    if (s.S >= 6) return [B(3, 'S', 5, '1H-1S-2NT-3S', '3♠ — six spades, forcing.', '3♠ — sześć pików, forsuje.')];
    return [B(3, 'NT', 8, '1H-1S-2NT-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1H-1S-3C' || key === '1H-1S-3D') {
    const minor = key.endsWith('3C') ? 'C' : 'D';
    if (s[minor] >= 3) return [B(4, minor, 5, '1H-1S-3m-4m', `4${minor} — support for partner’s minor, to play.`, `4${minor} — fit w kolorze partnera, kontrakt.`)];
    return [B(3, 'NT', 8, '1H-1S-3m-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1H-1S-3H') {
    if (s.S >= 5) return [B(3, 'S', 8, '1H-1S-3H-3S', '3♠ — five spades, forcing.', '3♠ — pięć pików, forsuje.')];
    return [B(4, 'H', 8, '1H-1S-3H-4H', '4♥ — to play.', '4♥ — kontrakt.')];
  }
  if (key === '1H-1S-3S') {
    if (suitFit(analysis.hand, 'S', 3)) return [B(4, 'S', 5, '1H-1S-3S-4S', '4♠ — accept the forcing spade raise, to play.', '4♠ — przyjęcie forsującego podniesienia pikowego, kontrakt.')];
    return [B(3, 'NT', 8, '1H-1S-3S-3NT', '3NT — no spade fit, to play.', '3BA — brak fitu pikowego, kontrakt.')];
  }
  return [P(20)];
}

function after1H2C(analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  if (key === '1H-2C-2D') {
    if (s.H >= 3) return [B(2, 'H', 5, '1H-2C-2D-2H', '2♥ — preference, 7–10.', '2♥ — preferencja, 7–10.')];
    if (s.D >= 4) return [B(3, 'D', 8, '1H-2C-2D-3D', '3♦ — diamond support, 9–11.', '3♦ — fit karowy, 9–11.')];
    if (H >= 11) return [B(2, 'NT', 8, '1H-2C-2D-2NT', '2NT — 11–12 HCP, invitational.', '2BA — 11–12 PC, inwit.')];
    return [P(8)];
  }
  if (key === '1H-2C-2H') {
    if (s.H >= 3) return [make(pass(), 8, '1H-2C-2H-2H', 'Pass — partner has six hearts and a minimum.', 'Pas — partner ma sześć kierów i minimum.', false, 0.86)];
    if (H >= 11) return [B(3, 'NT', 8, '1H-2C-2H-3NT', '3NT — to play.', '3BA — kontrakt.')];
    return [P(5)];
  }
  if (key === '1H-2C-2S') {
    if (s.H >= 3) return [B(3, 'H', 8, '1H-2C-2S-3H', '3♥ — heart fit, forcing.', '3♥ — fit kierowy, forsuje.')];
    if (s.S >= 3) return [B(3, 'S', 8, '1H-2C-2S-3S', '3♠ — spade support, forcing.', '3♠ — fit pikowy, forsuje.')];
    return [B(3, 'NT', 8, '1H-2C-2S-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1H-2C-2NT') {
    if (s.H >= 3) return [B(3, 'H', 8, '1H-2C-2NT-3H', '3♥ — heart fit, forcing.', '3♥ — fit kierowy, forsuje.')];
    return [B(3, 'NT', 8, '1H-2C-2NT-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1H-2C-3C') {
    if (s.C >= 4) return [B(4, 'C', 5, '1H-2C-3C-4C', '4♣ — club fit, to play.', '4♣ — fit treflowy, kontrakt.')];
    return [B(3, 'NT', 8, '1H-2C-3C-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1H-2C-3D') {
    if (s.H >= 3) return [B(4, 'H', 5, '1H-2C-3D-4H', '4♥ — heart fit, to play.', '4♥ — fit kierowy, kontrakt.')];
    if (s.D >= 3) return [B(4, 'D', 8, '1H-2C-3D-4D', '4♦ — diamond fit, to play.', '4♦ — fit karowy, kontrakt.')];
    return [B(3, 'NT', 8, '1H-2C-3D-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1H-2C-3H') {
    if (s.H >= 3) return [B(4, 'H', 5, '1H-2C-3H-4H', '4♥ — to play.', '4♥ — kontrakt.')];
    return [B(3, 'NT', 8, '1H-2C-3H-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1H-2C-3S') {
    if (s.S >= 3) return [B(4, 'S', 5, '1H-2C-3S-4S', '4♠ — spade fit opposite the forcing reverse, to play.', '4♠ — fit pikowy naprzeciw forsującego rewersu, kontrakt.')];
    if (s.H >= 3) return [B(4, 'H', 8, '1H-2C-3S-4H', '4♥ — heart fit, to play.', '4♥ — fit kierowy, kontrakt.')];
    return [B(3, 'NT', 8, '1H-2C-3S-3NT', '3NT — no fit, to play.', '3BA — brak fitu, kontrakt.')];
  }
  return [P(20)];
}

function after1H2D(analysis: Analysis): BidSuggestion[] {
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const H = h(analysis);
  const s = analysis.features.shape;
  if (key === '1H-2D-2H') {
    if (s.H >= 3) return [make(pass(), 8, '1H-2D-2H-2H', 'Pass — partner has six hearts and a minimum.', 'Pas — partner ma sześć kierów i minimum.', false, 0.86)];
    return [B(3, 'NT', 8, '1H-2D-2H-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1H-2D-2S') {
    if (s.H >= 3) return [B(3, 'H', 8, '1H-2D-2S-3H', '3♥ — heart fit, forcing.', '3♥ — fit kierowy, forsuje.')];
    if (s.S >= 3) return [B(3, 'S', 8, '1H-2D-2S-3S', '3♠ — spade support, forcing.', '3♠ — fit pikowy, forsuje.')];
    return [B(3, 'NT', 8, '1H-2D-2S-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1H-2D-2NT') {
    if (s.H >= 3) return [B(3, 'H', 8, '1H-2D-2NT-3H', '3♥ — heart fit, forcing.', '3♥ — fit kierowy, forsuje.')];
    return [B(3, 'NT', 8, '1H-2D-2NT-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1H-2D-3D') {
    if (s.H >= 3) return [B(4, 'H', 5, '1H-2D-3D-4H', '4♥ — heart fit, to play.', '4♥ — fit kierowy, kontrakt.')];
    if (s.D >= 4) return [B(4, 'D', 8, '1H-2D-3D-4D', '4♦ — diamond fit, to play.', '4♦ — fit karowy, kontrakt.')];
    return [B(3, 'NT', 8, '1H-2D-3D-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1H-2D-3C') {
    if (s.C >= 3) return [B(4, 'C', 5, '1H-2D-3C-4C', '4♣ — club fit, to play.', '4♣ — fit treflowy, kontrakt.')];
    if (s.H >= 3) return [B(4, 'H', 8, '1H-2D-3C-4H', '4♥ — heart fit, to play.', '4♥ — fit kierowy, kontrakt.')];
    return [B(3, 'NT', 8, '1H-2D-3C-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1H-2D-3H') {
    if (s.H >= 3) return [B(4, 'H', 5, '1H-2D-3H-4H', '4♥ — to play.', '4♥ — kontrakt.')];
    return [B(3, 'NT', 8, '1H-2D-3H-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  return [P(20)];
}

function afterGameJumpRaise(analysis: Analysis, strain: 'H' | 'S'): BidSuggestion[] {
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const last = key.split('-').pop();
  const M = strain;
  if (last === `4${M}` || last === '3NT') return [P(5)];
  if (last === `3${M}`) {
    return [B(4, M, 5, `1x-2${M}-3${M}-4${M}`, `4${M} — accepting the forcing raise, to play.`, `4${M} — przyjęcie forsującego podniesienia, kontrakt.`)];
  }
  if (last === '2NT') {
    if (analysis.features.shape[M] >= 6) {
      return [B(4, M, 5, `1x-2${M}-2NT-4${M}`, `4${M} — six-card suit opposite the balanced rebid, to play.`, `4${M} — sześciokartowy kolor naprzeciw zrównoważonego rebidu, kontrakt.`)];
    }
    return [B(3, 'NT', 5, `1x-2${M}-2NT-3NT`, '3NT — balanced opposite the 2NT rebid, to play.', '3BA — zrównoważony naprzeciw rebidu 2BA, kontrakt.')];
  }
  return [P(20)];
}

function after1H2S(analysis: Analysis): BidSuggestion[] {
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const final = key.split('-').pop();
  if (final === '3S' || final === '4S') return [P(5)];
  if (suitFit(analysis.hand, 'S', 3)) {
    if (h(analysis) >= 13) return [B(4, 'S', 5, '1H-2S-4S', '4♠ — 13+ HCP with a spade fit, to play.', '4♠ — od 13 PC z fitem pikowym, kontrakt.')];
    return [B(3, 'S', 8, '1H-2S-3S', '3♠ — spade fit, forcing.', '3♠ — fit pikowy, forsuje.')];
  }
  return [B(3, 'NT', 8, '1H-2S-3NT', '3NT — no spade fit, to play.', '3BA — bez fitu pikowego, kontrakt.')];
}

function after1S2C(analysis: Analysis): BidSuggestion[] {
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const H = h(analysis);
  const s = analysis.features.shape;
  if (key === '1S-2C-2D' || key === '1S-2C-2H' || key === '1S-2D-2H') {
    if (s.S >= 3) return [B(2, 'S', 5, '1S-2m-preference', '2♠ — spade preference, 7–10.', '2♠ — preferencja pikowa, 7–10.')];
    if (H >= 11) return [B(2, 'NT', 8, '1S-2m-2NT', '2NT — 11–12 HCP, invitational.', '2BA — 11–12 PC, inwit.')];
    return [P(8)];
  }
  if (key === '1S-2C-2S' || key === '1S-2D-2S') {
    if (s.S >= 6) return [make(pass(), 8, '1S-2m-2S-2S', 'Pass — partner has six spades and a minimum.', 'Pas — partner ma sześć pików i minimum.', false, 0.86)];
    return [B(3, 'NT', 8, '1S-2m-2S-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1S-2C-2NT' || key === '1S-2D-2NT') {
    if (s.S >= 3) return [B(3, 'S', 8, '1S-2m-2NT-3S', '3♠ — spade fit, forcing.', '3♠ — fit pikowy, forsuje.')];
    return [B(3, 'NT', 8, '1S-2m-2NT-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1S-2C-3C') {
    if (s.C >= 4) return [B(4, 'C', 5, '1S-2C-3C-4C', '4♣ — club fit, to play.', '4♣ — fit treflowy, kontrakt.')];
    return [B(3, 'NT', 8, '1S-2C-3C-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1S-2D-3D') {
    if (s.D >= 4) return [B(5, 'D', 5, '1S-2D-3D-5D', '5♦ — diamond fit, to play.', '5♦ — fit karowy, kontrakt.')];
    return [B(3, 'NT', 8, '1S-2D-3D-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1S-2C-3D' || key === '1S-2C-3H') {
    if (s.S >= 3) return [B(4, 'S', 5, '1S-2C-3m-4S', '4♠ — spade fit, to play.', '4♠ — fit pikowy, kontrakt.')];
    return [B(3, 'NT', 8, '1S-2C-3m-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (key === '1S-2D-3H') {
    if (s.S >= 3) return [B(4, 'S', 5, '1S-2D-3H-4S', '4♠ — spade fit, to play.', '4♠ — fit pikowy, kontrakt.')];
    return [B(3, 'NT', 8, '1S-2D-3H-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  return [P(20)];
}

function after1NT2C(analysis: Analysis): BidSuggestion[] {
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const H = h(analysis);
  const s = analysis.features.shape;
  const final = key.split('-').pop();
  if (final === '2D') {
    if (H >= 9) return [B(3, 'NT', 5, 'stayman-2D-3NT', '3NT — 9+ HCP, no major fit, to play.', '3BA — od 9 PC, bez fitu starszego, kontrakt.')];
    if (s.C >= 5) return [B(3, 'C', 8, 'stayman-2D-3C', '3♣ — five clubs, forcing.', '3♣ — pięć trefli, forsuje.')];
    if (s.D >= 5) return [B(3, 'D', 8, 'stayman-2D-3D', '3♦ — five diamonds, forcing.', '3♦ — pięć kar, forsuje.')];
    return [B(2, 'NT', 8, 'stayman-2D-2NT', '2NT — 8–9 HCP, invitational.', '2BA — 8–9 PC, inwit.')];
  }
  if (final === '2H') {
    if (s.H >= 4) {
      if (H >= 10) return [B(4, 'H', 5, 'stayman-2H-4H', '4♥ — 10+ HCP with a heart fit, to play.', '4♥ — od 10 PC z fitem kierowym, kontrakt.')];
      if (H >= 8) return [B(3, 'H', 8, 'stayman-2H-3H', '3♥ — 8–9 HCP with a heart fit, invitational.', '3♥ — 8–9 PC z fitem kierowym, inwit.')];
    }
    if (s.S >= 4) return [B(2, 'S', 8, 'stayman-2H-2S', '2♠ — four spades, forcing.', '2♠ — cztery piki, forsuje.')];
    if (H >= 9) return [B(3, 'NT', 8, 'stayman-2H-3NT', '3NT — to play.', '3BA — kontrakt.')];
    return [B(2, 'NT', 8, 'stayman-2H-2NT', '2NT — 8–9 HCP, invitational.', '2BA — 8–9 PC, inwit.')];
  }
  if (final === '2S') {
    if (s.S >= 4) {
      if (H >= 10) return [B(4, 'S', 5, 'stayman-2S-4S', '4♠ — 10+ HCP with a spade fit, to play.', '4♠ — od 10 PC z fitem pikowym, kontrakt.')];
      if (H >= 8) return [B(3, 'S', 8, 'stayman-2S-3S', '3♠ — 8–9 HCP with a spade fit, invitational.', '3♠ — 8–9 PC z fitem pikowym, inwit.')];
    }
    if (H >= 9) return [B(3, 'NT', 8, 'stayman-2S-3NT', '3NT — to play.', '3BA — kontrakt.')];
    return [B(2, 'NT', 8, 'stayman-2S-2NT', '2NT — 8–9 HCP, invitational.', '2BA — 8–9 PC, inwit.')];
  }
  return [P(20)];
}

function after1NT2D(analysis: Analysis): BidSuggestion[] {
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const H = h(analysis);
  const s = analysis.features.shape;
  const final = key.split('-').pop();
  if (final === '2H') {
    if (s.H === 5 && s.S === 4) return [B(2, 'S', 5, 'transfer-hearts-2S', '2♠ — five hearts and four spades, forcing.', '2♠ — pięć kierów i cztery piki, forsuje.')];
    if (s.H >= 6 && H >= 9) return [B(4, 'H', 5, 'transfer-hearts-4H', '4♥ — six hearts, 9+ HCP, to play.', '4♥ — sześć kierów, od 9 PC, kontrakt.')];
    if (s.H >= 6 && H >= 7) return [B(3, 'H', 8, 'transfer-hearts-3H', '3♥ — six hearts, 7–8 HCP, invitational.', '3♥ — sześć kierów, 7–8 PC, inwit.')];
    // A six-card suit with fewer than 7 HCP is a sign-off, not an invite.
    if (s.H >= 6) return [make(pass(), 5, 'transfer-hearts-pass', 'Pass — six hearts but too weak to invite.', 'Pas — sześć kierów, ale zbyt słabo na inwit.', false, 0.86)];
    if (s.H === 5 && H >= 10) return [B(3, 'NT', 5, 'transfer-hearts-3NT', '3NT — five hearts and 10+ HCP, no fit, to play.', '3BA — pięć kierów i od 10 PC, bez fitu, kontrakt.')];
    if (s.C >= 4) return [B(3, 'C', 8, 'transfer-hearts-3C', '3♣ — five hearts and four clubs, forcing.', '3♣ — pięć kierów i cztery trefle, forsuje.')];
    if (s.D >= 4) return [B(3, 'D', 8, 'transfer-hearts-3D', '3♦ — five hearts and four diamonds, forcing.', '3♦ — pięć kierów i cztery kara, forsuje.')];
    if (H < 7) return [make(pass(), 5, 'transfer-hearts-pass-weak', 'Pass — fewer than 7 HCP; the transfer is the contract.', 'Pas — mniej niż 7 PC; teksas jest kontraktem.', false, 0.8)];
    return [B(2, 'NT', 8, 'transfer-hearts-2NT', '2NT — five hearts, 8–9 HCP, invitational.', '2BA — pięć kierów, 8–9 PC, inwit.')];
  }
  return [P(20)];
}

function after1NT2H(analysis: Analysis): BidSuggestion[] {
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const H = h(analysis);
  const s = analysis.features.shape;
  const final = key.split('-').pop();
  if (final === '2S') {
    if (s.S === 5 && s.H === 4) return [B(3, 'H', 5, 'transfer-spades-3H', '3♥ — five spades and four hearts, forcing.', '3♥ — pięć pików i cztery kiery, forsuje.')];
    if (s.S >= 6 && H >= 9) return [B(4, 'S', 5, 'transfer-spades-4S', '4♠ — six spades, 9+ HCP, to play.', '4♠ — sześć pików, od 9 PC, kontrakt.')];
    if (s.S >= 6 && H >= 7) return [B(3, 'S', 8, 'transfer-spades-3S', '3♠ — six spades, 7–8 HCP, invitational.', '3♠ — sześć pików, 7–8 PC, inwit.')];
    // A six-card suit with fewer than 7 HCP is a sign-off, not an invite.
    if (s.S >= 6) return [make(pass(), 5, 'transfer-spades-pass', 'Pass — six spades but too weak to invite.', 'Pas — sześć pików, ale zbyt słabo na inwit.', false, 0.86)];
    if (s.S === 5 && H >= 10) return [B(3, 'NT', 5, 'transfer-spades-3NT', '3NT — five spades and 10+ HCP, no fit, to play.', '3BA — pięć pików i od 10 PC, bez fitu, kontrakt.')];
    if (s.C >= 4) return [B(3, 'C', 8, 'transfer-spades-3C', '3♣ — five spades and four clubs, forcing.', '3♣ — pięć pików i cztery trefle, forsuje.')];
    if (s.D >= 4) return [B(3, 'D', 8, 'transfer-spades-3D', '3♦ — five spades and four diamonds, forcing.', '3♦ — pięć pików i cztery kara, forsuje.')];
    if (H < 7) return [make(pass(), 5, 'transfer-spades-pass-weak', 'Pass — fewer than 7 HCP; the transfer is the contract.', 'Pas — mniej niż 7 PC; teksas jest kontraktem.', false, 0.8)];
    return [B(2, 'NT', 8, 'transfer-spades-2NT', '2NT — five spades, 8–9 HCP, invitational.', '2BA — pięć pików, 8–9 PC, inwit.')];
  }
  return [P(20)];
}

function after1NT2S(analysis: Analysis): BidSuggestion[] {
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  if (key.endsWith('-3C')) {
    if (h(analysis) >= 9) return [B(3, 'NT', 8, 'transfer-clubs-3NT', '3NT — 9+ HCP, to play.', '3BA — od 9 PC, kontrakt.')];
    return [P(5)];
  }
  return [P(20)];
}

function after1NT3C(analysis: Analysis): BidSuggestion[] {
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  if (key.endsWith('-3D')) {
    if (h(analysis) >= 9) return [B(3, 'NT', 8, 'transfer-diamonds-3NT', '3NT — 9+ HCP, to play.', '3BA — od 9 PC, kontrakt.')];
    return [P(5)];
  }
  return [P(20)];
}

function after2C2D(analysis: Analysis): BidSuggestion[] {
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const last = key.split('-').pop();
  if (last === '2H' || last === '2S') {
    const suit = last === '2H' ? 'H' : 'S';
    if (suitFit(analysis.hand, suit, 3)) return [B(4, suit, 5, '2C-2D-fit', `4${suit} — fit in partner’s major, to play.`, `4${suit} — fit w kolorze partnera, kontrakt.`)];
    return [B(3, 'NT', 8, '2C-2D-3NT', '3NT — no fit, to play.', '3BA — bez fitu, kontrakt.')];
  }
  if (last === '2NT') {
    if (h(analysis) >= 3) return [B(3, 'NT', 5, '2C-2D-2NT-3NT', '3NT — to play.', '3BA — kontrakt.')];
    return [B(3, 'C', 8, '2C-2D-2NT-3C', '3♣ — Stayman after the 25+ 2NT.', '3♣ — Stayman po 2BA 25+.', true)];
  }
  if (last === '3C' || last === '3D' || last === '3H' || last === '3S') {
    if (suitFit(analysis.hand, last[1] as Suit, 3)) return [B(4, last[1] as Suit, 5, '2C-2D-fit', 'Fit in partner’s suit, to play.', `4${SUIT_SYMBOLS[last[1] as Suit]} — fit w kolorze partnera, kontrakt.`)];
    return [B(3, 'NT', 8, '2C-2D-3NT', '3NT — no fit, to play.', '3BA — bez fitu, kontrakt.')];
  }
  return [P(20)];
}

function afterWeakTwo(analysis: Analysis, opening: 'H' | 'S'): BidSuggestion[] {
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const last = key.split('-').pop();
  if (last === '2NT' || last === '3C' || last === '3D' || last === '3H' || last === '3S') {
    if (opening === 'H') {
      if (last === '2NT') {
        if (h(analysis) >= 12) return [B(4, 'H', 5, 'weak-two-hearts-4H', '4♥ — spade shortness, to play.', '4♥ — krótkość pikowa, kontrakt.')];
        return [B(3, 'H', 8, 'weak-two-hearts-3H', '3♥ — spade shortness, invitational.', '3♥ — krótkość pikowa, inwit.')];
      }
      if (last === '3H') return [P(5)];
      if (h(analysis) >= 10) return [B(4, 'H', 5, 'weak-two-hearts-4H', '4♥ — shortness shown, to play.', '4♥ — krótkość pokazana, kontrakt.')];
      return [B(3, 'NT', 8, 'weak-two-hearts-3NT', '3NT — to play.', '3BA — kontrakt.')];
    }
    if (last === '2NT' || last === '3C' || last === '3D' || last === '3H') {
      if (suitFit(analysis.hand, 'S', 3)) return [B(4, 'S', 5, 'weak-two-spades-4S', '4♠ — shortness shown, to play.', '4♠ — krótkość pokazana, kontrakt.')];
      return [B(3, 'NT', 8, 'weak-two-spades-3NT', '3NT — to play.', '3BA — kontrakt.')];
    }
    return [P(5)];
  }
  return [P(20)];
}

function afterWeakTwoD(analysis: Analysis): BidSuggestion[] {
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const last = key.split('-').pop();
  // 2♦–2NT–3♦ and 2♦–3♦–(pass/4♦) are all sign-offs: the 2NT enquiry and
  // the 3♦ invite have already described responder's hand.
  if (last === '3D' || last === '4D' || last === '3NT') return [P(5)];
  return [P(20)];
}

function after2NT(analysis: Analysis): BidSuggestion[] {
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const last = key.split('-').pop();
  const H = h(analysis);
  const s = analysis.features.shape;
  if (last === '3D') {
    return [B(3, 'NT', 5, '2NT-stayman-3D-3NT', '3NT — no major fit, to play.', '3BA — bez fitu starszego, kontrakt.')];
  }
  if (last === '3H') {
    if (s.H >= 4) return [B(H >= 5 ? 4 : 3, 'H', 5, '2NT-stayman-3H-fit', H >= 5 ? '4♥ — heart fit, to play.' : '3♥ — heart fit, invitational.', H >= 5 ? '4♥ — fit kierowy, kontrakt.' : '3♥ — fit kierowy, inwit.')];
    return [B(3, 'NT', 8, '2NT-stayman-3H-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (last === '3S') {
    if (s.S >= 4) return [B(H >= 5 ? 4 : 3, 'S', 5, '2NT-stayman-3S-fit', H >= 5 ? '4♠ — spade fit, to play.' : '3♠ — spade fit, invitational.', H >= 5 ? '4♠ — fit pikowy, kontrakt.' : '3♠ — fit pikowy, inwit.')];
    return [B(3, 'NT', 8, '2NT-stayman-3S-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  if (last === '3H' || last === '3S') return [P(20)];
  if (last === '4C') return [P(5)];
  return [P(20)];
}

function after2NTTransfer(analysis: Analysis, major: 'H' | 'S'): BidSuggestion[] {
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const last = key.split('-').pop();
  const H = h(analysis);
  const s = analysis.features.shape;
  if (last === (major === 'H' ? '3H' : '3S')) {
    if (s[major] >= 6) return [B(4, major, 5, '2NT-transfer-4M', `4${major} — six-card suit, to play.`, `4${major} — sześciokartowy kolor, kontrakt.`)];
    if (s.C >= 4) return [B(4, 'C', 8, '2NT-transfer-4C', '4♣ — Gerber with the major agreed.', '4♣ — Gerber z uzgodnionym starszym.', true)];
    return [B(3, 'NT', 8, '2NT-transfer-3NT', '3NT — to play.', '3BA — kontrakt.')];
  }
  return [P(20)];
}

export function responderRebid(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const continuation = slamContinuation(ctx, analysis);
  if (continuation) return continuation;
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  const parts = key.split('-');
  const opening = parts[0];
  const response = parts[1];

  if (opening === '1C' && response === '1D') return after1C1D(analysis);
  if (opening === '1C' && response === '1H') return after1C1H(ctx, analysis);
  if (opening === '1C' && response === '1S') return after1C1S(analysis);
  if (opening === '1C' && response === '1NT') return after1C1NT(analysis);
  if (opening === '1C' && response === '2C') return after1C2C(analysis);
  if (opening === '1C' && response === '2D') return after1C2D(analysis);
  if (opening === '1D' && response === '1H') return after1D1H(analysis);
  if (opening === '1D' && response === '1S') return after1D1S(analysis);
  if (opening === '1D' && response === '1NT') return after1D1NT(analysis);
  if (opening === '1D' && response === '2C') return after1D2C(analysis);
  if (opening === '1D' && response === '2D') return after1D2D(analysis);
  if (opening === '1D' && response === '2NT') return after1D2NT(analysis);
  if (opening === '1H' && response === '1S') return after1H1S(analysis);
  if (opening === '1H' && response === '1NT') return after1H1NT(analysis);
  if (opening === '1H' && response === '2C') return after1H2C(analysis);
  if (opening === '1H' && response === '2D') return after1H2D(analysis);
  if (opening === '1H' && response === '2S') return after1H2S(analysis);
  if (opening === '1H' && (response === '2H' || response === '3H' || response === '4H')) return afterMajorRaise(analysis, 'H');
  if (opening === '1S' && response === '1NT') return after1S1NT(analysis);
  if (opening === '1S' && (response === '2C' || response === '2D')) return after1S2C(analysis);
  if (opening === '1S' && response === '2H') return after1S2H(analysis);
  if ((opening === '1C' || opening === '1D') && (response === '2H' || response === '2S')) {
    return afterGameJumpRaise(analysis, response === '2H' ? 'H' : 'S');
  }
  if (opening === '1S' && (response === '2S' || response === '3S' || response === '4S')) return afterMajorRaise(analysis, 'S');
  if (opening === '1NT' && response === '2C') return after1NT2C(analysis);
  if (opening === '1NT' && response === '2D') return after1NT2D(analysis);
  if (opening === '1NT' && response === '2H') return after1NT2H(analysis);
  if (opening === '1NT' && response === '2S') return after1NT2S(analysis);
  if (opening === '1NT' && response === '2NT') return h(analysis) >= 8 ? [B(3, 'NT', 5, '1NT-2NT-3NT', '3NT — accept the invite.', '3BA — przyjęcie inwitu.')] : [P(5)];
  if (opening === '1NT' && response === '3C') return after1NT3C(analysis);
  if (opening === '1NT' && response === '4C') return [P(5)];
  if (opening === '2C') return after2C2D(analysis);
  if (opening === '2D') return afterWeakTwoD(analysis);
  if (opening === '2H') return afterWeakTwo(analysis, 'H');
  if (opening === '2S') return afterWeakTwo(analysis, 'S');
  if (opening === '2NT') {
    if (response === '3D' || response === '3H') return after2NTTransfer(analysis, response === '3D' ? 'H' : 'S');
    return after2NT(analysis);
  }
  if (opening === '3NT') return [P(5)];

  // If partner has just signed off or raised, pass.
  const last = ourLastBid(analysis);
  if (last && last.seat === analysis.partner) return [P(10)];
  return [P(20)];
}
