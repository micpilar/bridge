import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BookOpen,
  Home,
  LogIn,
  Moon,
  Settings,
  Spade,
  Sun,
  Trophy,
  UserRound,
  Users
} from 'lucide-react';
import { useApp } from '../store';
import { useLang } from '../i18n';
import { useTheme } from '../theme';
import { Avatar } from './Avatar';
import { Brand } from './Brand';
import { AuthDialog } from './AuthDialog';
import { Toasts } from './Toasts';
import { cn } from '../lib';

const primaryNav = [
  { to: '/', label: 'Play', labelPl: 'Gra', icon: Home, end: true },
  { to: '/rooms', label: 'Tables', labelPl: 'Stoły', icon: Spade },
  { to: '/friends', label: 'Friends', labelPl: 'Znajomi', icon: Users },
  { to: '/leaderboard', label: 'Ranks', labelPl: 'Ranking', icon: Trophy },
  { to: '/tutorial', label: 'Learn', labelPl: 'Nauka', icon: BookOpen }
];

const bottomNav = [
  { to: '/', label: 'Play', labelPl: 'Gra', icon: Home, end: true },
  { to: '/rooms', label: 'Tables', labelPl: 'Stoły', icon: Spade },
  { to: '/friends', label: 'Friends', labelPl: 'Znajomi', icon: Users },
  { to: '/leaderboard', label: 'Ranks', labelPl: 'Ranking', icon: Trophy },
  { to: '/settings', label: 'More', labelPl: 'Więcej', icon: Settings }
];

export function AppShell() {
  const location = useLocation();
  const { theme, toggle } = useTheme();
  const { lang, setLang, t } = useLang();
  const connection = useApp((state) => state.connection);
  const profile = useApp((state) => state.profile);
  const displayName = useApp((state) => state.displayName);
  const setAuthDialog = useApp((state) => state.setAuthDialog);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const isGame = location.pathname.startsWith('/room/');

  return (
    <div className="app-shell">
      <header className={cn('topbar', isGame && 'room', scrolled && 'scrolled')}>
        <div className="topbar-inner">
          <Brand />
          <nav className="nav-links" aria-label={t('Main navigation', 'Nawigacja główna')}>
            {primaryNav.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cn('nav-link', isActive && 'active')}>
                <item.icon size={15} />
                {t(item.label, item.labelPl)}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-1.5">
            <span className={cn('chip !px-2 !py-1 text-[0.6rem]', connection === 'online' ? 'accent' : '')} title={connection === 'online' ? t('Online', 'Online') : connection === 'connecting' ? t('Connecting', 'Łączenie') : t('Offline', 'Offline')}>
              <span className={cn('badge-dot', connection === 'online' && 'online')} />
              <span className="hidden sm:inline">{connection === 'online' ? t('Live', 'Online') : connection === 'connecting' ? t('Connecting', 'Łączenie') : t('Offline', 'Offline')}</span>
            </span>
            <button
              type="button"
              className="icon-btn !h-9 !w-9"
              onClick={() => setLang(lang === 'en' ? 'pl' : 'en')}
              aria-label={t('Switch language', 'Zmień język')}
              title={t('Switch language', 'Zmień język')}
            >
              <span className="text-[0.66rem] font-black">{lang === 'en' ? 'PL' : 'EN'}</span>
            </button>
            <button
              type="button"
              className="icon-btn !h-9 !w-9"
              onClick={toggle}
              aria-label={t('Toggle theme', 'Przełącz motyw')}
              title={t('Toggle theme', 'Przełącz motyw')}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            {profile ? (
              <NavLink to="/profile" className="ml-1 flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] py-1 pl-1 pr-3">
                <Avatar name={profile.displayName} seed={profile.avatarSeed} size="sm" />
                <span className="hidden max-w-[7rem] truncate text-[0.75rem] font-extrabold sm:inline">{profile.displayName}</span>
              </NavLink>
            ) : (
              <>
                <NavLink to="/profile" className="hidden items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] py-1 pl-1 pr-3 sm:flex">
                  <Avatar name={displayName} seed={displayName} size="sm" />
                  <span className="max-w-[6.4rem] truncate text-[0.73rem] font-extrabold">{displayName}</span>
                </NavLink>
                <button type="button" className="btn btn-secondary btn-sm !hidden sm:!inline-flex" onClick={() => setAuthDialog('signin')}>
                  <LogIn size={14} />
                  {t('Sign in', 'Zaloguj')}
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className={cn('app-main', isGame && '!max-w-[1120px]')}>
        <Outlet />
      </main>

      <nav className={cn('bottom-nav', isGame && '!hidden')} aria-label={t('Mobile navigation', 'Nawigacja mobilna')}>
        {bottomNav.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cn('bottom-nav-item', isActive && 'active')}>
            <item.icon size={19} strokeWidth={2.1} />
            <span>{t(item.label, item.labelPl)}</span>
          </NavLink>
        ))}
      </nav>

      <AuthDialog />
      <Toasts />
    </div>
  );
}

export function ProfileShortcut() {
  const profile = useApp((state) => state.profile);
  return <NavLink to="/profile" className="icon-btn"><UserRound size={17} />{profile ? 'Me' : ''}</NavLink>;
}
