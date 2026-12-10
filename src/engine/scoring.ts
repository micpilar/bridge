import type { Contract, ScoreLine, Side, Vulnerability } from './types';
import { isVulnerable, sideOf } from './cards';

export interface DealScore {
  contract: Contract | null;
  tricksTaken: number;
  made: boolean;
  declarerScore: number;
  scoringSide: Side;
  contractPoints: number;
  overtricks: number;
  gameBonus: number;
  partscoreBonus: number;
  slamBonus: number;
  insultBonus: number;
  penalty: number;
  lines: ScoreLine[];
}

export interface RubberScoreState {
  legs: Record<Side, number>;
  games: Record<Side, number>;
  totals: Record<Side, number>;
  gameCompleted: Side | null;
  rubberComplete: boolean;
  winner: Side | null;
}

export interface ChicagoScoreState {
  legs: Record<Side, number>;
  games: Record<Side, number>;
  totals: Record<Side, number>;
  gameCompleted: Side | null;
  finalDealGain: Record<Side, number>;
}

export function baseTrickPoints(contract: Contract): number {
  const multiplier = contract.doubled === 2 ? 4 : contract.doubled === 1 ? 2 : 1;
  if (contract.strain === 'NT') {
    return (40 + (contract.level - 1) * 30) * multiplier;
  }
  const perTrick = contract.strain === 'C' || contract.strain === 'D' ? 20 : 30;
  return perTrick * contract.level * multiplier;
}

export function contractTrickValue(contract: Contract): number {
  if (contract.strain === 'NT') return 30;
  return contract.strain === 'C' || contract.strain === 'D' ? 20 : 30;
}

export function overTrickPoints(contract: Contract, overtricks: number, vulnerable: boolean): number {
  if (overtricks <= 0) return 0;
  if (contract.doubled === 2) return overtricks * (vulnerable ? 400 : 200);
  if (contract.doubled === 1) return overtricks * (vulnerable ? 200 : 100);
  return overtricks * contractTrickValue(contract);
}

export function slamBonus(level: number, vulnerable: boolean): number {
  if (level === 6) return vulnerable ? 750 : 500;
  if (level === 7) return vulnerable ? 1500 : 1000;
  return 0;
}

export function insultBonus(doubled: 0 | 1 | 2): number {
  if (doubled === 2) return 100;
  if (doubled === 1) return 50;
  return 0;
}

export function undertrickPenalty(contract: Contract, down: number, vulnerable: boolean): number {
  if (down <= 0) return 0;
  const doubled = contract.doubled;
  if (doubled === 0) {
    return down * (vulnerable ? 100 : 50);
  }
  const multiplier = doubled === 2 ? 2 : 1;
  if (vulnerable) {
    return (200 + (down - 1) * 300) * multiplier;
  }
  if (down === 1) return 100 * multiplier;
  if (down === 2) return 300 * multiplier;
  if (down === 3) return 500 * multiplier;
  return (500 + (down - 3) * 300) * multiplier;
}

export function duplicateScore(
  contract: Contract | null,
  tricksTaken: number,
  vulnerability: Vulnerability
): DealScore {
  if (!contract) {
    return {
      contract: null,
      tricksTaken,
      made: false,
      declarerScore: 0,
      scoringSide: 'NS',
      contractPoints: 0,
      overtricks: 0,
      gameBonus: 0,
      partscoreBonus: 0,
      slamBonus: 0,
      insultBonus: 0,
      penalty: 0,
      lines: []
    };
  }
  const declarerSide = sideOf(contract.declarer);
  const vulnerable = isVulnerable(vulnerability, declarerSide);
  const needed = contract.level + 6;
  const made = tricksTaken >= needed;
  const lines: ScoreLine[] = [];
  if (made) {
    const contractPoints = baseTrickPoints(contract);
    const overtricks = tricksTaken - needed;
    const overtrickPoints = overTrickPoints(contract, overtricks, vulnerable);
    const game = contractPoints >= 100;
    const gameBonus = game ? (vulnerable ? 500 : 300) : 0;
    const partscoreBonus = game ? 0 : 50;
    const slam = slamBonus(contract.level, vulnerable);
    const insult = insultBonus(contract.doubled);
    const total = contractPoints + overtrickPoints + gameBonus + partscoreBonus + slam + insult;
    lines.push({ label: 'Contract points', labelPl: 'Punkty za kontrakt', points: contractPoints });
    if (overtricks > 0) {
      lines.push({ label: `Overtricks (${overtricks})`, labelPl: `Nadróbki (${overtricks})`, points: overtrickPoints });
    }
    if (gameBonus > 0) {
      lines.push({ label: 'Game bonus', labelPl: 'Premia za dograną', points: gameBonus });
    }
    if (partscoreBonus > 0) {
      lines.push({ label: 'Partscore bonus', labelPl: 'Premia za częściówkę', points: partscoreBonus });
    }
    if (slam > 0) {
      lines.push({ label: contract.level === 7 ? 'Grand slam' : 'Small slam', labelPl: contract.level === 7 ? 'Szlem wielki' : 'Szlemik', points: slam });
    }
    if (insult > 0) {
      lines.push({ label: 'Doubled bonus', labelPl: 'Premia za kontrę', points: insult });
    }
    return {
      contract,
      tricksTaken,
      made,
      declarerScore: total,
      scoringSide: declarerSide,
      contractPoints,
      overtricks,
      gameBonus,
      partscoreBonus,
      slamBonus: slam,
      insultBonus: insult,
      penalty: 0,
      lines
    };
  }
  const down = needed - tricksTaken;
  const penalty = undertrickPenalty(contract, down, vulnerable);
  lines.push({ label: `Down ${down}`, labelPl: `Bez ${down}`, points: -penalty });
  return {
    contract,
    tricksTaken,
    made: false,
    declarerScore: -penalty,
    scoringSide: declarerSide,
    contractPoints: 0,
    overtricks: 0,
    gameBonus: 0,
    partscoreBonus: 0,
    slamBonus: 0,
    insultBonus: 0,
    penalty,
    lines
  };
}

export function sideDelta(score: DealScore): Record<Side, number> {
  const declarerSide = score.scoringSide;
  const other = declarerSide === 'NS' ? 'EW' : 'NS';
  return {
    [declarerSide]: score.declarerScore,
    [other]: 0
  } as Record<Side, number>;
}

export function rubberApply(
  state: RubberScoreState,
  score: DealScore,
  vulnerability: Vulnerability
): RubberScoreState {
  const legs = { ...state.legs };
  const games = { ...state.games };
  const totals = { ...state.totals };
  if (!score.contract) return { ...state, legs, games, totals, gameCompleted: null, rubberComplete: false, winner: null };

  const side = score.scoringSide;
  const other = side === 'NS' ? 'EW' : 'NS';
  let gameCompleted: Side | null = null;

  if (score.made) {
    legs[side] += score.contractPoints;
    totals[side] += score.contractPoints;
    totals[side] += score.overtricks > 0 ? overTrickPoints(score.contract!, score.overtricks, isVulnerable(vulnerability, side)) : 0;
    totals[side] += score.slamBonus + score.insultBonus;
    if (legs[side] >= 100) {
      gameCompleted = side;
      games[side] += 1;
      const gameBonus = isVulnerable(vulnerability, side) ? 500 : 300;
      totals[side] += gameBonus;
      legs[side] = 0;
      legs[other] = 0;
    }
  } else {
    totals[other] += score.penalty;
  }

  let rubberComplete = false;
  let winner: Side | null = null;
  if (games.NS >= 2 || games.EW >= 2) {
    rubberComplete = true;
    winner = games.NS >= 2 ? 'NS' : 'EW';
    const loserGames = winner === 'NS' ? games.EW : games.NS;
    const rubberBonus = loserGames === 0 ? 700 : 500;
    totals[winner] += rubberBonus;
  }
  return { legs, games, totals, gameCompleted, rubberComplete, winner };
}

export function createRubberScoreState(): RubberScoreState {
  return {
    legs: { NS: 0, EW: 0 },
    games: { NS: 0, EW: 0 },
    totals: { NS: 0, EW: 0 },
    gameCompleted: null,
    rubberComplete: false,
    winner: null
  };
}

export function createChicagoScoreState(): ChicagoScoreState {
  return {
    legs: { NS: 0, EW: 0 },
    games: { NS: 0, EW: 0 },
    totals: { NS: 0, EW: 0 },
    gameCompleted: null,
    finalDealGain: { NS: 0, EW: 0 }
  };
}

export function chicagoApply(
  state: ChicagoScoreState,
  score: DealScore,
  vulnerability: Vulnerability,
  dealIndex: number,
  isFinalDeal: boolean
): ChicagoScoreState {
  const legs = { ...state.legs };
  const games = { ...state.games };
  const totals = { ...state.totals };
  const finalDealGain: Record<Side, number> = { NS: 0, EW: 0 };
  if (!score.contract) return { ...state, legs, games, totals, gameCompleted: null, finalDealGain };

  const side = score.scoringSide;
  const other = side === 'NS' ? 'EW' : 'NS';
  let gameCompleted: Side | null = null;

  if (score.made) {
    const gain = score.contractPoints;
    const completesGame = legs[side] + gain >= 100;
    legs[side] += gain;
    totals[side] += gain;
    finalDealGain[side] = gain;
    totals[side] += score.overtricks > 0 ? overTrickPoints(score.contract!, score.overtricks, isVulnerable(vulnerability, side)) : 0;
    if (!completesGame) totals[side] += score.partscoreBonus;
    totals[side] += score.slamBonus + score.insultBonus;
    if (completesGame) {
      gameCompleted = side;
      games[side] += 1;
      totals[side] += isVulnerable(vulnerability, side) ? 500 : 300;
      legs[side] = 0;
      legs[other] = 0;
    }
  } else {
    totals[other] += score.penalty;
  }

  if (isFinalDeal) {
    // Chicago: an unfinished part-score is worth 100 at the end of the set.
    // A part-score completed into a game has already been reset above.
    for (const s of ['NS', 'EW'] as Side[]) {
      if (legs[s] > 0 && legs[s] < 100) {
        totals[s] += 100;
        legs[s] = 0;
      }
    }
  }

  return { legs, games, totals, gameCompleted, finalDealGain };
}

export function scoreToLines(score: DealScore): ScoreLine[] {
  if (!score.contract) return [];
  return score.lines;
}

export function resultText(score: DealScore, locale: 'en' | 'pl' = 'en'): string {
  if (!score.contract) return locale === 'pl' ? 'Odpasowane' : 'Passed out';
  const needed = score.contract.level + 6;
  const strain = locale === 'pl' && score.contract.strain === 'NT' ? 'BA' : score.contract.strain;
  const doubled = score.contract.doubled === 2 ? 'XX' : score.contract.doubled === 1 ? 'X' : '';
  if (score.made) {
    const diff = score.tricksTaken - needed;
    const suffix = diff === 0 ? '=' : diff > 0 ? `+${diff}` : `${diff}`;
    return `${score.contract.level}${strain}${doubled} ${suffix}`;
  }
  return `${score.contract.level}${strain}${doubled} -${needed - score.tricksTaken}`;
}
