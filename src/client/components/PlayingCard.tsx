import type { CSSProperties } from 'react';
import type { Card } from '../../engine/types';
import { RANK_NAMES, SUIT_SYMBOLS } from '../../engine/types';
import { cn, isRed } from '../lib';

interface PlayingCardProps {
  card?: Card;
  back?: boolean;
  playable?: boolean;
  dimmed?: boolean;
  inactive?: boolean;
  hinted?: boolean;
  selected?: boolean;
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
  className,
  style,
  onClick,
  title,
  index
}: PlayingCardProps) {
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
  return (
    <button
      type="button"
      className={cn(
        'playing-card',
        red && 'red',
        playable && 'playable',
        dimmed && 'dimmed',
        inactive && 'inactive',
        hinted && 'hinted',
        selected && 'selected',
        className
      )}
      style={{ ...style, animationDelay: index ? `${index * 28}ms` : undefined }}
      onClick={onClick}
      disabled={!playable}
      title={title ?? `${rank} of ${card.suit}`}
      aria-label={title ?? `${rank} of ${card.suit}`}
    >
      <span className="card-corner">
        <span className="rank">{rank}</span>
        <span className="suit">{suit}</span>
      </span>
      <span className="card-center" aria-hidden="true">{suit}</span>
      <span className="card-corner bottom">
        <span className="rank">{rank}</span>
        <span className="suit">{suit}</span>
      </span>
    </button>
  );
}

export function CardBacks({ count, max = 7, small = false }: { count: number; max?: number; small?: boolean }) {
  const shown = Math.min(Math.max(count, 0), max);
  return (
    <div className={cn('mini-cards', small && 'opacity-90')} aria-label={`${count} cards`}>
      {Array.from({ length: shown }).map((_, index) => (
        <PlayingCard key={index} back />
      ))}
    </div>
  );
}
