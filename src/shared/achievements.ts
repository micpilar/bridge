import type { Achievement } from './protocol';

export const ACHIEVEMENTS: Achievement[] = [
  {
    code: 'first_game',
    name: 'First Deal',
    namePl: 'Pierwsze rozdanie',
    description: 'Complete your first match.',
    descriptionPl: 'Ukończ swój pierwszy mecz.'
  },
  {
    code: 'first_win',
    name: 'First Victory',
    namePl: 'Pierwsze zwycięstwo',
    description: 'Win your first match.',
    descriptionPl: 'Wygraj swój pierwszy mecz.'
  },
  {
    code: 'rated_game',
    name: 'Ranked Player',
    namePl: 'Gracz rankingowy',
    description: 'Finish a rated match with four signed-in players.',
    descriptionPl: 'Ukończ mecz rankingowy z czterema zalogowanymi graczami.'
  },
  {
    code: 'slam',
    name: 'Slam Dunk',
    namePl: 'Szlemik',
    description: 'Bid and make a small or grand slam.',
    descriptionPl: 'Zalicytuj i wygraj szlemika lub szlema.'
  },
  {
    code: 'doubled_game',
    name: 'Doubled Down',
    namePl: 'Z kontrą',
    description: 'Make a doubled or redoubled contract.',
    descriptionPl: 'Wygraj kontrakt z kontrą lub rekontrą.'
  },
  {
    code: 'shutout',
    name: 'Clean Sheet',
    namePl: 'Czyste konto',
    description: 'Win a match while conceding no points.',
    descriptionPl: 'Wygraj mecz, nie oddając żadnych punktów.'
  },
  {
    code: 'social',
    name: 'Good Company',
    namePl: 'Dobre towarzystwo',
    description: 'Add your first friend.',
    descriptionPl: 'Dodaj pierwszego znajomego.'
  },
  {
    code: 'regular',
    name: 'Regular',
    namePl: 'Bywalec',
    description: 'Play 10 matches.',
    descriptionPl: 'Rozegraj 10 meczów.'
  }
];
