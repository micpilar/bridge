import type { Achievement } from './protocol';
import type { MatchState, Side } from '../engine/types';
import { sideOf } from '../engine/cards';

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
    code: 'regular',
    name: 'Regular',
    namePl: 'Bywalec',
    description: 'Finish 10 rated matches.',
    descriptionPl: 'Ukończ 10 meczów rankingowych.'
  }
];

/**
 * Achievement codes earned by one side in a finished match. Rating-specific
 * achievements (`rated_game`, `regular`) are added by the server because they
 * depend on the player's profile and the four-human gate.
 */
export function achievementCodesForMatch(match: MatchState, side: Side): string[] {
  const codes: string[] = [];
  for (const board of match.boards) {
    const result = board.result;
    const contract = result?.contract;
    if (!result || !contract) continue;
    if (result.made && sideOf(contract.declarer) === side) {
      if (contract.level >= 6) codes.push('slam');
      if (contract.doubled > 0) codes.push('doubled_game');
    }
  }
  if (match.winner === side && match.mode !== 'single') {
    const other: Side = side === 'NS' ? 'EW' : 'NS';
    let conceded = false;
    let scoredBoards = 0;
    for (const board of match.boards) {
      const result = board.result;
      const contract = result?.contract;
      if (!result || !contract) continue;
      scoredBoards += 1;
      const declarer = sideOf(contract.declarer);
      // `score` is the declarer's signed duplicate result. The opponents'
      // positive result is therefore the negation when we declared.
      const opponentGain = declarer === other ? result.score : -result.score;
      if (opponentGain > 0) conceded = true;
    }
    if (scoredBoards > 0 && !conceded) codes.push('shutout');
  }
  return codes;
}
