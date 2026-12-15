import type { CSSProperties } from 'react';
import type { Card } from '../../engine/types';
import { RANK_NAMES, SUIT_SYMBOLS } from '../../engine/types';
import { cn, isRed } from '../lib';
import { useLang } from '../i18n';

const SUIT_NAMES: Record<'S' | 'H' | 'D' | 'C', { en: string; pl: string }> = {
  S: { en: 'spades', pl: 'pik' },
  H: { en: 'hearts', pl: 'kier' },
  D: { en: 'diamonds', pl: 'karo' },
  C: { en: 'clubs', pl: 'trefl' }
};

interface PlayingCardProps {
  card?: Card;
  back?: boolean;
  playable?: boolean;
  dimmed?: boolean;
  inactive?: boolean;
  hinted?: boolean;
  selected?: boolean;
  /** Shows the rank beside the suit in the top corner, for tightly stacked cards. */
  compactCorner?: boolean;
  /** Renders a non-interactive card for lists, hints, and scored-deal displays. */
  static?: boolean;
  className?: string;
  style?: CSSProperties;
  onClick?: () => void;
  title?: string;
  index?: number;
}

export function PlayingCard({
  card,
  back = false,
  playable = false,
  dimmed = false,
  inactive = false,
  hinted = false,
  selected = false,
  compactCorner = false,
  static: isStatic = false,
  className,
  style,
  onClick,
  title,
  index
}: PlayingCardProps) {
  const { lang } = useLang();
  if (back || !card) {
    return (
      <div
        className={cn('playing-card back', dimmed && 'dimmed', className)}
        style={style}
        aria-hidden="true"
      />
    );
  }
  const rank = RANK_NAMES[card.rank] ?? String(card.rank);
  const suit = SUIT_SYMBOLS[card.suit];
  const red = isRed(card.suit);
  const cardName = lang === 'pl' ? `${rank} ${SUIT_NAMES[card.suit].pl}` : `${rank} of ${SUIT_NAMES[card.suit].en}`;
  const content = (
    <>
      <span className="card-corner">
        {compactCorner && <span className="rank">{rank}</span>}
        <span className="suit">{suit}</span>
      </span>
      <span className="card-center" aria-hidden="true">{rank}</span>
      <span className="card-corner bottom">
        <span className="suit">{suit}</span>
      </span>
    </>
  );
  const classes = cn(
    'playing-card',
    red && 'red',
    playable && 'playable',
    dimmed && 'dimmed',
    inactive && 'inactive',
    hinted && 'hinted',
    selected && 'selected',
    compactCorner && 'compact-corner',
    className
  );
  if (isStatic) {
    return (
      <span
        className={classes}
        style={{ ...style, animationDelay: index ? `${index * 28}ms` : undefined }}
        title={title ?? cardName}
        aria-label={title ?? cardName}
      >
        {content}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={classes}
      style={{ ...style, animationDelay: index ? `${index * 28}ms` : undefined }}
      onClick={onClick}
      disabled={!playable}
      title={title ?? cardName}
      aria-label={title ?? cardName}
    >
      {content}
    </button>
  );
}

export function CardBacks({ count, max = 7, small = false }: { count: number; max?: number; small?: boolean }) {
  const { lang } = useLang();
  const shown = Math.min(Math.max(count, 0), max);
  const cardsLabel = lang === 'pl'
    ? `${count} ${count === 1 ? 'karta' : count >= 2 && count <= 4 ? 'karty' : 'kart'}`
    : `${count} ${count === 1 ? 'card' : 'cards'}`;
  return (
    <div className={cn('mini-cards', small && 'opacity-90')} aria-label={cardsLabel}>
      {Array.from({ length: shown }).map((_, index) => (
        <PlayingCard key={index} back />
      ))}
    </div>
  );
}
