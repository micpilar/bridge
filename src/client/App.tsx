import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { HomePage } from './pages/Home';
import { RoomsPage } from './pages/Rooms';
import { RoomPage } from './pages/RoomPage';
import { LeaderboardPage } from './pages/Leaderboard';
import { PlayersPage } from './pages/Players';
import { ProfilePage } from './pages/Profile';
import { TutorialPage } from './pages/Tutorial';
import { SettingsPage } from './pages/Settings';
import { useApp } from './store';
import { useLang } from './i18n';
import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);
  return null;
}

function NotFoundPage() {
  const { t } = useLang();
  return (
    <div className="pt-8 md:pt-14">
      <div className="panel mx-auto max-w-lg p-8 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
          <Compass size={22} />
        </span>
        <h1 className="display-md mt-4">{t('This table does not exist.', 'Ten stół nie istnieje.')}</h1>
        <p className="mx-auto mt-2 max-w-xs text-[0.84rem] leading-relaxed muted">
          {t('The link may be old, or the address has a typo.', 'Link może być stary albo adres zawiera literówkę.')}
        </p>
        <Link to="/" className="btn btn-primary mt-4">
          {t('Back to the lobby', 'Wróć do poczekalni')}
        </Link>
      </div>
    </div>
  );
}

function AppRoutes() {
  const bootstrap = useApp((state) => state.bootstrap);
  const booted = useApp((state) => state.booted);
  const notify = useApp((state) => state.notify);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (!window.location.hash) return;
    const params = new URLSearchParams(window.location.hash.slice(1));
    if (!params.get('error')) return;
    const description = params.get('error_description')?.replace(/\+/g, ' ') ?? 'That sign-in link did not work. Please try again.';
    notify(description, 'error');
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }, [notify]);

  return (
    <>
      <ScrollToTop />
      {!booted ? (
        <div className="grid min-h-[70dvh] place-items-center">
          <div className="flex flex-col items-center gap-3">
            <div className="brand-mark h-12 w-12 animate-pulse" aria-hidden />
            <p className="text-[0.74rem] font-bold faint">Bridge</p>
          </div>
        </div>
      ) : (
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<HomePage />} />
            <Route path="rooms" element={<RoomsPage />} />
            <Route path="room/:code" element={<RoomPage />} />
            <Route path="leaderboard" element={<LeaderboardPage />} />
            <Route path="players" element={<PlayersPage />} />
            <Route path="friends" element={<Navigate to="/players" replace />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="tutorial" element={<TutorialPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      )}
    </>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
