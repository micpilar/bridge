import { Link } from 'react-router-dom';
import { useLang } from '../i18n';
import { cn } from '../lib';

export function Brand({ to = '/', subtle = false }: { to?: string; subtle?: boolean }) {
  const { t } = useLang();
  return (
    <Link to={to} className="brand" aria-label={t('Bridge home', 'Bridge — strona główna')}>
      <img src="/icon.svg" alt="" className={cn('brand-mark', subtle && 'opacity-90')} style={{ padding: 0, objectFit: 'cover' }} />
      <span className="text-[1.06rem] font-semibold tracking-tight">Bridge</span>
    </Link>
  );
}
