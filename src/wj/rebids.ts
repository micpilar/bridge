import type { Analysis, BidContext, BidSuggestion } from './core';
import { bid, make, pass, suitFit, topHonors } from './core';
import { callKey } from '../engine/auction';
import { suitLength } from '../engine/cards';
import type { Suit } from '../engine/types';

function h(analysis: Analysis): number {
  return analysis.features.hcp;
}

function sh(analysis: Analysis, suit: Suit): number {
  return analysis.features.shape[suit];
}

function B(
  level: number,
  strain: 'C' | 'D' | 'H' | 'S' | 'NT',
  priority: number,
  rule: string,
  en: string,
  pl: string,
  alert = false,
  confidence = 0.88
): BidSuggestion {
  return make(bid(level, strain), priority, rule, en, pl, alert, confidence);
}

function passSuggestion(priority = 30): BidSuggestion {
  return make(pass(), priority, 'pass', 'Pass — no better descriptive call is available.', 'Pas — brak lepszej opisowej odzywki.', false, 0.7);
}

function after1C1D(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  if (H >= 18) {
    if (analysis.features.balanced && H <= 20) return [B(1, 'NT', 5, '1C-1D-1NT-18-20', '1NT — 18–20 balanced, to play opposite the negative 1♦.', '1BA — 18–20 PC, skład zrównoważony, kontrakt po negacie 1♦.')];
    if (analysis.features.balanced && H <= 22) return [B(2, 'NT', 5, '1C-1D-2NT-21-22', '2NT — 21–22 balanced, invitational to 3NT.', '2BA — 21–22 PC, skład zrównoważony, inwit do 3BA.')];
    if (s.C >= 6) return [B(3, 'C', 5, '1C-1D-3C', '3♣ — 18–22 HCP with a six-card club suit.', '3♣ — 18–22 PC z sześciokartowym kolorem treflowym.')];
    if (s.D >= 6) return [B(3, 'D', 5, '1C-1D-3D', '3♦ — 18–22 HCP with a six-card diamond suit.', '3♦ — 18–22 PC z sześciokartowym kolorem karowym.')];
    if (s.H >= 6) return [B(3, 'H', 5, '1C-1D-3H', '3♥ — 18–22 HCP with a six-card heart suit.', '3♥ — 18–22 PC z sześciokartowym kolorem kierowym.')];
    if (s.S >= 6) return [B(3, 'S', 5, '1C-1D-3S', '3♠ — 18–22 HCP with a six-card spade suit.', '3♠ — 18–22 PC z sześciokartowym kolorem pikowym.')];
    if (s.H >= 5) return [B(2, 'H', 5, '1C-1D-2H', '2♥ — 18–22 HCP with at least five hearts.', '2♥ — 18–22 PC z co najmniej pięcioma kierami.')];
    if (s.S >= 5) return [B(2, 'S', 5, '1C-1D-2S', '2♠ — 18–22 HCP with at least five spades.', '2♠ — 18–22 PC z co najmniej pięcioma pikami.')];
    if (s.D >= 5) return [B(2, 'D', 5, '1C-1D-2D', '2♦ — 18–22 HCP with at least five diamonds.', '2♦ — 18–22 PC z co najmniej pięcioma karami.')];
    if (s.C >= 5) return [B(2, 'C', 5, '1C-1D-2C', '2♣ — 18–22 HCP with at least five clubs.', '2♣ — 18–22 PC z co najmniej pięcioma treflami.')];
    if (s.H >= 4) return [B(1, 'H', 5, '1C-1D-1H-strong', '1♥ — 18–22 HCP with four hearts.', '1♥ — 18–22 PC z czterema kierami.')];
    if (s.S >= 4) return [B(1, 'S', 5, '1C-1D-1S-strong', '1♠ — 18–22 HCP with four spades.', '1♠ — 18–22 PC z czterema pikami.')];
    return [B(1, 'NT', 10, '1C-1D-1NT-18-20', '1NT — 18–20 balanced, to play.', '1BA — 18–20 PC, skład zrównoważony, kontrakt.')];
  }
  if (s.H >= 4) return [B(1, 'H', 5, '1C-1D-1H', '1♥ — four (or three) hearts, 12–17, not forcing.', '1♥ — cztery (lub trzy) kiery, 12–17 PC, nieforsująca.')];
  if (s.S >= 4) return [B(1, 'S', 5, '1C-1D-1S', '1♠ — four (or three) spades, 12–17, not forcing.', '1♠ — cztery (lub trzy) piki, 12–17 PC, nieforsująca.')];
  if (s.C >= 5) return [B(2, 'C', 5, '1C-1D-2C', '2♣ — 12–17 HCP with at least five clubs.', '2♣ — 12–17 PC z co najmniej pięcioma treflami.')];
  if (s.D >= 5) return [B(2, 'D', 5, '1C-1D-2D-weak', '2♦ — 12–17 HCP with at least five diamonds.', '2♦ — 12–17 PC z co najmniej pięcioma karami.')];
  if (analysis.features.balanced) return [B(1, 'NT', 5, '1C-1D-1NT', '1NT — 12–14 balanced, no four-card major.', '1BA — 12–14 PC, zrównoważony, bez czwórki starszej.')];
  return [passSuggestion(5)];
}

function after1C1H(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  if (H >= 18) {
    if (s.H >= 3) return [B(2, 'D', 5, 'odwrotka', '2♦ — Odwrotka: 18–22 HCP with a three-card heart fit; asks for length and strength. (Alert)', '2♦ — Odwrotka: 18–22 PC z trzykartowym fitem kierowym; pyta o długość i siłę. (Alert)', true, 0.95)];
    if (s.S >= 5) return [B(2, 'S', 5, '1C-1H-2S', '2♠ — 18–22 HCP with at least five spades, forcing.', '2♠ — 18–22 PC z co najmniej pięcioma pikami, forsuje.')];
    if (s.S >= 4) return [B(1, 'S', 5, '1C-1H-1S', '1♠ — four spades, fewer than four hearts, forcing one round.', '1♠ — cztery piki, mniej niż cztery kiery, forsuje na jedno okrążenie.')];
    if (s.C >= 5) return [B(2, 'C', 5, '1C-1H-2C', '2♣ — at least five clubs; 18–22 HCP.', '2♣ — co najmniej pięć trefli; 18–22 PC.')];
    return [B(2, 'NT', 5, '1C-1H-2NT', '2NT — 18–22 HCP, fewer than three hearts, forcing.', '2BA — 18–22 PC, mniej niż trzy kiery, forsuje.')];
  }
  if (s.H >= 4) {
    if (H >= 15) return [B(3, 'H', 5, '1C-1H-3H', '3♥ — 15–17 HCP with four hearts, invitational.', '3♥ — 15–17 PC z czterema kierami, inwit.')];
    return [B(2, 'H', 5, '1C-1H-2H', '2♥ — four hearts, 12–14 HCP, not forcing.', '2♥ — cztery kiery, 12–14 PC, nieforsująca.')];
  }
  if (s.S >= 4) return [B(1, 'S', 5, '1C-1H-1S', '1♠ — four spades and fewer than four hearts, 12–17 HCP, forcing one round.', '1♠ — cztery piki i mniej niż cztery kiery, 12–17 PC, forsuje na jedno okrążenie.')];
  if (s.C >= 5) return [B(2, 'C', 5, '1C-1H-2C', '2♣ — at least five clubs, 12–17 HCP.', '2♣ — co najmniej pięć trefli, 12–17 PC.')];
  if (H >= 15) return [B(2, 'NT', 5, '1C-1H-2NT-15-17', '2NT — 15–17 HCP, fewer than four hearts and no four-card spade suit, invitational.', '2BA — 15–17 PC, mniej niż cztery kiery i bez czwórki pików, inwit.')];
  return [B(1, 'NT', 5, '1C-1H-1NT', '1NT — 12–14 balanced, no four-card spade suit.', '1BA — 12–14 PC, skład zrównoważony, bez czwórki pików.')];
}

function after1C1S(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  if (H >= 18) {
    if (s.S >= 3) return [B(2, 'D', 5, 'odwrotka-spades', '2♦ — Odwrotka: 18–22 HCP with a three-card spade fit; asks for length and strength. (Alert)', '2♦ — Odwrotka: 18–22 PC z trzykartowym fitem pikowym; pyta o długość i siłę. (Alert)', true, 0.95)];
    if (s.H >= 5) return [B(2, 'H', 5, '1C-1S-2H', '2♥ — 18–22 HCP with at least five hearts, forcing.', '2♥ — 18–22 PC z co najmniej pięcioma kierami, forsuje.')];
    if (s.C >= 5) return [B(2, 'C', 5, '1C-1S-2C', '2♣ — at least five clubs; 18–22 HCP.', '2♣ — co najmniej pięć trefli; 18–22 PC.')];
    return [B(2, 'NT', 5, '1C-1S-2NT', '2NT — 18–22 HCP, fewer than three spades, forcing.', '2BA — 18–22 PC, mniej niż trzy piki, forsuje.')];
  }
  if (s.S >= 4) {
    if (H >= 15) return [B(3, 'S', 5, '1C-1S-3S', '3♠ — 15–17 HCP with four spades, invitational.', '3♠ — 15–17 PC z czterema pikami, inwit.')];
    return [B(2, 'S', 5, '1C-1S-2S', '2♠ — four spades, 12–14 HCP, not forcing.', '2♠ — cztery piki, 12–14 PC, nieforsująca.')];
  }
  if (s.C >= 5) return [B(2, 'C', 5, '1C-1S-2C', '2♣ — at least five clubs, 12–17 HCP.', '2♣ — co najmniej pięć trefli, 12–17 PC.')];
  if (H >= 15) return [B(2, 'NT', 5, '1C-1S-2NT-15-17', '2NT — 15–17 HCP, no four-card spade suit, invitational.', '2BA — 15–17 PC, bez czwórki pików, inwit.')];
  return [B(1, 'NT', 5, '1C-1S-1NT', '1NT — 12–14 balanced, no four-card spade suit; may have four hearts.', '1BA — 12–14 PC, skład zrównoważony, bez czwórki pików; może mieć cztery kiery.')];
}

function after1C1NT(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  if (H >= 18) {
    if (analysis.features.balanced && H <= 20) return [B(2, 'NT', 5, '1C-1NT-2NT', '2NT — 18–20 balanced, invitational to 3NT.', '2BA — 18–20 PC, zrównoważony, inwit do 3BA.')];
    if (analysis.features.balanced) return [B(3, 'NT', 5, '1C-1NT-3NT', '3NT — 21–22 balanced, to play.', '3BA — 21–22 PC, zrównoważony, kontrakt.')];
    if (s.C >= 6) return [B(3, 'C', 5, '1C-1NT-3C', '3♣ — 18–22 HCP with a six-card club suit.', '3♣ — 18–22 PC z sześciokartowym kolorem treflowym.')];
    if (s.D >= 5) return [B(2, 'D', 5, '1C-1NT-2D', '2♦ — 18–22 HCP with five diamonds.', '2♦ — 18–22 PC z pięcioma karami.')];
    if (s.H >= 5) return [B(2, 'H', 5, '1C-1NT-2H', '2♥ — 18–22 HCP with five hearts.', '2♥ — 18–22 PC z pięcioma kierami.')];
    if (s.S >= 5) return [B(2, 'S', 5, '1C-1NT-2S', '2♠ — 18–22 HCP with five spades.', '2♠ — 18–22 PC z pięcioma pikami.')];
    return [B(3, 'NT', 10, '1C-1NT-3NT', '3NT — 18–22 balanced, to play.', '3BA — 18–22 PC, zrównoważony, kontrakt.')];
  }
  if (s.C >= 5) return [B(2, 'C', 5, '1C-1NT-2C', '2♣ — at least five clubs, 12–17; not forcing.', '2♣ — co najmniej pięć trefli, 12–17; nieforsująca.')];
  if (H >= 15 && H <= 17 && analysis.features.balanced) {
    return [B(2, 'NT', 5, '1C-1NT-2NT-15-17', '2NT — 15–17 balanced, invitational to 3NT.', '2BA — 15–17 PC, zrównoważony, inwit do 3BA.')];
  }
  return [passSuggestion(5)];
}

function after1C2C(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  if (H >= 18) {
    if (analysis.features.balanced) return [B(3, 'NT', 5, '1C-2C-3NT', '3NT — 18–22 balanced with club support, to play.', '3BA — 18–22 PC, zrównoważony z fitem treflowym, kontrakt.')];
    if (s.D >= 5) return [B(2, 'D', 5, '1C-2C-2D', '2♦ — 18–22 HCP with five diamonds.', '2♦ — 18–22 PC z pięcioma karami.')];
    if (s.H >= 5) return [B(2, 'H', 5, '1C-2C-2H', '2♥ — 18–22 HCP with five hearts.', '2♥ — 18–22 PC z pięcioma kierami.')];
    if (s.S >= 5) return [B(2, 'S', 5, '1C-2C-2S', '2♠ — 18–22 HCP with five spades.', '2♠ — 18–22 PC z pięcioma pikami.')];
    return [B(3, 'NT', 10, '1C-2C-3NT', '3NT — 18–22 balanced, to play.', '3BA — 18–22 PC, zrównoważony, kontrakt.')];
  }
  if (s.D >= 5) return [B(2, 'D', 8, '1C-2C-2D-weak', '2♦ — 12–17 HCP with five diamonds.', '2♦ — 12–17 PC z pięcioma karami.')];
  if (s.H >= 4) return [B(2, 'H', 8, '1C-2C-2H-weak', '2♥ — 12–17 HCP with four hearts.', '2♥ — 12–17 PC z czterema kierami.')];
  if (s.S >= 4) return [B(2, 'S', 8, '1C-2C-2S-weak', '2♠ — 12–17 HCP with four spades.', '2♠ — 12–17 PC z czterema pikami.')];
  if (H >= 15 && H <= 17 && analysis.features.balanced) {
    return [B(3, 'NT', 5, '1C-2C-3NT-15-17', '3NT — 15–17 balanced with club support, to play.', '3BA — 15–17 PC, zrównoważony z fitem treflowym, kontrakt.')];
  }
  if (analysis.features.balanced) return [B(2, 'NT', 5, '1C-2C-2NT', '2NT — 12–14 balanced with club support, not forcing.', '2BA — 12–14 PC, zrównoważony z fitem treflowym, nieforsująca.')];
  return [B(3, 'C', 5, '1C-2C-3C', '3♣ — 12–14 HCP with a club fit, not forcing.', '3♣ — 12–14 PC z fitem treflowym, nieforsująca.')];
}

function after1C2D(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  if (H >= 18) {
    if (s.D >= 3) return [B(3, 'D', 5, '1C-2D-3D', '3♦ — 18–22 HCP with a diamond fit, forcing.', '3♦ — 18–22 PC z fitem karowym, forsuje.')];
    if (s.H >= 5) return [B(2, 'H', 5, '1C-2D-2H', '2♥ — 18–22 HCP with five hearts.', '2♥ — 18–22 PC z pięcioma kierami.')];
    if (s.S >= 5) return [B(2, 'S', 5, '1C-2D-2S', '2♠ — 18–22 HCP with five spades.', '2♠ — 18–22 PC z pięcioma pikami.')];
    return [B(3, 'NT', 5, '1C-2D-3NT', '3NT — 18–22 balanced, to play.', '3BA — 18–22 PC, zrównoważony, kontrakt.')];
  }
  if (s.D >= 3) return [B(3, 'D', 5, '1C-2D-3D', '3♦ — 12–17 HCP with a diamond fit, not forcing.', '3♦ — 12–17 PC z fitem karowym, nieforsująca.')];
  if (s.H >= 4) return [B(2, 'H', 8, '1C-2D-2H', '2♥ — 12–17 HCP with four hearts.', '2♥ — 12–17 PC z czterema kierami.')];
  if (s.S >= 4) return [B(2, 'S', 8, '1C-2D-2S', '2♠ — 12–17 HCP with four spades.', '2♠ — 12–17 PC z czterema pikami.')];
  if (H >= 15 && H <= 17 && analysis.features.balanced) {
    return [B(3, 'NT', 5, '1C-2D-3NT-15-17', '3NT — 15–17 balanced with diamond support, to play.', '3BA — 15–17 PC, zrównoważony z fitem karowym, kontrakt.')];
  }
  if (analysis.features.balanced) return [B(2, 'NT', 5, '1C-2D-2NT', '2NT — 12–14 balanced, not forcing.', '2BA — 12–14 PC, zrównoważony, nieforsująca.')];
  return [B(3, 'C', 5, '1C-2D-3C', '3♣ — 12–17 HCP with a club suit.', '3♣ — 12–17 PC z kolorem treflowym.')];
}

function after1M1NT(analysis: Analysis, strain: 'H' | 'S'): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  if (s[strain] >= 6) {
    if (H >= 18) {
      return [B(4, strain, 5, `1${strain}-1NT-4${strain}`, `4${strain} — 18–22 HCP with six ${strain === 'H' ? 'hearts' : 'spades'}, to play.`, `4${strain} — 18–22 PC z sześcioma ${strain === 'H' ? 'kierami' : 'pikami'}, kontrakt.`)];
    }
    if (H >= 15) {
      return [B(3, strain, 5, `1${strain}-1NT-3${strain}`, `3${strain} — 15–17 HCP with six ${strain === 'H' ? 'hearts' : 'spades'}, invitational.`, `3${strain} — 15–17 PC z sześcioma ${strain === 'H' ? 'kierami' : 'pikami'}, inwit.`)];
    }
    return [B(2, strain, 5, `1${strain}-1NT-2${strain}`, `2${strain} — 12–14 HCP with six ${strain === 'H' ? 'hearts' : 'spades'}, sign-off.`, `2${strain} — 12–14 PC z sześcioma ${strain === 'H' ? 'kierami' : 'pikami'}, kontrakt.`)];
  }
  if (H >= 18) {
    return [B(3, 'NT', 5, `1${strain}-1NT-3NT`, `3NT — 18–22 balanced opposite the 1NT response, to play.`, `3BA — 18–22 PC, zrównoważony naprzeciw odpowiedzi 1BA, kontrakt.`)];
  }
  if (H >= 15) {
    return [B(2, 'NT', 5, `1${strain}-1NT-2NT`, '2NT — 15–17 HCP, invitational to 3NT.', '2BA — 15–17 PC, inwit do 3BA.')];
  }
  return [passSuggestion(5)];
}

function afterGameTry(ctx: BidContext, analysis: Analysis, strain: 'H' | 'S'): BidSuggestion[] {
  const H = h(analysis);
  const fit = suitFit(analysis.hand, strain, 3);
  if (fit) {
    if (H >= 18) return [B(4, strain, 5, `1C-2${strain}-4${strain}`, `4${strain} — 18–22 HCP with a fit, to play.`, `4${strain} — 18–22 PC z fitem, kontrakt.`)];
    return [B(3, strain, 5, `1C-2${strain}-3${strain}`, `3${strain} — 12–17 HCP with a fit, forcing.`, `3${strain} — 12–17 PC z fitem, forsuje.`)];
  }
  if (analysis.features.balanced) return [B(2, 'NT', 5, 'balanced-2NT', '2NT — balanced, 12–14, not forcing.', '2BA — zrównoważony, 12–14 PC, nieforsująca.')];
  return [B(3, 'NT', 5, 'game-3NT', '3NT — to play.', '3BA — kontrakt.')];
}

function after1C2NT(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  if (h(analysis) >= 14) return [B(3, 'NT', 5, '1C-2NT-3NT', '3NT — 14+ HCP opposite the 11–12 invite.', '3BA — od 14 PC naprzeciw inwitu 11–12.')];
  return [passSuggestion(5)];
}

function after1D1H(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  if (H >= 18) {
    if (s.H >= 4) return [B(3, 'H', 5, '1D-1H-3H', '3♥ — 18–22 HCP with four hearts, forcing.', '3♥ — 18–22 PC z czterema kierami, forsuje.')];
    if (s.S >= 4) return [B(3, 'S', 5, '1D-1H-3S', '3♠ — 18–22 HCP with four spades, forcing.', '3♠ — 18–22 PC z czterema pikami, forsuje.')];
    if (s.C >= 5) return [B(3, 'C', 5, '1D-1H-3C', '3♣ — 18–22 HCP with five clubs, forcing.', '3♣ — 18–22 PC z pięcioma treflami, forsuje.')];
    if (s.D >= 6) return [B(3, 'D', 5, '1D-1H-3D', '3♦ — 18–22 HCP with six diamonds, forcing.', '3♦ — 18–22 PC z sześcioma karami, forsuje.')];
    if (analysis.features.balanced && H <= 20) return [B(2, 'NT', 5, '1D-1H-2NT', '2NT — 18–20 balanced, forcing.', '2BA — 18–20 PC, zrównoważony, forsuje.')];
    return [B(3, 'NT', 5, '1D-1H-3NT', '3NT — 21–22 balanced, to play.', '3BA — 21–22 PC, zrównoważony, kontrakt.')];
  }
  if (H >= 15) {
    if (s.S >= 4) return [B(2, 'S', 5, '1D-1H-2S', '2♠ — reverse: 15–17 HCP with four spades and five diamonds, forcing.', '2♠ — rewers: 15–17 PC z czterema pikami i pięcioma karami, forsuje.')];
    if (s.H >= 4) return [B(3, 'H', 8, '1D-1H-3H', '3♥ — 15–17 HCP with four hearts, forcing.', '3♥ — 15–17 PC z czterema kierami, forsuje.')];
    if (s.C >= 5 && s.D >= 5) return [B(3, 'C', 8, '1D-1H-3C', '3♣ — 15–17 HCP, 5–5 in the minors, forcing.', '3♣ — 15–17 PC, 5–5 w młodszych, forsuje.')];
    if (s.D >= 6 && topHonors(analysis.hand, 'D') >= 2) return [B(3, 'D', 8, '1D-1H-3D', '3♦ — 15–17 HCP with six diamonds and two top honours, forcing.', '3♦ — 15–17 PC z sześcioma karami i dwiema starszymi figurami, forsuje.')];
    return [B(2, 'NT', 5, '1D-1H-2NT', '2NT — 15–17 HCP, no four-card spade, not suitable for 1NT; forcing.', '2BA — 15–17 PC, bez czwórki pików, nieodpowiednie na 1BA; forsuje.')];
  }
  if (s.S >= 4) return [B(1, 'S', 5, '1D-1H-1S', '1♠ — four spades and fewer than four hearts, forcing one round.', '1♠ — cztery piki i mniej niż cztery kiery, forsuje na jedno okrążenie.')];
  if (s.H >= 4) return [B(2, 'H', 5, '1D-1H-2H', '2♥ — four hearts, 12–14 HCP, not forcing.', '2♥ — cztery kiery, 12–14 PC, nieforsująca.')];
  if (s.C >= 4 && s.D >= 5) return [B(2, 'C', 8, '1D-1H-2C', '2♣ — 12–14 HCP with five diamonds and four/five clubs.', '2♣ — 12–14 PC z pięcioma karami i czterema/pięcioma treflami.')];
  if (s.D >= 6) return [B(2, 'D', 8, '1D-1H-2D', '2♦ — 12–14 HCP with six diamonds.', '2♦ — 12–14 PC z sześcioma karami.')];
  return [B(1, 'NT', 5, '1D-1H-1NT', '1NT — 12–14 balanced, no four-card spade and fewer than four hearts.', '1BA — 12–14 PC, zrównoważony, bez czwórki pików i mniej niż cztery kiery.')];
}

function after1D1S(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  if (H >= 18) {
    if (s.S >= 4) return [B(3, 'S', 5, '1D-1S-3S', '3♠ — 18–22 HCP with four spades, forcing.', '3♠ — 18–22 PC z czterema pikami, forsuje.')];
    if (s.H >= 4) return [B(3, 'H', 5, '1D-1S-3H', '3♥ — 18–22 HCP with four hearts, forcing.', '3♥ — 18–22 PC z czterema kierami, forsuje.')];
    if (s.C >= 5) return [B(3, 'C', 5, '1D-1S-3C', '3♣ — 18–22 HCP, 5–5 in the minors, forcing.', '3♣ — 18–22 PC, 5–5 w młodszych, forsuje.')];
    if (s.D >= 6) return [B(3, 'D', 5, '1D-1S-3D', '3♦ — 18–22 HCP with six diamonds, forcing.', '3♦ — 18–22 PC z sześcioma karami, forsuje.')];
    if (analysis.features.balanced && H <= 20) return [B(2, 'NT', 5, '1D-1S-2NT', '2NT — 18–20 balanced, forcing.', '2BA — 18–20 PC, zrównoważony, forsuje.')];
    return [B(3, 'NT', 5, '1D-1S-3NT', '3NT — 21–22 balanced, to play.', '3BA — 21–22 PC, zrównoważony, kontrakt.')];
  }
  if (H >= 15) {
    if (s.H >= 4) return [B(2, 'H', 5, '1D-1S-2H', '2♥ — reverse: 15–17 HCP with four hearts and five diamonds, forcing.', '2♥ — rewers: 15–17 PC z czterema kierami i pięcioma karami, forsuje.')];
    if (s.S >= 4) return [B(3, 'S', 8, '1D-1S-3S', '3♠ — 15–17 HCP with four spades, forcing.', '3♠ — 15–17 PC z czterema pikami, forsuje.')];
    if (s.C >= 5 && s.D >= 5) return [B(3, 'C', 8, '1D-1S-3C', '3♣ — 15–17 HCP, 5–5 in the minors, forcing.', '3♣ — 15–17 PC, 5–5 w młodszych, forsuje.')];
    if (s.D >= 6 && topHonors(analysis.hand, 'D') >= 2) return [B(3, 'D', 8, '1D-1S-3D', '3♦ — 15–17 HCP with six diamonds and two top honours, forcing.', '3♦ — 15–17 PC z sześcioma karami i dwiema starszymi figurami, forsuje.')];
    return [B(2, 'NT', 5, '1D-1S-2NT', '2NT — 15–17 HCP, no spade fit, not suitable for 1NT; forcing.', '2BA — 15–17 PC, bez fitu pikowego, nieodpowiednie na 1BA; forsuje.')];
  }
  if (s.S >= 4) return [B(2, 'S', 5, '1D-1S-2S', '2♠ — four spades, 12–14 HCP, not forcing.', '2♠ — cztery piki, 12–14 PC, nieforsująca.')];
  if (s.H >= 4) return [B(1, 'NT', 8, '1D-1S-1NT', '1NT — 12–14 balanced, no four-card spade; may have four hearts.', '1BA — 12–14 PC, zrównoważony, bez czwórki pików; może mieć cztery kiery.')];
  if (s.C >= 4 && s.D >= 5) return [B(2, 'C', 8, '1D-1S-2C', '2♣ — 12–14 HCP with five diamonds and four/five clubs.', '2♣ — 12–14 PC z pięcioma karami i czterema/pięcioma treflami.')];
  if (s.D >= 6) return [B(2, 'D', 8, '1D-1S-2D', '2♦ — 12–14 HCP with six diamonds.', '2♦ — 12–14 PC z sześcioma karami.')];
  return [B(1, 'NT', 5, '1D-1S-1NT', '1NT — 12–14 balanced, no four-card spade.', '1BA — 12–14 PC, zrównoważony, bez czwórki pików.')];
}

function after1D1NT(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  if (H >= 18) {
    if (analysis.features.balanced && H <= 20) return [B(2, 'NT', 5, '1D-1NT-2NT', '2NT — 18–20 balanced, invitational.', '2BA — 18–20 PC, zrównoważony, inwit.')];
    if (analysis.features.balanced) return [B(3, 'NT', 5, '1D-1NT-3NT', '3NT — 21–22 balanced, to play.', '3BA — 21–22 PC, zrównoważony, kontrakt.')];
    if (s.D >= 6) return [B(3, 'D', 5, '1D-1NT-3D', '3♦ — 18–22 HCP with six diamonds.', '3♦ — 18–22 PC z sześcioma karami.')];
    return [B(3, 'NT', 5, '1D-1NT-3NT', '3NT — 18–22, to play.', '3BA — 18–22 PC, kontrakt.')];
  }
  if (H >= 15) {
    if (s.D >= 6 && topHonors(analysis.hand, 'D') >= 2) return [B(3, 'D', 5, '1D-1NT-3D', '3♦ — 15–17 HCP with six good diamonds.', '3♦ — 15–17 PC z sześcioma dobrymi karami.')];
    return [B(2, 'NT', 5, '1D-1NT-2NT', '2NT — 15–17 HCP, invitational to 3NT.', '2BA — 15–17 PC, inwit do 3BA.')];
  }
  if (s.D >= 6) return [B(2, 'D', 5, '1D-1NT-2D', '2♦ — 12–14 HCP with six diamonds.', '2♦ — 12–14 PC z sześcioma karami.')];
  if (s.C >= 5 && s.D >= 5) return [B(2, 'C', 5, '1D-1NT-2C', '2♣ — 12–14 HCP with five diamonds and five clubs.', '2♣ — 12–14 PC z pięcioma karami i pięcioma treflami.')];
  return [passSuggestion(5)];
}

function after1D2C(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  if (H >= 18) {
    if (s.C >= 3) return [B(3, 'C', 5, '1D-2C-3C', '3♣ — 18–22 HCP with a club fit, forcing.', '3♣ — 18–22 PC z fitem treflowym, forsuje.')];
    if (s.H >= 5) return [B(2, 'H', 5, '1D-2C-2H', '2♥ — 18–22 HCP with five hearts.', '2♥ — 18–22 PC z pięcioma kierami.')];
    if (s.S >= 5) return [B(2, 'S', 5, '1D-2C-2S', '2♠ — 18–22 HCP with five spades.', '2♠ — 18–22 PC z pięcioma pikami.')];
    return [B(3, 'NT', 5, '1D-2C-3NT', '3NT — 18–22 balanced, to play.', '3BA — 18–22 PC, zrównoważony, kontrakt.')];
  }
  if (s.C >= 3) return [B(3, 'C', 5, '1D-2C-3C', '3♣ — 12–17 HCP with a club fit, not forcing.', '3♣ — 12–17 PC z fitem treflowym, nieforsująca.')];
  if (s.H >= 4) return [B(2, 'H', 8, '1D-2C-2H', '2♥ — 12–17 HCP with four hearts.', '2♥ — 12–17 PC z czterema kierami.')];
  if (s.S >= 4) return [B(2, 'S', 8, '1D-2C-2S', '2♠ — 12–17 HCP with four spades.', '2♠ — 12–17 PC z czterema pikami.')];
  if (s.D >= 6) return [B(2, 'D', 5, '1D-2C-2D', '2♦ — 12–17 HCP with six diamonds.', '2♦ — 12–17 PC z sześcioma karami.')];
  return [B(2, 'NT', 5, '1D-2C-2NT', '2NT — 12–14 balanced, not forcing.', '2BA — 12–14 PC, zrównoważony, nieforsująca.')];
}

function after1D2D(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  if (H >= 18) return [B(3, 'D', 5, '1D-2D-3D', '3♦ — 18–22 HCP with a diamond fit, forcing.', '3♦ — 18–22 PC z fitem karowym, forsuje.')];
  if (H >= 15) return [B(3, 'D', 5, '1D-2D-3D-invite', '3♦ — 15–17 HCP with a diamond fit, invitational.', '3♦ — 15–17 PC z fitem karowym, inwit.')];
  if (H >= 13 && analysis.features.balanced) return [B(2, 'NT', 8, '1D-2D-2NT', '2NT — 13–14 balanced opposite the constructive raise, invitational.', '2BA — 13–14 PC, zrównoważony naprzeciw podniesienia konstruktywnego, inwit.')];
  return [passSuggestion(5)];
}

function afterMajorGameTry(ctx: BidContext, analysis: Analysis, strain: 'H' | 'S'): BidSuggestion[] {
  const H = h(analysis);
  if (H >= 18) return [B(4, strain, 5, 'major-4M', `4${strain} — 18–22 HCP with a fit, to play.`, `4${strain} — 18–22 PC z fitem, kontrakt.`)];
  if (suitFit(analysis.hand, strain, 3)) return [B(3, strain, 8, 'major-3M', `3${strain} — 12–17 HCP with a fit, invitational.`, `3${strain} — 12–17 PC z fitem, inwit.`)];
  return [B(3, 'NT', 8, 'major-3NT', '3NT — to play.', '3BA — kontrakt.')];
}

function after1H1S(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  if (H >= 18) {
    if (s.C >= 5) return [B(3, 'C', 5, '1H-1S-3C', '3♣ — 18–22 HCP with five hearts and five clubs, forcing.', '3♣ — 18–22 PC z pięcioma kierami i pięcioma treflami, forsuje.')];
    if (s.D >= 5) return [B(3, 'D', 5, '1H-1S-3D', '3♦ — 18–22 HCP with five hearts and five diamonds, forcing.', '3♦ — 18–22 PC z pięcioma kierami i pięcioma karami, forsuje.')];
    if (s.H >= 6) return [B(3, 'H', 5, '1H-1S-3H', '3♥ — 18–22 HCP with six hearts, forcing.', '3♥ — 18–22 PC z sześcioma kierami, forsuje.')];
    if (s.S >= 4) return [B(3, 'S', 5, '1H-1S-3S', '3♠ — 18–22 HCP with four spades, forcing.', '3♠ — 18–22 PC z czterema pikami, forsuje.')];
    if (analysis.features.balanced) return [B(2, 'NT', 5, '1H-1S-2NT', '2NT — 18–22 balanced, forcing.', '2BA — 18–22 PC, zrównoważony, forsuje.')];
    return [B(3, 'NT', 5, '1H-1S-3NT', '3NT — 18–22 balanced, to play.', '3BA — 18–22 PC, zrównoważony, kontrakt.')];
  }
  if (H >= 15) {
    if (s.S >= 4) return [B(2, 'S', 5, '1H-1S-2S', '2♠ — four spades, 15–17 HCP, not forcing.', '2♠ — cztery piki, 15–17 PC, nieforsująca.')];
    if (s.C >= 5) return [B(3, 'C', 8, '1H-1S-3C', '3♣ — 15–17 HCP with five hearts and five clubs, forcing.', '3♣ — 15–17 PC z pięcioma kierami i pięcioma treflami, forsuje.')];
    if (s.D >= 5) return [B(3, 'D', 8, '1H-1S-3D', '3♦ — 15–17 HCP with five hearts and five diamonds, forcing.', '3♦ — 15–17 PC z pięcioma kierami i pięcioma karami, forsuje.')];
    if (s.H >= 6) return [B(3, 'H', 8, '1H-1S-3H', '3♥ — 15–17 HCP with six hearts, forcing.', '3♥ — 15–17 PC z sześcioma kierami, forsuje.')];
    return [B(2, 'NT', 5, '1H-1S-2NT', '2NT — 15–17 HCP, no four-card spade, forcing.', '2BA — 15–17 PC, bez czwórki pików, forsuje.')];
  }
  if (s.S >= 4) return [B(2, 'S', 5, '1H-1S-2S', '2♠ — four spades, 12–14 HCP, not forcing.', '2♠ — cztery piki, 12–14 PC, nieforsująca.')];
  if (s.H >= 6) return [B(2, 'H', 5, '1H-1S-2H', '2♥ — six hearts, 12–14 HCP, not forcing.', '2♥ — sześć kierów, 12–14 PC, nieforsująca.')];
  if (s.C >= 4 && s.D < 4) return [B(2, 'C', 8, '1H-1S-2C', '2♣ — five hearts and four or five clubs, forcing one round.', '2♣ — pięć kierów i cztery lub pięć trefli, forsuje na jedno okrążenie.')];
  if (s.D >= 4) return [B(2, 'D', 8, '1H-1S-2D', '2♦ — five hearts and four or five diamonds, forcing one round.', '2♦ — pięć kierów i cztery lub pięć kar, forsuje na jedno okrążenie.')];
  return [B(1, 'NT', 5, '1H-1S-1NT', '1NT — 12–14 balanced, no four-card spade.', '1BA — 12–14 PC, zrównoważony, bez czwórki pików.')];
}

function after1H2C(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  if (H >= 18) {
    if (s.D >= 4) return [B(3, 'D', 5, '1H-2C-3D', '3♦ — 18–22 HCP, 5–5 in hearts and diamonds, forcing.', '3♦ — 18–22 PC, 5–5 kiery i kara, forsuje.')];
    if (s.S >= 4) return [B(3, 'S', 5, '1H-2C-3S', '3♠ — 18–22 HCP with five hearts and four spades, forcing.', '3♠ — 18–22 PC z pięcioma kierami i czterema pikami, forsuje.')];
    if (s.H >= 6) return [B(4, 'H', 5, '1H-2C-4H', '4♥ — 18–22 HCP with six hearts, to play.', '4♥ — 18–22 PC z sześcioma kierami, kontrakt.')];
    if (analysis.features.balanced) return [B(3, 'NT', 5, '1H-2C-3NT', '3NT — 18–22 balanced, to play.', '3BA — 18–22 PC, zrównoważony, kontrakt.')];
    return [B(2, 'NT', 5, '1H-2C-2NT', '2NT — 18–20 balanced, forcing.', '2BA — 18–20 PC, zrównoważony, forsuje.')];
  }
  if (s.H >= 6) return [B(2, 'H', 5, '1H-2C-2H', '2♥ — 12–14 HCP with six hearts.', '2♥ — 12–14 PC z sześcioma kierami.')];
  if (s.S >= 4 && H >= 15) return [B(2, 'S', 5, '1H-2C-2S', '2♠ — reverse: 15–17 HCP with five hearts and four spades, forcing.', '2♠ — rewers: 15–17 PC z pięcioma kierami i czterema pikami, forsuje.')];
  if (s.D >= 4) return [B(2, 'D', 5, '1H-2C-2D', '2♦ — 12–17 HCP with five hearts and four/five diamonds, forcing one round.', '2♦ — 12–17 PC z pięcioma kierami i czterema/pięcioma karami, forsuje na jedno okrążenie.')];
  if (s.C >= 4) return [B(3, 'C', 5, '1H-2C-3C', '3♣ — 12–14 HCP with five hearts and four clubs.', '3♣ — 12–14 PC z pięcioma kierami i czterema treflami.')];
  if (analysis.features.balanced) return [B(2, 'NT', 5, '1H-2C-2NT', '2NT — 12–14 balanced with five hearts, not forcing.', '2BA — 12–14 PC, zrównoważony z pięcioma kierami, nieforsująca.')];
  return [B(3, 'NT', 5, '1H-2C-3NT', '3NT — to play.', '3BA — kontrakt.')];
}

function after1H2D(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  if (H >= 18) {
    if (s.C >= 5) return [B(3, 'C', 5, '1H-2D-3C', '3♣ — 18–22 HCP, 5–5 in hearts and clubs, forcing.', '3♣ — 18–22 PC, 5–5 kiery i trefle, forsuje.')];
    if (s.H >= 6) return [B(4, 'H', 5, '1H-2D-4H', '4♥ — 18–22 HCP with six hearts, to play.', '4♥ — 18–22 PC z sześcioma kierami, kontrakt.')];
    if (analysis.features.balanced) return [B(3, 'NT', 5, '1H-2D-3NT', '3NT — 18–22 balanced, to play.', '3BA — 18–22 PC, zrównoważony, kontrakt.')];
    return [B(2, 'NT', 5, '1H-2D-2NT', '2NT — 18–20 balanced, forcing.', '2BA — 18–20 PC, zrównoważony, forsuje.')];
  }
  if (s.H >= 6) return [B(2, 'H', 5, '1H-2D-2H', '2♥ — 12–14 HCP with six hearts.', '2♥ — 12–14 PC z sześcioma kierami.')];
  if (s.S >= 4 && H >= 15) return [B(2, 'S', 5, '1H-2D-2S', '2♠ — reverse: 15–17 HCP with five hearts and four spades, forcing.', '2♠ — rewers: 15–17 PC z pięcioma kierami i czterema pikami, forsuje.')];
  if (s.D >= 4) return [B(3, 'D', 5, '1H-2D-3D', '3♦ — 12–14 HCP with five hearts and four diamonds.', '3♦ — 12–14 PC z pięcioma kierami i czterema karami.')];
  if (analysis.features.balanced) return [B(2, 'NT', 5, '1H-2D-2NT', '2NT — 12–14 balanced with five hearts, not forcing.', '2BA — 12–14 PC, zrównoważony z pięcioma kierami, nieforsująca.')];
  return [B(3, 'C', 5, '1H-2D-3C', '3♣ — 15–17 HCP, 5–5 in hearts and clubs, forcing.', '3♣ — 15–17 PC, 5–5 kiery i trefle, forsuje.')];
}

function after1H2S(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  if (suitFit(analysis.hand, 'S', 3)) {
    return [B(H >= 18 ? 4 : 3, 'S', 5, '1H-2S-fit', H >= 18 ? '4♠ — 18–22 HCP with a spade fit, to play.' : '3♠ — 12–17 HCP with a spade fit, forcing.', H >= 18 ? '4♠ — 18–22 PC z fitem pikowym, kontrakt.' : '3♠ — 12–17 PC z fitem pikowym, forsuje.')];
  }
  if (analysis.features.balanced) return [B(3, 'NT', 5, '1H-2S-3NT', '3NT — balanced, no spade fit, to play.', '3BA — zrównoważony, bez fitu pikowego, kontrakt.')];
  if (analysis.features.shape.H >= 6) return [B(3, 'H', 5, '1H-2S-3H', '3♥ — six hearts, forcing.', '3♥ — sześć kierów, forsuje.')];
  return [B(3, 'H', 5, '1H-2S-3H-five', '3♥ — five hearts, no spade fit, forcing.', '3♥ — pięć kierów, bez fitu pikowego, forsuje.')];
}

function after1S2C(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  if (H >= 18) {
    if (s.D >= 4) return [B(3, 'D', 5, '1S-2C-3D', '3♦ — 18–22 HCP, 5–5 in spades and diamonds, forcing.', '3♦ — 18–22 PC, 5–5 piki i kara, forsuje.')];
    if (s.H >= 4) return [B(3, 'H', 5, '1S-2C-3H', '3♥ — 18–22 HCP with five spades and four hearts, forcing.', '3♥ — 18–22 PC z pięcioma pikami i czterema kierami, forsuje.')];
    if (s.S >= 6) return [B(4, 'S', 5, '1S-2C-4S', '4♠ — 18–22 HCP with six spades, to play.', '4♠ — 18–22 PC z sześcioma pikami, kontrakt.')];
    if (analysis.features.balanced) return [B(3, 'NT', 5, '1S-2C-3NT', '3NT — 18–22 balanced, to play.', '3BA — 18–22 PC, zrównoważony, kontrakt.')];
    return [B(2, 'NT', 5, '1S-2C-2NT', '2NT — 18–20 balanced, forcing.', '2BA — 18–20 PC, zrównoważony, forsuje.')];
  }
  if (s.S >= 6) return [B(2, 'S', 5, '1S-2C-2S', '2♠ — 12–14 HCP with six spades.', '2♠ — 12–14 PC z sześcioma pikami.')];
  if (s.H >= 4) return [B(2, 'H', 5, '1S-2C-2H', '2♥ — 12–17 HCP with five spades and four/five hearts, forcing one round.', '2♥ — 12–17 PC z pięcioma pikami i czterema/pięcioma kierami, forsuje na jedno okrążenie.')];
  if (s.D >= 4) return [B(2, 'D', 5, '1S-2C-2D', '2♦ — 12–17 HCP with five spades and four/five diamonds, forcing one round.', '2♦ — 12–17 PC z pięcioma pikami i czterema/pięcioma karami, forsuje na jedno okrążenie.')];
  if (s.C >= 4) return [B(3, 'C', 5, '1S-2C-3C', '3♣ — 12–14 HCP with five spades and four clubs.', '3♣ — 12–14 PC z pięcioma pikami i czterema treflami.')];
  if (analysis.features.balanced) return [B(2, 'NT', 5, '1S-2C-2NT', '2NT — 12–14 balanced with five spades, not forcing.', '2BA — 12–14 PC, zrównoważony z pięcioma pikami, nieforsująca.')];
  return [B(3, 'NT', 5, '1S-2C-3NT', '3NT — to play.', '3BA — kontrakt.')];
}

function after1S2D(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  if (H >= 18) {
    if (s.H >= 4) return [B(3, 'H', 5, '1S-2D-3H', '3♥ — 18–22 HCP with five spades and four hearts, forcing.', '3♥ — 18–22 PC z pięcioma pikami i czterema kierami, forsuje.')];
    if (s.C >= 5) return [B(3, 'C', 5, '1S-2D-3C', '3♣ — 18–22 HCP, 5–5 in spades and clubs, forcing.', '3♣ — 18–22 PC, 5–5 piki i trefle, forsuje.')];
    if (s.S >= 6) return [B(4, 'S', 5, '1S-2D-4S', '4♠ — 18–22 HCP with six spades, to play.', '4♠ — 18–22 PC z sześcioma pikami, kontrakt.')];
    if (analysis.features.balanced) return [B(3, 'NT', 5, '1S-2D-3NT', '3NT — 18–22 balanced, to play.', '3BA — 18–22 PC, zrównoważony, kontrakt.')];
    return [B(2, 'NT', 5, '1S-2D-2NT', '2NT — 18–20 balanced, forcing.', '2BA — 18–20 PC, zrównoważony, forsuje.')];
  }
  if (s.S >= 6) return [B(2, 'S', 5, '1S-2D-2S', '2♠ — 12–14 HCP with six spades.', '2♠ — 12–14 PC z sześcioma pikami.')];
  if (s.H >= 4) return [B(2, 'H', 5, '1S-2D-2H', '2♥ — 12–17 HCP with five spades and four/five hearts, forcing one round.', '2♥ — 12–17 PC z pięcioma pikami i czterema/pięcioma kierami, forsuje na jedno okrążenie.')];
  if (s.D >= 4) return [B(3, 'D', 5, '1S-2D-3D', '3♦ — 12–14 HCP with five spades and four diamonds.', '3♦ — 12–14 PC z pięcioma pikami i czterema karami.')];
  if (analysis.features.balanced) return [B(2, 'NT', 5, '1S-2D-2NT', '2NT — 12–14 balanced with five spades, not forcing.', '2BA — 12–14 PC, zrównoważony z pięcioma pikami, nieforsująca.')];
  return [B(3, 'C', 5, '1S-2D-3C', '3♣ — 15–17 HCP, 5–5 in spades and clubs, forcing.', '3♣ — 15–17 PC, 5–5 piki i trefle, forsuje.')];
}

function after1S2H(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  if (H >= 18) {
    if (s.H >= 4) return [B(3, 'H', 5, '1S-2H-3H', '3♥ — 18–22 HCP with a heart fit, forcing.', '3♥ — 18–22 PC z fitem kierowym, forsuje.')];
    if (s.C >= 5) return [B(3, 'C', 5, '1S-2H-3C', '3♣ — 18–22 HCP, 5–5 in spades and clubs, forcing.', '3♣ — 18–22 PC, 5–5 piki i trefle, forsuje.')];
    if (s.D >= 5) return [B(3, 'D', 5, '1S-2H-3D', '3♦ — 18–22 HCP, 5–5 in spades and diamonds, forcing.', '3♦ — 18–22 PC, 5–5 piki i kara, forsuje.')];
    if (s.S >= 6) return [B(4, 'S', 5, '1S-2H-4S', '4♠ — 18–22 HCP with six spades, to play.', '4♠ — 18–22 PC z sześcioma pikami, kontrakt.')];
    if (analysis.features.balanced) return [B(3, 'NT', 5, '1S-2H-3NT', '3NT — 18–22 balanced, to play.', '3BA — 18–22 PC, zrównoważony, kontrakt.')];
    return [B(2, 'NT', 5, '1S-2H-2NT', '2NT — 18–20 balanced, forcing.', '2BA — 18–20 PC, zrównoważony, forsuje.')];
  }
  if (s.H >= 4) return [B(3, 'H', 5, '1S-2H-3H', '3♥ — 12–14 HCP with five spades and four hearts.', '3♥ — 12–14 PC z pięcioma pikami i czterema kierami.')];
  if (s.S >= 6) return [B(2, 'S', 5, '1S-2H-2S', '2♠ — 12–14 HCP with six spades.', '2♠ — 12–14 PC z sześcioma pikami.')];
  if (s.C >= 4) return [B(3, 'C', 5, '1S-2H-3C', '3♣ — 15–17 HCP, 5–4(5) in spades and clubs.', '3♣ — 15–17 PC, 5–4(5) piki i trefle.')];
  if (s.D >= 4) return [B(3, 'D', 5, '1S-2H-3D', '3♦ — 15–17 HCP, 5–4(5) in spades and diamonds.', '3♦ — 15–17 PC, 5–4(5) piki i kara.')];
  if (analysis.features.balanced) return [B(2, 'NT', 5, '1S-2H-2NT', '2NT — 12–14 balanced with five spades, not forcing.', '2BA — 12–14 PC, zrównoważony z pięcioma pikami, nieforsująca.')];
  return [B(3, 'NT', 5, '1S-2H-3NT', '3NT — to play.', '3BA — kontrakt.')];
}

function staymanResponse(analysis: Analysis): BidSuggestion[] {
  const s = analysis.features.shape;
  if (s.H >= 4 && s.S >= 4) return [B(2, 'H', 5, 'stayman-2H', '2♥ — four hearts (may also hold four spades).', '2♥ — cztery kiery (może też mieć cztery piki).')];
  if (s.H >= 4) return [B(2, 'H', 5, 'stayman-2H', '2♥ — four hearts.', '2♥ — cztery kiery.')];
  if (s.S >= 4) return [B(2, 'S', 5, 'stayman-2S', '2♠ — four spades, denies four hearts.', '2♠ — cztery piki, wyklucza cztery kiery.')];
  return [B(2, 'D', 5, 'stayman-2D', '2♦ — no four-card major.', '2♦ — brak czwórki starszej.')];
}

function after1NT2C(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  return staymanResponse(analysis);
}

function after2NT3C(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const s = analysis.features.shape;
  if (s.H >= 4 && s.S >= 4) return [B(3, 'H', 5, '2NT-stayman-3H', '3♥ — four hearts (may also hold four spades).', '3♥ — cztery kiery (może też mieć cztery piki).')];
  if (s.H >= 4) return [B(3, 'H', 5, '2NT-stayman-3H', '3♥ — four hearts.', '3♥ — cztery kiery.')];
  if (s.S >= 4) return [B(3, 'S', 5, '2NT-stayman-3S', '3♠ — four spades, denies four hearts.', '3♠ — cztery piki, wyklucza cztery kiery.')];
  return [B(3, 'D', 5, '2NT-stayman-3D', '3♦ — no four-card major.', '3♦ — brak czwórki starszej.')];
}

export function openerRebid(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const key = analysis.ourBids.map((item) => callKey(item.call)).join('-');
  switch (key) {
    case '1C-1D': return after1C1D(ctx, analysis);
    case '1C-1H': return after1C1H(ctx, analysis);
    case '1C-1S': return after1C1S(ctx, analysis);
    case '1C-1NT': return after1C1NT(ctx, analysis);
    case '1C-2C': return after1C2C(ctx, analysis);
    case '1C-2D': return after1C2D(ctx, analysis);
    case '1C-2H': return afterGameTry(ctx, analysis, 'H');
    case '1C-2S': return afterGameTry(ctx, analysis, 'S');
    case '1C-2NT': return after1C2NT(ctx, analysis);
    case '1C-3NT': return [passSuggestion(5)];
    case '1D-1H': return after1D1H(ctx, analysis);
    case '1D-1S': return after1D1S(ctx, analysis);
    case '1D-1NT': return after1D1NT(ctx, analysis);
    case '1D-2C': return after1D2C(ctx, analysis);
    case '1D-2D': return after1D2D(ctx, analysis);
    case '1D-2H': return afterGameTry(ctx, analysis, 'H');
    case '1D-2S': return afterGameTry(ctx, analysis, 'S');
    case '1D-2NT': return h(analysis) >= 14 ? [B(3, 'NT', 5, '1D-2NT-3NT', '3NT — 14+ opposite the 11–12 invite.', '3BA — od 14 PC naprzeciw inwitu 11–12.')] : [passSuggestion(5)];
    case '1D-3NT': return [passSuggestion(5)];
    case '1H-1S': return after1H1S(ctx, analysis);
    case '1H-1NT': return after1M1NT(analysis, 'H');
    case '1H-2C': return after1H2C(ctx, analysis);
    case '1H-2D': return after1H2D(ctx, analysis);
    case '1H-2H': return afterMajorGameTry(ctx, analysis, 'H');
    case '1H-2S': return after1H2S(ctx, analysis);
    case '1H-2NT': return h(analysis) >= 14 ? [B(3, 'NT', 5, '1H-2NT-3NT', '3NT — 14+ opposite the 11–12 invite.', '3BA — od 14 PC naprzeciw inwitu 11–12.')] : [passSuggestion(5)];
    case '1H-3H': return h(analysis) >= 14 ? [B(4, 'H', 5, '1H-3H-4H', '4♥ — 14+ HCP with a heart fit, to play.', '4♥ — od 14 PC z fitem kierowym, kontrakt.')] : [passSuggestion(5)];
    case '1H-3NT': return [passSuggestion(5)];
    case '1H-4H': return [passSuggestion(5)];
    case '1S-1NT': return after1M1NT(analysis, 'S');
    case '1S-2C': return after1S2C(ctx, analysis);
    case '1S-2D': return after1S2D(ctx, analysis);
    case '1S-2H': return after1S2H(ctx, analysis);
    case '1S-2S': return afterMajorGameTry(ctx, analysis, 'S');
    case '1S-2NT': return h(analysis) >= 14 ? [B(3, 'NT', 5, '1S-2NT-3NT', '3NT — 14+ opposite the 11–12 invite.', '3BA — od 14 PC naprzeciw inwitu 11–12.')] : [passSuggestion(5)];
    case '1S-3S': return h(analysis) >= 14 ? [B(4, 'S', 5, '1S-3S-4S', '4♠ — 14+ HCP with a spade fit, to play.', '4♠ — od 14 PC z fitem pikowym, kontrakt.')] : [passSuggestion(5)];
    case '1S-3NT': return [passSuggestion(5)];
    case '1S-4S': return [passSuggestion(5)];
    case '1NT-2C': return after1NT2C(ctx, analysis);
    case '1NT-2D': return [B(2, 'H', 5, '1NT-transfer-hearts', '2♥ — automatic acceptance of the heart transfer.', '2♥ — automatyczne przyjęcie teksasa na kiery.', true)];
    case '1NT-2H': return [B(2, 'S', 5, '1NT-transfer-spades', '2♠ — automatic acceptance of the spade transfer.', '2♠ — automatyczne przyjęcie teksasa na piki.', true)];
    case '1NT-2S': return [B(3, 'C', 5, '1NT-transfer-clubs', '3♣ — automatic acceptance of the club transfer.', '3♣ — automatyczne przyjęcie teksasa na trefle.', true)];
    case '1NT-2NT': return h(analysis) >= 16 ? [B(3, 'NT', 5, '1NT-2NT-3NT', '3NT — 16–17 HCP opposite the 8–9 invite.', '3BA — 16–17 PC naprzeciw inwitu 8–9.')] : [passSuggestion(5)];
    case '1NT-3C': return [B(3, 'D', 5, '1NT-transfer-diamonds', '3♦ — automatic acceptance of the diamond transfer.', '3♦ — automatyczne przyjęcie teksasa na kara.', true)];
    case '1NT-3NT': return [passSuggestion(5)];
    case '1NT-4C': return [passSuggestion(5)];
    case '2C-2D':
      if (analysis.features.shape.H >= 5) return [B(3, 'H', 5, '2C-2D-3H', '3♥ — five hearts.', '3♥ — pięć kierów.')];
      if (analysis.features.shape.S >= 5) return [B(3, 'S', 5, '2C-2D-3S', '3♠ — five spades.', '3♠ — pięć pików.')];
      if (analysis.features.shape.H >= 4) return [B(2, 'H', 5, '2C-2D-2H', '2♥ — four hearts.', '2♥ — cztery kiery.')];
      if (analysis.features.shape.S >= 4) return [B(2, 'S', 5, '2C-2D-2S', '2♠ — four spades.', '2♠ — cztery piki.')];
      if (analysis.features.shape.C >= 5) return [B(3, 'C', 5, '2C-2D-3C', '3♣ — five clubs.', '3♣ — pięć trefli.')];
      if (analysis.features.shape.D >= 5) return [B(3, 'D', 5, '2C-2D-3D', '3♦ — five diamonds.', '3♦ — pięć kar.')];
      return [B(2, 'NT', 5, '2C-2D-2NT', '2NT — balanced, 25+ HCP, no four-card major or five-card minor. Further Stayman and transfers apply.', '2BA — zrównoważony, 25+ PC, bez czwórki starszej i pięciokartu młodszego. Dalej Stayman i teksasy.')];
    case '2C-2H':
      if (analysis.features.shape.H >= 3) return [B(3, 'H', 5, '2C-2H-3H', '3♥ — heart fit, forcing.', '3♥ — fit kierowy, forsuje.')];
      return [B(2, 'NT', 5, '2C-2H-2NT', '2NT — balanced, no heart fit.', '2BA — zrównoważony, bez fitu kierowego.')];
    case '2C-2S':
      if (analysis.features.shape.S >= 3) return [B(3, 'S', 5, '2C-2S-3S', '3♠ — spade fit, forcing.', '3♠ — fit pikowy, forsuje.')];
      return [B(2, 'NT', 5, '2C-2S-2NT', '2NT — balanced, no spade fit.', '2BA — zrównoważony, bez fitu pikowego.')];
    case '2C-2NT': return [B(3, 'NT', 5, '2C-2NT-3NT', '3NT — balanced 25+, to play.', '3BA — 25+ PC, kontrakt.')];
    case '2C-3C': return [B(3, 'NT', 5, '2C-3C-3NT', '3NT — to play; clubs are a possible source of tricks.', '3BA — kontrakt; trefle mogą dawać lewy.')];
    case '2C-3D': return [B(3, 'NT', 5, '2C-3D-3NT', '3NT — to play.', '3BA — kontrakt.')];
    case '2C-3H': return [B(4, 'H', 5, '2C-3H-4H', '4♥ — heart fit, to play.', '4♥ — fit kierowy, kontrakt.')];
    case '2C-3S': return [B(4, 'S', 5, '2C-3S-4S', '4♠ — spade fit, to play.', '4♠ — fit pikowy, kontrakt.')];
    case '2D-2NT': return [B(3, 'D', 10, '2D-2NT-3D', '3♦ — minimum weak two; no side feature to show.', '3♦ — minimalny blok; brak bocznej wartości do pokazania.')];
    case '2D-3D': return h(analysis) >= 10
      ? [B(4, 'D', 5, '2D-3D-4D', '4♦ — maximum weak two opposite the invite, to play.', '4♦ — maksymalny blok naprzeciw inwitu, kontrakt.')]
      : [passSuggestion(5)];
    case '2D-2H': return [passSuggestion(5)];
    case '2D-2S': return [passSuggestion(5)];
    case '2D-3NT': return [passSuggestion(5)];
    case '2D-4D': return [passSuggestion(5)];
    case '2H-2S': {
      const s = analysis.features.shape;
      if (s.S <= 1) return [B(2, 'NT', 5, '2H-2S-2NT', '2NT — spade shortness. (Alert)', '2BA — krótkość pikowa. (Alert)', true)];
      if (s.C <= 1) return [B(3, 'C', 5, '2H-2S-3C', '3♣ — club shortness. (Alert)', '3♣ — krótkość treflowa. (Alert)', true)];
      if (s.D <= 1) return [B(3, 'D', 5, '2H-2S-3D', '3♦ — diamond shortness. (Alert)', '3♦ — krótkość karowa. (Alert)', true)];
      return [B(3, 'H', 5, '2H-2S-3H', '3♥ — no shortness. (Alert)', '3♥ — brak krótkości. (Alert)', true)];
    }
    case '2H-2NT': return [B(3, 'H', 20, '2H-2NT', '3♥ — no fit, minimum weak two.', '3♥ — brak fitu, minimalny blok.')];
    case '2H-3H': return [passSuggestion(5)];
    case '2H-4H': return [passSuggestion(5)];
    case '2H-3NT': return [passSuggestion(5)];
    case '2S-2NT': {
      const s = analysis.features.shape;
      if (s.C <= 1) return [B(3, 'C', 5, '2S-2NT-3C', '3♣ — club shortness. (Alert)', '3♣ — krótkość treflowa. (Alert)', true)];
      if (s.D <= 1) return [B(3, 'D', 5, '2S-2NT-3D', '3♦ — diamond shortness. (Alert)', '3♦ — krótkość karowa. (Alert)', true)];
      if (s.H <= 1) return [B(3, 'H', 5, '2S-2NT-3H', '3♥ — heart shortness. (Alert)', '3♥ — krótkość kierowa. (Alert)', true)];
      return [B(3, 'S', 5, '2S-2NT-3S', '3♠ — no shortness. (Alert)', '3♠ — brak krótkości. (Alert)', true)];
    }
    case '2S-3S': return [passSuggestion(5)];
    case '2S-4S': return [passSuggestion(5)];
    case '2S-3NT': return [passSuggestion(5)];
    case '2NT-3C': return after2NT3C(ctx, analysis);
    case '2NT-3D': return [B(3, 'H', 5, '2NT-transfer-hearts', '3♥ — automatic acceptance of the heart transfer.', '3♥ — automatyczne przyjęcie teksasa na kiery.', true)];
    case '2NT-3H': return [B(3, 'S', 5, '2NT-transfer-spades', '3♠ — automatic acceptance of the spade transfer.', '3♠ — automatyczne przyjęcie teksasa na piki.', true)];
    case '2NT-3S': return [B(4, 'C', 5, '2NT-transfer-clubs', '4♣ — automatic acceptance of the club transfer. (The direct 4♣ is Gerber.)', '4♣ — automatyczne przyjęcie teksasa na trefle. (Bezpośrednie 4♣ to Gerber.)', true)];
    case '2NT-4D': return [B(5, 'D', 5, '2NT-transfer-diamonds', '5♦ — acceptance of the diamond transfer.', '5♦ — przyjęcie teksasa na kara.', true)];
    case '2NT-3NT': return [passSuggestion(5)];
    case '2NT-4C': return [passSuggestion(5)];
    case '3NT-4C':
      if (analysis.features.shape.D >= 3) return [B(4, 'D', 5, '3NT-4C-4D', '4♦ — partner asked for correction; you have diamonds.', '4♦ — partner prosił o korektę; masz kara.', true)];
      return [passSuggestion(5)];
    case '3NT-4D': return [passSuggestion(5)];
    case '3NT-4H': return [passSuggestion(5)];
    case '3NT-4S': return [passSuggestion(5)];
    case '3NT-5C':
      if (analysis.features.shape.D >= 3) return [B(5, 'D', 5, '3NT-5C-5D', '5♦ — correction to diamonds.', '5♦ — korekta na kara.', true)];
      return [passSuggestion(5)];
    case '3C-3NT':
    case '3D-3NT':
    case '3H-3NT':
    case '3S-3NT':
      return [passSuggestion(5)];
    case '3H-4H':
    case '3S-4S':
    case '3C-4C':
    case '3D-4D':
      return [passSuggestion(5)];
    default:
      break;
  }
  return naturalOpenerRebid(ctx, analysis);
}

function naturalOpenerRebid(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const H = h(analysis);
  const s = analysis.features.shape;
  const last = analysis.ourBids[analysis.ourBids.length - 1];
  const thirdTurn = analysis.ourBids.length >= 4;
  if (last && last.seat === analysis.partner && last.call.strain !== 'NT') {
    const suit = last.call.strain;
    if (suitFit(analysis.hand, suit, 3)) {
      if (!thirdTurn) {
        return [B(4, suit, 20, 'natural-fit', `4${suit} — support for partner’s suit, to play.`, `4${suit} — fit w kolorze partnera, kontrakt.`)];
      }
      if (last.call.level >= 4) return [passSuggestion(20)];
      if (last.call.level >= 3) {
        return H >= 14
          ? [B(4, suit, 20, 'natural-fit-accept', `4${suit} — accept partner’s game try, to play.`, `4${suit} — przyjęcie próby końcówki partnera, kontrakt.`)]
          : [passSuggestion(20)];
      }
      if (H >= 18) {
        return [B(4, suit, 20, 'natural-fit-game', `4${suit} — 18+ HCP with a fit, to play.`, `4${suit} — od 18 PC z fitem, kontrakt.`)];
      }
      if (H >= 15) {
        return [B(3, suit, 20, 'natural-fit-invite', `3${suit} — 15–17 HCP with a fit, invitational.`, `3${suit} — 15–17 PC z fitem, inwit.`)];
      }
      return [passSuggestion(20)];
    }
  }
  if (last && last.seat === analysis.partner && last.call.strain === 'NT') {
    if (last.call.level >= 3) return [passSuggestion(20)];
    return H >= 14
      ? [B(3, 'NT', 20, 'natural-3NT-accept', '3NT — accept partner’s 2NT invitation.', '3BA — przyjęcie inwitu 2BA partnera.')]
      : [passSuggestion(20)];
  }
  if (analysis.features.balanced) {
    if (!thirdTurn) return [B(3, 'NT', 20, 'natural-3NT', '3NT — balanced, to play.', '3BA — zrównoważony, kontrakt.')];
    return H >= 15
      ? [B(3, 'NT', 20, 'natural-3NT', '3NT — balanced, to play.', '3BA — zrównoważony, kontrakt.')]
      : [passSuggestion(20)];
  }
  return [passSuggestion(50)];
}
