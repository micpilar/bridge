import type { Card, PlayState, Seat, Suit } from '../engine/types';
import { RANK_NAMES, SUIT_SYMBOLS } from '../engine/types';
import { partnerOf, sideOf } from '../engine/cards';
import { cardsPlayed, legalCards, trumpSuit } from '../engine/play';
import { cardBeats, currentWinner, isBoss, rankLegalCards } from './play';

export interface CardHint {
  card: Card;
  priority: number;
  explanation: string;
  explanationPl: string;
  rule: string;
  confidence: number;
}

function cardName(card: Card): string {
  return `${RANK_NAMES[card.rank]}${SUIT_SYMBOLS[card.suit]}`;
}

function winnerOfTrick(state: PlayState): Seat | null {
  return currentWinner(state)?.seat ?? null;
}

function trickCards(state: PlayState): Card[] {
  return state.currentTrick.map((entry) => entry.card);
}

function describeLead(state: PlayState, seat: Seat, card: Card): { text: string; pl: string; rule: string } {
  const trump = trumpSuit(state.contract);
  const seen = cardsPlayed(state);
  const hand = state.hands[seat];
  const boss = isBoss(card, seen, hand, trump);
  if (boss) {
    return trump
      ? {
          text: `Cash ${cardName(card)} — it is the top remaining card in the suit.`,
          pl: `Zagraj ${cardName(card)} — to najwyższa pozostała karta w kolorze.`,
          rule: 'lead-cash-winner'
        }
      : {
          text: `Cash ${cardName(card)} — it is a sure winner.`,
          pl: `Zagraj ${cardName(card)} — to pewny lew.`,
          rule: 'lead-cash-winner'
        };
  }
  if (card.rank >= 10) {
    return {
      text: `Lead ${cardName(card)} to establish tricks in the suit.`,
      pl: `Zagraj ${cardName(card)}, aby wyrobić lewy w tym kolorze.`,
      rule: 'lead-establish'
    };
  }
  return {
    text: `Lead a low ${SUIT_SYMBOLS[card.suit]} towards length and strength.`,
    pl: `Zagraj nisko w ${SUIT_SYMBOLS[card.suit]} w stronę długości i siły.`,
    rule: 'lead-low'
  };
}

function describeFollow(state: PlayState, seat: Seat, card: Card): { text: string; pl: string; rule: string } {
  const trump = trumpSuit(state.contract);
  const seen = cardsPlayed(state);
  const hand = state.hands[seat];
  const winner = winnerOfTrick(state);
  const partner = partnerOf(seat);
  const boss = isBoss(card, seen, hand, trump);
  if (winner === partner) {
    return {
      text: `Partner is winning; play ${cardName(card)} to keep the trick safe.`,
      pl: `Partner bierze lewę; zagraj ${cardName(card)}, aby jej nie zepsuć.`,
      rule: 'follow-partner'
    };
  }
  if (boss && winner !== seat) {
    return {
      text: `Win with ${cardName(card)} — it is the highest remaining card.`,
      pl: `Weź lewę ${cardName(card)} — to najwyższa pozostała karta.`,
      rule: 'follow-win-boss'
    };
  }
  const led = state.currentTrick[0]?.card.suit;
  if (led && card.suit === led) {
    return {
      text: `Follow with ${cardName(card)} to keep your high cards for later.`,
      pl: `Dołóż ${cardName(card)}, zachowując wysokie karty na później.`,
      rule: 'follow-low'
    };
  }
  if (trump && card.suit === trump) {
    const current = currentWinner(state);
    if (current && cardBeats(state, card, current.card)) {
      return {
        text: `Ruff with ${cardName(card)} to take the trick.`,
        pl: `Przebij ${cardName(card)}, aby wziąć lewę.`,
        rule: 'follow-ruff'
      };
    }
    return {
      text: `Ruff with ${cardName(card)} would not beat the current winner; keep the trump for later.`,
      pl: `Przebicie ${cardName(card)} nie bije aktualnie wygrywającej karty; zachowaj atut na później.`,
      rule: 'follow-ruff-losing'
    };
  }
  return {
    text: `Discard ${cardName(card)} — it is your least useful card.`,
    pl: `Zrzuć ${cardName(card)} — to twoja najmniej przydatna karta.`,
    rule: 'follow-discard'
  };
}

/**
 * The coach's shortlist of cards for the seat on turn. It ranks every legal
 * card with the deterministic bot heuristic and adds a plain-language reason
 * for each of the top three. Friendly hints use the club ranking so the
 * shortlist does not reshuffle on every request.
 */
export function hintCards(state: PlayState, seat: Seat, level: 'friendly' | 'club' | 'expert' = 'expert'): CardHint[] {
  if (state.status !== 'playing') return [];
  if (state.currentPlayer !== seat) return [];
  const legal = legalCards(state, seat);
  if (legal.length === 0) return [];
  const ranked = rankLegalCards(state, seat, level === 'friendly' ? 'club' : level).slice(0, 3);
  return ranked.map(({ card }, index) => {
    const info = state.currentTrick.length === 0 ? describeLead(state, seat, card) : describeFollow(state, seat, card);
    return {
      card,
      priority: 100 - index * 20,
      explanation: info.text,
      explanationPl: info.pl,
      rule: info.rule,
      confidence: index === 0 ? 0.9 : index === 1 ? 0.7 : 0.5
    };
  });
}

export function trickSummary(state: PlayState): string {
  const winner = winnerOfTrick(state);
  if (!winner) return '';
  return `${winner} wins the trick`;
}
