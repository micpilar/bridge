import type { CSSProperties } from 'react';
import { Bot } from 'lucide-react';
import { avatarGradient, cn, initials } from '../lib';

export function Avatar({
  name,
  seed,
  size = 'md',
  bot = false,
  gold = false,
  style,
  className
}: {
  name: string;
  seed?: string;
  size?: 'sm' | 'md' | 'lg';
  bot?: boolean;
  gold?: boolean;
  style?: CSSProperties;
  className?: string;
}) {
  return (
    <span
      className={cn('avatar', size, gold && 'gold', bot && 'gold', className)}
      style={{ background: bot ? undefined : avatarGradient(seed ?? name), ...style }}
      aria-hidden="true"
    >
      {bot ? <Bot size={size === 'lg' ? 30 : size === 'md' ? 17 : 13} strokeWidth={2.1} /> : initials(name)}
    </span>
  );
}
