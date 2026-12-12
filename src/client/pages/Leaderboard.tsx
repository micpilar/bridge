import { useEffect, useState } from 'react';
import { Crown, Loader2, Medal, Trophy } from 'lucide-react';
import type { LeaderboardEntry, Profile } from '../../shared/protocol';
import { useApp } from '../store';
import { useLang } from '../i18n';
import { Avatar } from '../components/Avatar';
import { cn, formatNumber } from '../lib';
import { Link } from 'react-router-dom';

export function LeaderboardPage() {
  const config = useApp((state) => state.config);
  const profile = useApp((state) => state.profile);
  const token = useApp((state) => state.token);
  const { t, lang } = useLang();
  const [period, setPeriod] = useState<'all' | '30d'>('all');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [me, setMe] = useState<LeaderboardEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const setAuthDialog = useApp((state) => state.setAuthDialog);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const url = `/api/leaderboard?period=${period}`;
    fetch(url, { headers: token ? { authorization: `Bearer ${token}` } : {} })
      .then(async (response) => {
        const data = (await response.json()) as { entries?: LeaderboardEntry[]; me?: LeaderboardEntry | null; error?: string };
        if (!response.ok) throw new Error(data.error ?? 'Could not load the leaderboard.');
        if (!cancelled) {
          setEntries(data.entries ?? []);
          setMe(data.me ?? null);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [period, token]);

  if (!config?.accountsEnabled) {
    return (
      <div className="pt-6 md:pt-10">
        <div className="panel mx-auto max-w-2xl p-8 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]"><Trophy size={22} /></span>
          <h1 className="display-md mt-4">{t('Leaderboards travel with accounts.', 'Ranking jest powiązany z kontem.')}</h1>
          <p className="mx-auto mt-2 max-w-md text-[0.85rem] leading-relaxed muted">
            {t(
              'This server does not have Supabase keys configured, so Elo ratings are disabled. Guest play, all tables, and the full game still work.',
              'Ten serwer nie ma skonfigurowanych kluczy Supabase, więc ranking Elo jest wyłączony. Gra gościa, wszystkie stoły i cała gra nadal działają.'
            )}
          </p>
          <Link to="/" className="btn btn-primary mt-4">{t('Back to the tables', 'Wróć do stołów')}</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-6 md:pt-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="section-label">{t('Elo ratings', 'Rankingi Elo')}</p>
          <h1 className="display-lg mt-1">{t('The long table.', 'Długi stół.')}</h1>
          <p className="mt-2 max-w-xl text-[0.86rem] muted">
            {t(
              'Only four signed-in humans in a Chicago or rubber match affect Elo. Bots never inflate a rating, and casual games stay casual.',
              'Tylko czterech zalogowanych graczy w meczu Chicago lub rober wpływa na Elo. Boty nigdy nie zawyżają rankingu, a gry towarzyskie pozostają towarzyskie.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="segmented">
            <button type="button" className={cn(period === 'all' && 'active')} onClick={() => setPeriod('all')}>{t('All time', 'Wszech czasów')}</button>
            <button type="button" className={cn(period === '30d' && 'active')} onClick={() => setPeriod('30d')}>{t('30 days', '30 dni')}</button>
          </div>
        </div>
      </div>

      <div className="panel mt-5 overflow-hidden">
        <div className="flex items-center gap-2 border-b border-[var(--line)] px-4 py-3">
          <Trophy size={16} className="text-[var(--gold)]" />
          <span className="text-[0.78rem] font-extrabold">{t('Top players', 'Najlepsi gracze')}</span>
          <span className="ml-auto text-[0.66rem] faint">{period === 'all' ? t('All time', 'Wszech czasów') : t('Last 30 days', 'Ostatnie 30 dni')}</span>
        </div>
        {loading ? (
          <div className="empty-state"><Loader2 className="animate-spin" size={22} /><p>{t('Loading the table…', 'Ładowanie rankingu…')}</p></div>
        ) : error ? (
          <div className="empty-state"><p>{error}</p></div>
        ) : entries.length === 0 ? (
          <div className="empty-state">
            <Trophy size={26} />
            <p className="font-extrabold text-[var(--ink)]">{t('No rated matches yet.', 'Nie ma jeszcze meczów rankingowych.')}</p>
            <p className="max-w-sm text-[0.76rem]">{t('Gather four signed-in players and play a Chicago match to put the first name on the board.', 'Zbierz czterech zalogowanych graczy i rozegraj mecz Chicago, aby wpisać pierwsze nazwisko na tablicę.')}</p>
          </div>
        ) : (
          <div>
            {entries.map((entry) => {
              const isMe = entry.id === profile?.id;
              return (
                <div key={entry.id} className={cn('flex items-center gap-3 border-b border-[var(--line)] px-4 py-3 last:border-0', isMe && 'bg-[var(--accent-soft)]')}>
                  <div className="w-7 text-center font-display text-[1.05rem] font-semibold">
                    {entry.rank === 1 ? <Crown size={18} className="mx-auto text-[var(--gold)]" /> : entry.rank <= 3 ? <Medal size={17} className="mx-auto text-[var(--faint)]" /> : entry.rank}
                  </div>
                  <Avatar name={entry.displayName} seed={entry.id} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[0.82rem] font-extrabold">{entry.displayName}{isMe ? ` · ${t('you', 'Ty')}` : ''}</p>
                    <p className="text-[0.65rem] faint">
                      @{entry.username} · {entry.gamesRated}{' '}
                      {entry.gamesRated === 1 ? t('rated game', 'mecz rankingowy') : t('rated games', 'meczów rankingowych')}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-display text-[1.15rem] font-semibold leading-none">{formatNumber(entry.rating, lang)}</p>
                    <p className="mt-0.5 text-[0.6rem] font-extrabold uppercase tracking-wider faint">Elo</p>
                  </div>
                </div>
              );
            })}
            {me && !entries.some((entry) => entry.id === me.id) && (
              <div className="flex items-center gap-3 border-t border-[var(--line)] bg-[var(--accent-soft)] px-4 py-3">
                <div className="w-7 text-center font-display text-[1.05rem] font-semibold">{me.rank}</div>
                <Avatar name={me.displayName} seed={me.id} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.82rem] font-extrabold">{me.displayName} · {t('you', 'Ty')}</p>
                  <p className="text-[0.65rem] faint">
                    @{me.username} · {t('outside the top 100', 'poza pierwszą setką')}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-display text-[1.15rem] font-semibold leading-none">{formatNumber(me.rating, lang)}</p>
                  <p className="mt-0.5 text-[0.6rem] font-extrabold uppercase tracking-wider faint">Elo</p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {!profile && entries.length > 0 && (
        <p className="mt-4 text-center text-[0.76rem] muted">
          {t('Want your name here?', 'Chcesz zobaczyć tu swoje nazwisko?')}{' '}
          <button type="button" className="font-extrabold text-[var(--accent)]" onClick={() => setAuthDialog('signup')}>{t('Create an optional account', 'Załóż opcjonalne konto')}</button>
        </p>
      )}
    </div>
  );
}
