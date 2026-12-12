import type { BidSuggestion, BidContext, Analysis } from './core';
import {
  bid,
  hasTwoTopHonors,
  longestMajor,
  make,
  pass,
  quickTrickEstimate
} from './core';
import { suitLength } from '../engine/cards';
import type { Suit } from '../engine/types';
import { ONE_CLUB_MEANING } from './meanings';

export function openingSuggestions(ctx: BidContext, analysis: Analysis): BidSuggestion[] {
  const hand = ctx.hand;
  const hcp = analysis.features.hcp;
  const shape = analysis.features.shape;
  const maxLength = Math.max(shape.S, shape.H, shape.D, shape.C);
  const suggestions: BidSuggestion[] = [];

  // Strong hands: 23+ HCP, or a hand with great playing strength.
  if (hcp >= 23 || quickTrickEstimate(hand) >= 8.5) {
    if (hcp >= 23 && hcp <= 24 && analysis.features.balanced && maxLength <= 4) {
      suggestions.push(
        make(bid(2, 'NT'), 5, '2NT-23-24', '2NT — 23–24 balanced, no five-card suit and no singleton.', '2BA — 23–24 PC, skład zrównoważony, bez pięciokartu i krótkości.', false, 0.95)
      );
    }
    suggestions.push(
      make(bid(2, 'C'), 10, '2C-acol', '2♣ — Acol: 23+ HCP, any shape, forcing to game. Partner’s 2♦ is a negative (fewer than three controls).', '2♣ — Acol: od 23 PC, dowolny skład, forsuje do końcówki. 2♦ partnera to negat (mniej niż trzy kontrole).', true, 0.95)
    );
    return suggestions;
  }

  // 18–22 HCP is the strong 1♣ (the Polish club). The opening is ambiguous,
  // so every branch uses the same full-system explanation.
  if (hcp >= 18) {
    return [
      make(bid(1, 'C'), 10, '1C-18-22', ONE_CLUB_MEANING.en, ONE_CLUB_MEANING.pl, true, 0.95)
    ];
  }

  // Pre-empts with 6–11 HCP, plus four-level openings, whose chart rule is
  // shape and top honours rather than an HCP range.
  if (hcp >= 6) {
    const major = longestMajor(hand);
    const minor: { suit: Suit; length: number } = shape.D >= shape.C ? { suit: 'D', length: shape.D } : { suit: 'C', length: shape.C };
    const sixCard = major && major.length === 6 ? major : minor.length === 6 ? minor : null;
    const sevenCard = maxLength >= 7 ? (major && major.length >= 7 ? major : minor.length >= 7 ? minor : null) : null;

    if (sevenCard && hasTwoTopHonors(hand, sevenCard.suit)) {
      // A solid minor at 6–11 is still Gambling 3NT rather than a four-level
      // pre-empt.
      if (hcp <= 11 && analysis.features.solidMinor) {
        return [
          make(bid(3, 'NT'), 5, '3NT-gambling', `3NT — Gambling: a solid seven-card ${analysis.features.solidMinor === 'C' ? 'club' : 'diamond'} suit with no side ace or king.`, `3BA — Gambling: solidny siedmiokartowy kolor ${analysis.features.solidMinor === 'C' ? 'treflowy' : 'karowy'} bez bocznego asa lub króla.`, false, 0.95)
        ];
      }
      const suit = sevenCard.suit;
      suggestions.push(
        make(bid(4, suit), 5, '4M-4m-preempt', `4${suit} — pre-empt: at least seven ${suit === 'S' ? 'spades' : suit === 'H' ? 'hearts' : suit === 'D' ? 'diamonds' : 'clubs'} with two top honours, about eight tricks.`, `4${suit} — blok: co najmniej siedem kart w kolorze, dwie starsze figury, około ośmiu lew.`, false, 0.9)
      );
      if (hcp <= 11) {
        suggestions.push(
          make(bid(3, suit), 10, '3-level-preempt', `3${suit} — pre-empt: 6–10 HCP and a seven-card suit.`, `3${suit} — blok: 6–10 PC i siedmiokartowy kolor.`, false, 0.9)
        );
      }
      return suggestions;
    }

    if (hcp <= 11) {
      // Gambling 3NT: a solid seven-card minor with no side ace or king.
      if (analysis.features.solidMinor) {
        return [
          make(bid(3, 'NT'), 5, '3NT-gambling', `3NT — Gambling: a solid seven-card ${analysis.features.solidMinor === 'C' ? 'club' : 'diamond'} suit with no side ace or king.`, `3BA — Gambling: solidny siedmiokartowy kolor ${analysis.features.solidMinor === 'C' ? 'treflowy' : 'karowy'} bez bocznego asa lub króla.`, false, 0.95)
        ];
      }

      if (sevenCard) {
        const suit = sevenCard.suit;
        suggestions.push(
          make(bid(3, suit), 10, '3-level-preempt', `3${suit} — pre-empt: 6–10 HCP and a seven-card suit.`, `3${suit} — blok: 6–10 PC i siedmiokartowy kolor.`, false, 0.9)
        );
        return suggestions;
      }

      if (sixCard && sixCard.suit !== 'C') {
        const suit = sixCard.suit;
        // WJ Mini has weak twos only in diamonds, hearts and spades. 2♣ is
        // reserved for the strong Acol opening, so a six-card club suit passes.
        const deniedMajor: Suit | null = suit === 'D' ? null : suit === 'H' ? 'S' : 'H';
        const hasFourInDenied = deniedMajor ? suitLength(hand, deniedMajor) >= 4 : shape.S >= 4 || shape.H >= 4;
        if (hcp >= 7 && !hasFourInDenied) {
          suggestions.push(
            make(bid(2, suit), 5, `2${suit}-weak`, `2${suit} — weak two: 7–10(11) HCP and a six-card suit${suit === 'D' ? ', denying a four-card major' : suit === 'H' ? ', denying four spades' : ', denying four hearts'}.`, `2${suit} — słabe dwa: 7–10(11) PC i sześciokartowy kolor${suit === 'D' ? ', bez czwórki starszej' : suit === 'H' ? ', bez czterech pików' : ', bez czterech kierów'}.`, false, 0.85)
          );
        }
      }
    }
  }

  // 15–17 balanced with no five-card major is 1NT.
  if (hcp >= 15 && hcp <= 17 && analysis.features.balanced && maxLength <= 5 && !longestMajor(hand)) {
    return [
      make(bid(1, 'NT'), 5, '1NT-15-17', `1NT — 15–17 balanced, no five-card major and no singleton; may contain a five-card minor. (${shape.S}-${shape.H}-${shape.D}-${shape.C})`, `1BA — 15–17 PC, skład zrównoważony, bez starszej piątki i bez krótkości; może zawierać piątkę młodszą. (${shape.S}-${shape.H}-${shape.D}-${shape.C})`, false, 0.95)
    ];
  }

  // 12–17: open the longest suit, with the five-card major first.
  if (hcp >= 12) {
    const major = longestMajor(hand);
    if (major) {
      return [
        make(bid(1, major.suit), 5, '1M-opening', `1${major.suit} — 12–17 HCP with at least five ${major.suit === 'S' ? 'spades' : 'hearts'}.`, `1${major.suit} — 12–17 PC, co najmniej pięć ${major.suit === 'S' ? 'pików' : 'kierów'}.`, false, 0.95)
      ];
    }
    if (shape.D >= 5 || shape.C >= 5) {
      if (shape.D >= shape.C) {
        return [
          make(bid(1, 'D'), 5, '1D-opening', `1♦ — 12–17 HCP with at least five diamonds.`, `1♦ — 12–17 PC, co najmniej pięć kar.`, false, 0.95)
        ];
      }
      return [
        make(bid(1, 'C'), 5, '1C-5clubs', ONE_CLUB_MEANING.en, ONE_CLUB_MEANING.pl, true, 0.95)
      ];
    }
    return [
      make(bid(1, 'C'), 5, '1C-weak', ONE_CLUB_MEANING.en, ONE_CLUB_MEANING.pl, true, 0.95)
    ];
  }

  // With a shapely but weak hand (e.g. 6–11 with no legal pre-empt) pass.
  suggestions.push(
    make(pass(), 90, 'pass-opening', 'Pass — this hand does not fit a WJ Mini opening.', 'Pas — ta ręka nie pasuje do otwarcia w WJ Mini.', false, 0.6)
  );
  return suggestions;
}
