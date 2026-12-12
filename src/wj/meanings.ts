import type { Analysis } from './core';
import { callKey } from '../engine/auction';
import type { Call } from '../engine/types';

export interface CallMeaning {
  en: string;
  pl: string;
  alert?: boolean;
}

/**
 * The Polish 1♣ is deliberately ambiguous. Every explanation of the opening
 * must disclose all three hand types, not only the one that matched the
 * current hand.
 */
export const ONE_CLUB_MEANING: CallMeaning = {
  en: '1♣ — Polish club: 12–17 HCP with 5+ clubs; or 12–17 HCP without a five-card suit (balanced or 4-4-4-1); or 18–22 HCP any shape.',
  pl: '1♣ — polski trefl: 12–17 PC z co najmniej pięcioma treflami; albo 12–17 PC bez pięciokartu (zrównoważony lub 4-4-4-1); albo 18–22 PC o dowolnym składzie.',
  alert: true
};

const ONE_CLUB_WITH_FIVE_CLUBS: CallMeaning = {
  en: '2♣ — at least five clubs; 18–22 or 12–17 HCP.',
  pl: '2♣ — co najmniej pięć trefli; 18–22 lub 12–17 PC.'
};

const FIVE_TWO_FOUR_HEARTS: CallMeaning = {
  en: '2♥ — 18–22 HCP with five hearts; or 12–17 HCP with four hearts.',
  pl: '2♥ — 18–22 PC z pięcioma kierami; albo 12–17 PC z czterema kierami.'
};

const FIVE_TWO_FOUR_SPADES: CallMeaning = {
  en: '2♠ — 18–22 HCP with five spades; or 12–17 HCP with four spades.',
  pl: '2♠ — 18–22 PC z pięcioma pikami; albo 12–17 PC z czterema pikami.'
};

const BALANCED_TWO_NT_FORCING_OR_WEAK: CallMeaning = {
  en: '2NT — balanced: 18–20 HCP, forcing; or 12–14 HCP with five hearts, not forcing.',
  pl: '2BA — zrównoważony: 18–20 PC, forsuje; albo 12–14 PC z pięcioma kierami, nieforsująca.'
};

const BALANCED_TWO_NT_FORCING_OR_WEAK_SPADES: CallMeaning = {
  en: '2NT — balanced: 18–20 HCP, forcing; or 12–14 HCP with five spades, not forcing.',
  pl: '2BA — zrównoważony: 18–20 PC, forsuje; albo 12–14 PC z pięcioma pikami, nieforsująca.'
};

const THREE_NT_NO_BETTER_CALL: CallMeaning = {
  en: '3NT — 18–22 balanced, to play; or 12–17 with no better descriptive call.',
  pl: '3BA — 18–22 PC w składzie zrównoważonym, kontrakt; albo 12–17 PC bez lepszej odzywki opisowej.'
};

const THREE_NT_BALANCED_18_22: CallMeaning = {
  en: '3NT — 18–22 balanced, to play.',
  pl: '3BA — 18–22 PC w składzie zrównoważonym, kontrakt.'
};

const FIVE_FIVE_HEARTS_CLUBS: CallMeaning = {
  en: '3♣ — 5–5 in hearts and clubs, forcing; 15–22 HCP.',
  pl: '3♣ — 5–5 kiery i trefle, forsuje; 15–22 PC.'
};

const FIVE_FIVE_HEARTS_DIAMONDS: CallMeaning = {
  en: '3♦ — 5–5 in hearts and diamonds, forcing; 15–22 HCP.',
  pl: '3♦ — 5–5 kiery i kara, forsuje; 15–22 PC.'
};

/**
 * Canonical explanations for calls that can be produced by more than one
 * strength/shape branch in the same auction sequence. Keys are
 * `<our-bids-so-far>|<call>`; the opening has the context `opening`.
 */
export const CALL_MEANINGS: Record<string, CallMeaning> = {
  'opening|1C': ONE_CLUB_MEANING,
  'opening|1NT': {
    en: '1NT — 15–17 balanced, no five-card major and no singleton; may contain a five-card minor.',
    pl: '1BA — 15–17 PC, skład zrównoważony, bez starszej piątki i bez krótkości; może zawierać piątkę młodszą.'
  },

  '1C-1D|1H': {
    en: '1♥ — 12–17 HCP with four (or three) hearts, not forcing; or 18–22 HCP with four hearts.',
    pl: '1♥ — 12–17 PC z czterema (lub trzema) kierami, nieforsująca; albo 18–22 PC z czterema kierami.'
  },
  '1C-1D|1S': {
    en: '1♠ — 12–17 HCP with four (or three) spades, not forcing; or 18–22 HCP with four spades.',
    pl: '1♠ — 12–17 PC z czterema (lub trzema) pikami, nieforsująca; albo 18–22 PC z czterema pikami.'
  },
  '1C-1D|2C': ONE_CLUB_WITH_FIVE_CLUBS,
  '1C-1D|1NT': {
    en: '1NT — 18–20 balanced, to play opposite the negative 1♦.',
    pl: '1BA — 18–20 PC, skład zrównoważony, kontrakt po negacie 1♦.'
  },

  '1C-1H|1S': {
    en: '1♠ — four spades and fewer than four hearts, forcing one round; 12–22 HCP.',
    pl: '1♠ — cztery piki i mniej niż cztery kiery, forsuje na jedno okrążenie; 12–22 PC.'
  },
  '1C-1H|2C': ONE_CLUB_WITH_FIVE_CLUBS,
  '1C-1S|2C': ONE_CLUB_WITH_FIVE_CLUBS,

  '1C-1NT|3NT': {
    en: '3NT — 21–22 balanced, or 18–22 with no five-card suit; to play.',
    pl: '3BA — 21–22 PC w składzie zrównoważonym albo 18–22 PC bez pięciokartu; kontrakt.'
  },

  '1C-2C|3NT': {
    en: '3NT — 18–22 HCP, balanced with club support or unbalanced with no five-card suit; to play.',
    pl: '3BA — 18–22 PC, zrównoważony z fitem treflowym albo niezrównoważony bez pięciokartu; kontrakt.'
  },
  '1C-2C|2D': {
    en: '2♦ — five diamonds; 18–22 or 12–17 HCP.',
    pl: '2♦ — pięć kar; 18–22 lub 12–17 PC.'
  },
  '1C-2C|2H': FIVE_TWO_FOUR_HEARTS,
  '1C-2C|2S': FIVE_TWO_FOUR_SPADES,

  '1C-2D|3D': {
    en: '3♦ — diamond fit: 18–22 HCP, forcing; or 12–17 HCP, not forcing.',
    pl: '3♦ — fit karowy: 18–22 PC, forsuje; albo 12–17 PC, nieforsująca.'
  },
  '1C-2D|2H': FIVE_TWO_FOUR_HEARTS,
  '1C-2D|2S': FIVE_TWO_FOUR_SPADES,

  '1D|P': {
    en: 'Pass — fewer than 7 HCP, or no descriptive response; partner has 12–17 HCP with at least five diamonds.',
    pl: 'Pas — mniej niż 7 PC albo brak opisowej odpowiedzi; partner ma 12–17 PC z co najmniej pięcioma karami.'
  },

  '1D-1H|3H': {
    en: '3♥ — four hearts, forcing; 15–22 HCP.',
    pl: '3♥ — cztery kiery, forsuje; 15–22 PC.'
  },
  '1D-1H|3C': {
    en: '3♣ — forcing; 18–22 HCP with five clubs, or 15–17 HCP with 5–5 in the minors.',
    pl: '3♣ — forsuje; 18–22 PC z pięcioma treflami albo 15–17 PC z układem 5–5 w młodszych.'
  },
  '1D-1H|3D': {
    en: '3♦ — forcing; 18–22 HCP with six diamonds, or 15–17 HCP with six diamonds and two top honours.',
    pl: '3♦ — forsuje; 18–22 PC z sześcioma karami albo 15–17 PC z sześcioma karami i dwiema starszymi figurami.'
  },
  '1D-1H|2NT': {
    en: '2NT — forcing; 18–20 balanced, or 15–17 with no four-card spade and not suitable for 1NT.',
    pl: '2BA — forsuje; 18–20 PC w składzie zrównoważonym albo 15–17 PC bez czwórki pików, nieodpowiednie na 1BA.'
  },

  '1D-1S|3S': {
    en: '3♠ — four spades, forcing; 15–22 HCP.',
    pl: '3♠ — cztery piki, forsuje; 15–22 PC.'
  },
  '1D-1S|3C': {
    en: '3♣ — 5–5 in the minors, forcing; 15–22 HCP.',
    pl: '3♣ — 5–5 w młodszych, forsuje; 15–22 PC.'
  },
  '1D-1S|3D': {
    en: '3♦ — forcing; 18–22 HCP with six diamonds, or 15–17 HCP with six diamonds and two top honours.',
    pl: '3♦ — forsuje; 18–22 PC z sześcioma karami albo 15–17 PC z sześcioma karami i dwiema starszymi figurami.'
  },
  '1D-1S|2NT': {
    en: '2NT — forcing; 18–20 balanced, or 15–17 with no spade fit and not suitable for 1NT.',
    pl: '2BA — forsuje; 18–20 PC w składzie zrównoważonym albo 15–17 PC bez fitu pikowego, nieodpowiednie na 1BA.'
  },
  '1D-1S|1NT': {
    en: '1NT — 12–14 balanced, no four-card spade; may have four hearts.',
    pl: '1BA — 12–14 PC, zrównoważony, bez czwórki pików; może mieć cztery kiery.'
  },

  '1D-1NT|2NT': {
    en: '2NT — invitational to 3NT; 15–17 HCP, or 18–20 balanced.',
    pl: '2BA — inwit do 3BA; 15–17 PC albo 18–20 PC w składzie zrównoważonym.'
  },
  '1D-1NT|3NT': {
    en: '3NT — 21–22 balanced, or 18–22 with fewer than six diamonds; to play.',
    pl: '3BA — 21–22 PC w składzie zrównoważonym albo 18–22 PC z mniej niż sześcioma karami; kontrakt.'
  },
  '1D-1NT|3D': {
    en: '3♦ — six diamonds; 18–22 HCP, or 15–17 with two top honours.',
    pl: '3♦ — sześć kar; 18–22 PC albo 15–17 PC z dwiema starszymi figurami.'
  },

  '1D-2C|3C': {
    en: '3♣ — club fit: 18–22 HCP, forcing; or 12–17 HCP, not forcing.',
    pl: '3♣ — fit treflowy: 18–22 PC, forsuje; albo 12–17 PC, nieforsująca.'
  },
  '1D-2C|2H': {
    en: '2♥ — 18–22 HCP with five hearts, forcing; or 12–17 HCP with four hearts.',
    pl: '2♥ — 18–22 PC z pięcioma kierami, forsuje; albo 12–17 PC z czterema kierami.'
  },
  '1D-2C|2S': {
    en: '2♠ — 18–22 HCP with five spades, forcing; or 12–17 HCP with four spades.',
    pl: '2♠ — 18–22 PC z pięcioma pikami, forsuje; albo 12–17 PC z czterema pikami.'
  },

  '1H-1S|2S': {
    en: '2♠ — four spades, not forcing; 12–17 HCP.',
    pl: '2♠ — cztery piki, nieforsująca; 12–17 PC.'
  },
  '1H-1S|3C': FIVE_FIVE_HEARTS_CLUBS,
  '1H-1S|3D': FIVE_FIVE_HEARTS_DIAMONDS,
  '1H-1S|3H': {
    en: '3♥ — six hearts, forcing; 15–22 HCP.',
    pl: '3♥ — sześć kierów, forsuje; 15–22 PC.'
  },
  '1H-1S|2NT': {
    en: '2NT — forcing; 18–22 balanced, or 15–17 with no four-card spade.',
    pl: '2BA — forsuje; 18–22 PC w składzie zrównoważonym albo 15–17 PC bez czwórki pików.'
  },

  '1H-2C|3NT': THREE_NT_NO_BETTER_CALL,
  '1H-2C|2NT': BALANCED_TWO_NT_FORCING_OR_WEAK,

  '1H-2D|3C': FIVE_FIVE_HEARTS_CLUBS,
  '1H-2D|2NT': BALANCED_TWO_NT_FORCING_OR_WEAK,

  '1S-2C|3NT': THREE_NT_BALANCED_18_22,
  '1S-2C|2NT': BALANCED_TWO_NT_FORCING_OR_WEAK_SPADES,

  '1S-2D|3C': {
    en: '3♣ — 5–5 in spades and clubs, forcing; 15–22 HCP.',
    pl: '3♣ — 5–5 piki i trefle, forsuje; 15–22 PC.'
  },
  '1S-2D|2NT': BALANCED_TWO_NT_FORCING_OR_WEAK_SPADES,

  '1S-2H|3H': {
    en: '3♥ — 18–22 HCP with a heart fit, forcing; or 12–14 HCP with at least five spades and four hearts.',
    pl: '3♥ — 18–22 PC z fitem kierowym, forsuje; albo 12–14 PC z co najmniej pięcioma pikami i czterema kierami.'
  },
  '1S-2H|3C': {
    en: '3♣ — 15–22 HCP with at least five spades and four or five clubs; 18–22 is 5–5 and forcing.',
    pl: '3♣ — 15–22 PC z co najmniej pięcioma pikami i czterema lub pięcioma treflami; 18–22 to 5–5 i forsuje.'
  },
  '1S-2H|3D': {
    en: '3♦ — 15–22 HCP with at least five spades and four or five diamonds; 18–22 is 5–5 and forcing.',
    pl: '3♦ — 15–22 PC z co najmniej pięcioma pikami i czterema lub pięcioma karami; 18–22 to 5–5 i forsuje.'
  },
  '1S-2H|3NT': THREE_NT_BALANCED_18_22,
  '1S-2H|2NT': BALANCED_TWO_NT_FORCING_OR_WEAK_SPADES,

  '2S|2NT': {
    en: '2NT — asking for shortness with 12+ HCP and spade support; or an invitational enquiry with 10–11 HCP and no fit. (Alert)',
    pl: '2BA — pytanie o krótkość z 12+ PC i fitem pikowym; albo inwit bez fitu z 10–11 PC. (Alert)',
    alert: true
  },

  '1H-2C-2H|P': {
    en: 'Pass — to play; partner has rebid a minimum six-card heart suit.',
    pl: 'Pas — kontrakt; partner powtórzył sześć kierów z minimum.'
  },

  '1NT-2C|2H': {
    en: '2♥ — four hearts; may also hold four spades.',
    pl: '2♥ — cztery kiery; może też mieć cztery piki.'
  },
  '2NT-3C|3H': {
    en: '3♥ — four hearts; may also hold four spades.',
    pl: '3♥ — cztery kiery; może też mieć cztery piki.'
  },
  '2C-2D|2H': {
    en: '2♥ — four hearts; may also hold four spades.',
    pl: '2♥ — cztery kiery; może też mieć cztery piki.'
  },
  '2C-2D|2S': {
    en: '2♠ — four spades, denies four hearts.',
    pl: '2♠ — cztery piki, wyklucza cztery kiery.'
  }
};

/** The auction context used by the canonical-meaning table. */
export function meaningContext(analysis: Analysis): string | null {
  // Competitive auctions need their own context key because the opponents'
  // calls change what a bid means. The table currently covers uncontested
  // WJ sequences only.
  if (!analysis.noInterference) return null;
  if (analysis.ourBids.length === 0) return 'opening';
  return analysis.ourBids.map((entry) => callKey(entry.call)).join('-');
}

export function systemicMeaning(analysis: Analysis, call: Call): CallMeaning | null {
  const context = meaningContext(analysis);
  if (!context) return null;
  return CALL_MEANINGS[`${context}|${callKey(call)}`] ?? null;
}
