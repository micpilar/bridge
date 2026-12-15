import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, CalendarDays, Check, Loader2, LogOut, Pencil, Sparkles, Trophy, UserRound } from 'lucide-react';
import type { Achievement, GameHistoryEntry } from '../../shared/protocol';
import { useApp } from '../store';
import { useLang } from '../i18n';
import { localizeError } from '../errors';
import { signOut } from '../auth';
import { Avatar } from '../components/Avatar';
import { cn, formatDate, ratedGamesLabel, scoringLabel, sideLabel } from '../lib';

export function ProfilePage() {
  const profile = useApp((state) => state.profile);
  const token = useApp((state) => state.token);
  const displayName = useApp((state) => state.displayName);
  const setDisplayName = useApp((state) => state.setDisplayName);
  const setProfile = useApp((state) => state.setProfile);
  const notify = useApp((state) => state.notify);
  const setAuthDialog = useApp((state) => state.setAuthDialog);
  const { t, lang } = useLang();
  const [name, setName] = useState(profile?.displayName ?? displayName);
  const [username, setUsername] = useState(profile?.username ?? '');
  const [busy, setBusy] = useState(false);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [history, setHistory] = useState<GameHistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    setName(profile?.displayName ?? displayName);
    setUsername(profile?.username ?? '');
  }, [profile, displayName]);

  useEffect(() => {
    if (!token) {
      setAchievements([]);
      setHistory([]);
      setLoadError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    const headers = { authorization: `Bearer ${token}` };
    const read = async (path: string) => {
      const response = await fetch(path, { headers });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? t('Could not load the profile.', 'Nie udało się wczytać profilu.'));
      return data;
    };
    Promise.all([read('/api/achievements'), read('/api/history')])
      .then(([achievementsData, historyData]) => {
        if (cancelled) return;
        setAchievements((achievementsData as { achievements?: Achievement[] }).achievements ?? []);
        setHistory((historyData as { games?: GameHistoryEntry[] }).games ?? []);
      })
      .catch((error: Error) => {
        if (!cancelled) {
          setAchievements([]);
          setHistory([]);
          setLoadError(localizeError(error.message, lang));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, t]);

  const saveGuestName = async () => {
    const saved = await setDisplayName(name);
    if (saved) notify(t('Display name saved on this device.', 'Nazwa zapisana na tym urządzeniu.'), 'success');
  };

  const saveAccount = async () => {
    if (!token) return;
    setBusy(true);
    try {
      const response = await fetch('/api/me', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ displayName: name, username })
      });
      const data = (await response.json()) as { profile?: typeof profile; error?: string };
      if (!response.ok || !data.profile) throw new Error(data.error ?? t('Could not save the profile.', 'Nie udało się zapisać profilu.'));
      setProfile(data.profile);
      // Keep the socket-side table name in step with the account profile.
      const renamed = await setDisplayName(data.profile.displayName);
      if (renamed) notify(t('Profile updated.', 'Profil zaktualizowany.'), 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : t('Could not save the profile.', 'Nie udało się zapisać profilu.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const earned = achievements.filter((achievement) => achievement.earnedAt).length;

  return (
    <div className="pt-6 md:pt-10">
      <div className="hero-panel p-5 md:p-7">
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
          <Avatar name={profile?.displayName ?? displayName} seed={profile?.avatarSeed ?? displayName} size="lg" className="ring-4 ring-[var(--surface-solid)]" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="display-md truncate">{profile?.displayName ?? displayName}</h1>
              <span className={cn('chip', profile ? 'accent' : '')}>{profile ? `@${profile.username}` : t('Guest session', 'Sesja gościa')}</span>
            </div>
            <p className="mt-1 text-[0.8rem] muted">
              {profile
                ? t('Your account keeps rating, history, and achievements across devices.', 'Twoje konto zachowuje ranking, historię i osiągnięcia na wszystkich urządzeniach.')
                : t('A local guest profile. Create an optional account to keep stats, appear in the public player directory, and join the Elo table.', 'Lokalny profil gościa. Załóż opcjonalne konto, aby zachować statystyki, pojawić się w publicznym katalogu graczy i wejść do rankingu Elo.')}
            </p>
            {profile && (
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="chip gold"><Trophy size={11} /> {profile.rating} Elo</span>
                <span className="chip">
                  {ratedGamesLabel(profile.gamesRated, lang)}
                </span>
                <span className="chip"><Award size={11} /> {earned}/{achievements.length || 7} {t('achievements', 'osiągnięć')}</span>
              </div>
            )}
          </div>
          {profile ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm shrink-0"
              onClick={async () => {
                await signOut();
                notify(t('Signed out. You are playing as a guest.', 'Wylogowano. Grasz jako gość.'));
              }}
            >
              <LogOut size={14} /> {t('Sign out', 'Wyloguj')}
            </button>
          ) : (
            <button type="button" className="btn btn-primary btn-sm shrink-0" onClick={() => setAuthDialog('signup')}>
              <Sparkles size={14} /> {t('Create an account', 'Załóż konto')}
            </button>
          )}
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_21rem]">
        <div className="space-y-4">
          <section className="panel p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="section-label">{t('Achievements', 'Osiągnięcia')}</p>
                <h2 className="display-md mt-0.5">{t('Little milestones', 'Drobne sukcesy')}</h2>
              </div>
              {profile && <span className="chip gold">{earned}/{achievements.length || 7}</span>}
            </div>
            {profile ? (
              loading ? (
                <div className="empty-state"><Loader2 size={20} className="animate-spin" /></div>
              ) : loadError ? (
                <p className="mt-3 rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-[0.76rem] font-semibold text-[var(--danger)]">{loadError}</p>
              ) : (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {achievements.map((achievement) => {
                    const isEarned = Boolean(achievement.earnedAt);
                    return (
                      <div key={achievement.code} className={cn('flex gap-2.5 rounded-xl border p-3', isEarned ? 'border-[color-mix(in_srgb,var(--gold)_35%,transparent)] bg-[color-mix(in_srgb,var(--gold)_7%,transparent)]' : 'border-[var(--line)] bg-[var(--surface-3)] opacity-60')}>
                        <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-lg', isEarned ? 'bg-[var(--gold)] text-[#241803]' : 'bg-[var(--surface-2)] text-[var(--faint)]')}>
                          <Award size={15} />
                        </span>
                        <div className="min-w-0">
                          <p className="text-[0.76rem] font-extrabold">{lang === 'pl' ? achievement.namePl : achievement.name}</p>
                          <p className="mt-0.5 text-[0.67rem] leading-relaxed muted">{lang === 'pl' ? achievement.descriptionPl : achievement.description}</p>
                          {isEarned && <p className="mt-1 text-[0.6rem] font-bold text-[var(--gold)]">{formatDate(achievement.earnedAt!, lang)}</p>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : (
              <p className="mt-3 text-[0.8rem] muted">{t('Sign in to start earning achievements. A first deal, a first win, a slam — they are all tracked.', 'Zaloguj się, aby zdobywać osiągnięcia. Pierwsze rozdanie, pierwsze zwycięstwo, szlemik — wszystko jest zapisywane.')}</p>
            )}
          </section>

          {profile && (
            <section className="panel p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="section-label">{t('Recent matches', 'Ostatnie mecze')}</p>
                  <h2 className="display-md mt-0.5">{t('Your table history', 'Historia Twoich stołów')}</h2>
                </div>
                <CalendarDays size={17} className="text-[var(--faint)]" />
              </div>
              {loadError ? (
                <p className="mt-2 rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-[0.76rem] font-semibold text-[var(--danger)]">{loadError}</p>
              ) : history.length === 0 ? (
                <div className="empty-state">
                  <Sparkles size={24} />
                  <p className="text-[0.8rem]">{t('No completed rated matches yet.', 'Brak zakończonych meczów rankingowych.')}</p>
                </div>
              ) : (
                <div className="mt-2 divide-y divide-[var(--line)]">
                  {history.map((game) => (
                    <div key={game.id} className="py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[0.78rem] font-extrabold">{scoringLabel(game.mode, lang)}</span>
                        <span className="text-[0.68rem] faint">{formatDate(game.playedAt, lang)}</span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-[0.7rem] muted">
                        <span className="truncate">{game.winner === 'NS' || game.winner === 'EW' ? `${sideLabel(game.winner, lang)} ${t('won', 'wygrali')}` : t('Tie', 'Remis')} · {game.scores.NS} : {game.scores.EW}</span>
                        {game.ratingDelta != null && (
                          <span className={cn('font-extrabold', game.ratingDelta >= 0 ? 'text-[var(--accent)]' : 'text-[var(--danger)]')}>
                            {game.ratingDelta >= 0 ? '+' : ''}{game.ratingDelta} Elo
                          </span>
                        )}
                      </div>
                      {game.opponents.length > 0 && <p className="mt-0.5 truncate text-[0.63rem] faint">{t('With', 'Razem z')}: {game.opponents.join(', ')}</p>}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>

        <aside className="space-y-4">
          <section className="panel p-4">
            <p className="section-label">{t('Display name', 'Nazwa wyświetlana')}</p>
            <div className="mt-2 space-y-3">
              <label className="field">
                <span className="field-label">{t('Name at the table', 'Nazwa przy stole')}</span>
                <input className="input" value={name} maxLength={28} onChange={(event) => setName(event.target.value)} />
              </label>
              {profile && (
                <label className="field">
                  <span className="field-label">{t('Username', 'Nazwa użytkownika')}</span>
                  <input className="input" value={username} maxLength={20} onChange={(event) => setUsername(event.target.value)} />
                  <span className="text-[0.63rem] faint">{t('Every player sees this public handle in the directory. For username accounts it is also your login.', 'Każdy gracz widzi tę publiczną nazwę w katalogu. W kontach z nazwą użytkownika służy ona także do logowania.')}</span>
                </label>
              )}
              <button type="button" className="btn btn-primary btn-sm w-full" onClick={() => (profile ? void saveAccount() : saveGuestName())} disabled={busy}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                {profile ? t('Save profile', 'Zapisz profil') : t('Save on this device', 'Zapisz na urządzeniu')}
              </button>
            </div>
          </section>

          {!profile && (
            <div className="wj-note">
              <p className="font-extrabold text-[var(--ink)]">{t('What an account adds', 'Co daje konto')}</p>
              <ul className="mt-1 list-disc space-y-1 pl-4 text-[0.73rem]">
                <li>{t('Elo rating and leaderboards', 'Ranking Elo i tabela wyników')}</li>
                <li>{t('Public player directory and invitations', 'Publiczny katalog graczy i zaproszenia')}</li>
                <li>{t('Match history and achievements', 'Historia meczów i osiągnięcia')}</li>
              </ul>
              <div className="mt-2 flex gap-2">
                <button type="button" className="btn btn-primary btn-sm flex-1" onClick={() => setAuthDialog('signup')}>{t('Sign up', 'Rejestracja')}</button>
                <button type="button" className="btn btn-secondary btn-sm flex-1" onClick={() => setAuthDialog('signin')}>{t('Sign in', 'Zaloguj')}</button>
              </div>
            </div>
          )}

          <section className="panel p-4">
            <p className="section-label">{t('Your seat', 'Twoje miejsce')}</p>
            <div className="mt-2 flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--surface-3)] text-[var(--faint)]"><UserRound size={15} /></span>
              <div>
                <p className="text-[0.74rem] font-extrabold">{t('Guest key', 'Klucz gościa')}</p>
                <p className="text-[0.62rem] faint">{t('Your seat is remembered on this browser. Signing in adds a cross-device identity.', 'Twoje miejsce jest zapamiętywane w tej przeglądarce. Logowanie pozwala korzystać z konta na wielu urządzeniach.')}</p>
              </div>
            </div>
          </section>

          <div className="flex items-center justify-between rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-[0.74rem]">
            <span className="muted">{t('Looking for the rules?', 'Szukasz zasad?')}</span>
            <Link to="/tutorial" className="font-extrabold text-[var(--accent)]">{t('Tutorial', 'Samouczek')}</Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
