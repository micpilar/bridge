import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { cn } from '../lib';

export function Brand({ to = '/', subtle = false }: { to?: string; subtle?: boolean }) {
  return (
    <Link to={to} className="brand" aria-label="Aurora Bridge home">
      <img src="/icon.svg" alt="" className={cn('brand-mark', subtle && 'opacity-90')} style={{ padding: 0, objectFit: 'cover' }} />
      <span className="flex flex-col leading-none">
        <span className="text-[1.06rem] font-semibold tracking-tight">Aurora</span>
        <span className="text-[0.58rem] font-extrabold uppercase tracking-[0.28em] text-[var(--faint)]">Bridge</span>
      </span>
    </Link>
  );
}

export function AuroraMark({ className }: { className?: string }) {
  return (
    <div className={cn('brand-mark', className)}>
      <Sparkles size={18} strokeWidth={2.2} />
    </div>
  );
}
