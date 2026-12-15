import type { Call, Card, Contract, Seat, Strain, Suit, Vulnerability } from '../engine/types';
import { RANK_NAMES, SEATS, SUIT_SYMBOLS } from '../engine/types';
import type { RoomView } from '../shared/protocol';
import type { Lang } from './i18n';

/** Host powers follow the seat, never a credential echoed in the view. */
export function viewerIsHost(room: RoomView): boolean {
  const seat = room.yourSeat;
  return Boolean(seat && seat !== 'spectator' && room.seats[seat]?.isHost);
}

const BLACK_SUITS: Suit[] = ['S', 'C'];
const RED_SUITS: Suit[] = ['H', 'D'];

function alternatingSuitOrder(cards: Card[]): Suit[] {
  const present = new Set(cards.map((card) => card.suit));
  const black = BLACK_SUITS.filter((suit) => present.has(suit));
  const red = RED_SUITS.filter((suit) => present.has(suit));
  if (black.length === 0) return red;
  if (red.length === 0) return black;

  // Start with the larger colour group so the visible suits alternate as
  // often as possible. With an equal split, spades lead.
  const startBlack = black.length !== red.length
    ? black.length > red.length
    : present.has('S');
  const order: Suit[] = [];
  let blackIndex = 0;
  let redIndex = 0;
  let wantBlack = startBlack;
  while (blackIndex < black.length || redIndex < red.length) {
    const pickBlack = wantBlack ? blackIndex < black.length : redIndex >= red.length;
    if (pickBlack) order.push(black[blackIndex++]!);
    else order.push(red[redIndex++]!);
    wantBlack = !wantBlack;
  }
  return order;
}

export const STRAIN_LABEL: Record<Strain, string> = {
  C: '♣',
  D: '♦',
  H: '♥',
  S: '♠',
  NT: 'NT'
};

export const SEAT_SHORT: Record<Seat, string> = { N: 'N', E: 'E', S: 'S', W: 'W' };

export function seatLabel(seat: Seat, lang: Lang): string {
  if (lang === 'pl') return seat;
  return { N: 'North', E: 'East', S: 'South', W: 'West' }[seat];
}

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function isRed(suit: Suit): boolean {
  return suit === 'H' || suit === 'D';
}

export function cardKey(card: Card): string {
  return `${card.suit}${card.rank}`;
}

export function cardLabel(card: Card, short = false): string {
  const rank = short && card.rank === 10 ? 'T' : RANK_NAMES[card.rank] ?? String(card.rank);
  return `${rank}${SUIT_SYMBOLS[card.suit]}`;
}

export function sortCards(cards: Card[]): Card[] {
  const order = alternatingSuitOrder(cards);
  return [...cards].sort((a, b) => {
    const suitDiff = order.indexOf(a.suit) - order.indexOf(b.suit);
    if (suitDiff !== 0) return suitDiff;
    return b.rank - a.rank;
  });
}

export function callLabel(call: Call, lang: Lang): string {
  if (call.type === 'bid') return `${call.level}${strainLabel(call.strain, lang)}`;
  if (call.type === 'double') return lang === 'pl' ? 'Kontra' : 'X';
  if (call.type === 'redouble') return lang === 'pl' ? 'Rekontra' : 'XX';
  return lang === 'pl' ? 'Pas' : 'Pass';
}

export { formatDate, formatNumber } from './i18n';

export function strainLabel(strain: Strain, lang: Lang): string {
  if (strain === 'NT' && lang === 'pl') return 'BA';
  return STRAIN_LABEL[strain];
}

export function contractLabel(contract: Contract | null, lang: Lang, withDeclarer = true): string {
  if (!contract) return lang === 'pl' ? 'Odpasowane' : 'Passed out';
  const doubled = contract.doubled === 2 ? 'XX' : contract.doubled === 1 ? 'X' : '';
  const base = `${contract.level}${strainLabel(contract.strain, lang)}${doubled}`;
  if (!withDeclarer) return base;
  return lang === 'pl' ? `${base} (${contract.declarer})` : `${base} by ${contract.declarer}`;
}

export function vulnerabilityLabel(v: Vulnerability, lang: Lang): string {
  if (v === 'none') return lang === 'pl' ? 'Nikt' : 'None';
  if (v === 'both') return lang === 'pl' ? 'Obie' : 'Both';
  if (lang === 'pl' && v === 'EW') return 'WE';
  return v;
}

/** English singular/plural and Polish one/few/many forms. */
export function countLabel(
  count: number,
  lang: Lang,
  enOne: string,
  enMany: string,
  plOne: string,
  plFew: string,
  plMany: string
): string {
  if (lang === 'en') return `${count} ${count === 1 ? enOne : enMany}`;
  const mod10 = count % 10;
  const mod100 = count % 100;
  const form = count === 1
    ? plOne
    : mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)
      ? plFew
      : plMany;
  return `${count} ${form}`;
}

export function ratedGamesLabel(count: number, lang: Lang): string {
  return countLabel(count, lang, 'rated game', 'rated games', 'mecz rankingowy', 'mecze rankingowe', 'meczów rankingowych');
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function isVulnerableFor(v: Vulnerability, seat: Seat): boolean {
  const side = seat === 'N' || seat === 'S' ? 'NS' : 'EW';
  return v === 'both' || v === side;
}

export function seatPosition(viewer: Seat, seat: Seat): 'bottom' | 'left' | 'top' | 'right' {
  const offset = (SEATS.indexOf(seat) - SEATS.indexOf(viewer) + 4) % 4;
  return (['bottom', 'left', 'top', 'right'] as const)[offset]!;
}

export function relativeSeat(viewer: Seat, offset: number): Seat {
  return SEATS[(SEATS.indexOf(viewer) + offset + 4) % 4]!;
}

export function partnerOfSeat(seat: Seat): Seat {
  return relativeSeat(seat, 2);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  if (parts.length === 0) return '?';
  return parts.map((part) => part[0]?.toUpperCase() ?? '').join('') || '?';
}

const AVATAR_GRADIENTS = [
  ['#8ff0d7', '#4f9c88'],
  ['#f0d49a', '#b98b46'],
  ['#c3b6ff', '#7c6ad6'],
  ['#ffc1a8', '#c97458'],
  ['#a9d8ff', '#5b91c4'],
  ['#ffd3e2', '#c67897']
];

export function avatarGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  const pair = AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length]!;
  return `linear-gradient(150deg, ${pair[0]}, ${pair[1]})`;
}

export function boardStatusLabel(status: string, lang: Lang): string {
  if (status === 'auction') return lang === 'pl' ? 'Licytacja' : 'Bidding';
  if (status === 'play') return lang === 'pl' ? 'Rozgrywka' : 'Play';
  return lang === 'pl' ? 'Rozliczone' : 'Scored';
}

export function scoringLabel(mode: string, lang: Lang): string {
  if (mode === 'chicago') return 'Chicago';
  if (mode === 'rubber') return lang === 'pl' ? 'Rober' : 'Rubber';
  return lang === 'pl' ? 'Jedno rozdanie' : 'Single deal';
}

export function botLevelLabel(level: string, lang: Lang): string {
  if (level === 'friendly') return lang === 'pl' ? 'Towarzyski' : 'Friendly';
  if (level === 'expert') return lang === 'pl' ? 'Ekspert' : 'Expert';
  return lang === 'pl' ? 'Klubowy' : 'Club';
}

export function sideLabel(side: 'NS' | 'EW', lang: Lang): string {
  if (lang === 'pl') return side === 'EW' ? 'WE' : 'NS';
  return side === 'NS' ? 'North–South' : 'East–West';
}

export function makeShareLink(code: string): string {
  return `${window.location.origin}/room/${code}`;
}

export function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
