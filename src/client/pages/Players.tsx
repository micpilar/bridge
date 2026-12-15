import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Globe2, Loader2, RefreshCw, Search, Spade, Trophy, UserPlus, Users } from 'lucide-react';
import type { PlayerEntry } from '../../shared/protocol';
import { filterPublicPlayers } from '../../shared/players';
import { useApp } from '../store';
import { useLang } from '../i18n';
import { localizeError } from '../errors';
import { Avatar } from '../components/Avatar';
import { cn, formatNumber, ratedGamesLabel } from '../lib';

export function PlayersPage() {
  const config = useApp((state) => state.config);
  const profile = useApp((state) => state.profile);
  const room = useApp((state) => state.room);
  const players = useApp((state) => state.players);
  const playersError = useApp((state) => state.playersError);
  const refreshPlayers = useApp((state) => state.refreshPlayers);
  const invitePlayer = useApp((state) => state.invitePlayer);
  const setAuthDialog = useApp((state) => state.setAuthDialog);
  const { t, lang } = useLang();
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'all' | 'online'>('all');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void refreshPlayers().finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [refreshPlayers]);

  const filtered = useMemo(
    () => filterPublicPlayers(players, { query, onlineOnly: scope === 'online' }),
    [players, query, scope]
  );

  const onlineCount = players.filter((player) => player.online).length;
  const canBrowse = config?.accountsEnabled ?? false;

  const invite = async (player: PlayerEntry) => {
    if (!room) return;
    setBusy(player.id);
    await invitePlayer(player.id, room.code);
    setBusy(null);
  };

  if (!canBrowse) {
    return (
      <div className="pt-6 md:pt-10">
        <div className="panel mx-auto max-w-2xl p-8 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]"><Users size={22} /></span>
          <h1 className="display-md mt-4">{t('The player directory needs accounts.', 'Katalog graczy wymaga kont.')}</h1>
          <p className="mx-auto mt-2 max-w-md text-[0.85rem] leading-relaxed muted">
            {t(
              'This server does not have Supabase keys configured, so public profiles are unavailable. Guest play, solo tables, and multiplayer rooms still work.',
              'Ten serwer nie ma skonfigurowanych kluczy Supabase, więc publiczne profile są niedostępne. Gra gościa, stoły z botami i pokoje wieloosobowe nadal działają.'
            )}
          </p>
          <Link to="/" className="btn btn-primary mt-4">{t('Back to the tables', 'Wróć do stołów')}</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-6 md:pt-10">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="section-label">{t('Public directory', 'Publiczny katalog')}</p>
          <h1 className="display-lg mt-1">{t('Everyone at one table.', 'Wszyscy przy jednym stole.')}</h1>
          <p className="mt-2 max-w-xl text-[0.86rem] muted">
            {t(
              'Every Bridge account is public. See who plays, who is online, and which table they are at — then invite anyone you like. No friend requests.',
              'Każde konto Bridge jest publiczne. Zobacz, kto gra, kto jest online i przy jakim stole siedzi — a potem zaproś kogo chcesz. Bez zaproszeń do znajomych.'
            )}
          </p>
        </div>
        <button type="button" className="btn btn-secondary shrink-0" onClick={() => void refreshPlayers()} disabled={loading}>
          {loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
          {t('Refresh', 'Odśwież')}
        </button>
      </div>

      {!profile && (
        <div className="panel mt-4 flex flex-col items-start justify-between gap-3 p-4 sm:flex-row sm:items-center">
          <p className="text-[0.82rem] muted">
            {t(
              'You are browsing as a guest. Sign in to invite players to your table.',
              'Przeglądasz jako gość. Zaloguj się, aby zapraszać graczy do swojego stołu.'
            )}
          </p>
          <button type="button" className="btn btn-primary btn-sm shrink-0" onClick={() => setAuthDialog('signin')}>
            {t('Sign in', 'Zaloguj się')}
          </button>
        </div>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_20rem]">
        <section className="panel p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--faint)]" />
              <input
                className="input has-icon"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('Search by name or @username', 'Szukaj po nazwie lub @nazwie')}
                aria-label={t('Search players', 'Szukaj graczy')}
              />
            </div>
            <div className="segmented shrink-0">
              <button type="button" className={cn(scope === 'all' && 'active')} onClick={() => setScope('all')}>
                {t('All', 'Wszyscy')} · {players.length}
              </button>
              <button type="button" className={cn(scope === 'online' && 'active')} onClick={() => setScope('online')}>
                {t('Online', 'Online')} · {onlineCount}
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-b border-[var(--line)] pb-3 text-[0.66rem] faint">
            <span className="inline-flex items-center gap-1"><Globe2 size={12} /> {t('Public profiles', 'Publiczne profile')}</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1"><span className="badge-dot online" /> {onlineCount} {t('online now', 'teraz online')}</span>
            <span>·</span>
            <span>
              {players.length} {players.length === 1
                ? t('registered player', 'zarejestrowany gracz')
                : t('registered players', 'zarejestrowanych graczy')}
            </span>
          </div>

          {loading && players.length === 0 ? (
            <div className="empty-state"><Loader2 size={20} className="animate-spin" /><p>{t('Loading players…', 'Ładowanie graczy…')}</p></div>
          ) : playersError && players.length === 0 ? (
            <div className="empty-state">
              <Users size={28} />
              <p className="font-extrabold text-[var(--ink)]">{localizeError(playersError, lang)}</p>
              <button type="button" className="btn btn-secondary btn-sm mt-2" onClick={() => void refreshPlayers()} disabled={loading}>
                {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                {t('Try again', 'Spróbuj ponownie')}
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="empty-state">
              <Users size={28} />
              <p className="font-extrabold text-[var(--ink)]">
                {query ? t('No player matches that search.', 'Żaden gracz nie pasuje do wyszukiwania.') : t('No players here yet.', 'Nie ma tu jeszcze graczy.')}
              </p>
              <p className="max-w-xs text-[0.75rem]">
                {query
                  ? t('Try a display name or a username without the @.', 'Spróbuj nazwy wyświetlanej lub nazwy użytkownika bez @.')
                  : t('Create an account to put the first profile in the directory.', 'Załóż konto, aby dodać pierwszy profil do katalogu.')}
              </p>
            </div>
          ) : (
            <div className="mt-2 divide-y divide-[var(--line)]">
              {filtered.map((player) => {
                const isMe = player.id === profile?.id;
                const inMyRoom = Boolean(room && (player.inRoom === room.code || (isMe && player.inPrivateRoom)));
                const canInvite = Boolean(profile && room && player.online && !isMe && player.inRoom !== room.code);
                return (
                  <div key={player.id} className="flex items-center gap-3 rounded-xl px-1.5 py-3 transition hover:bg-[var(--surface-3)]">
                    <Avatar name={player.displayName} seed={player.avatarSeed} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-[0.84rem] font-extrabold">{player.displayName}</p>
                        {isMe && <span className="chip accent !px-1.5 !py-0.5 !text-[0.55rem]">{t('you', 'Ty')}</span>}
                        <span className={cn('badge-dot', player.online && 'online')} />
                      </div>
                      <p className="truncate text-[0.66rem] faint">
                        @{player.username} · {formatNumber(player.rating, lang)} Elo ·{' '}
                        {ratedGamesLabel(player.gamesRated, lang)}
                      </p>
                      <p className="mt-0.5 truncate text-[0.65rem] font-semibold muted">
                        {player.inRoom ? (
                          <span className="inline-flex items-center gap-1"><Spade size={11} className="text-[var(--accent)]" /> {t(`At table ${player.inRoom}`, `Przy stole ${player.inRoom}`)}</span>
                        ) : player.inPrivateRoom ? (
                          t('At a private table', 'Przy prywatnym stole')
                        ) : player.online ? (
                          t('Online and free to play', 'Online i wolny do gry')
                        ) : (
                          t('Offline', 'Offline')
                        )}
                      </p>
                    </div>
                    {canInvite && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm shrink-0"
                        onClick={() => void invite(player)}
                        disabled={busy === player.id}
                      >
                        {busy === player.id ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
                        {t('Invite', 'Zaproś')}
                      </button>
                    )}
                    {inMyRoom && <span className="chip accent shrink-0">{t('At your table', 'Przy Twoim stole')}</span>}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <aside className="space-y-4">
          <section className="panel p-4">
            <p className="section-label">{t('No private circles', 'Bez prywatnych kręgów')}</p>
            <p className="mt-2 text-[0.76rem] leading-relaxed muted">
              {t(
                'There are no friend lists or friend requests. Ratings, usernames, and presence are public so anyone can find a game.',
                'Nie ma list znajomych ani zaproszeń do znajomych. Rankingi, nazwy użytkowników i status online są publiczne, aby każdy mógł znaleźć grę.'
              )}
            </p>
          </section>

          {room ? (
            <section className="panel p-4">
              <p className="section-label">{t('Your table', 'Twój stół')}</p>
              <p className="mt-1 text-[0.84rem] font-extrabold">{room.name}</p>
              <p className="text-[0.68rem] faint">{t('Code', 'Kod')}: <span className="font-mono font-bold tracking-widest text-[var(--ink)]">{room.code}</span></p>
              <p className="mt-2 text-[0.72rem] leading-relaxed muted">
                {t('Invite any online player with the button in the list. They can join in one tap.', 'Zaproś dowolnego gracza online przyciskiem na liście. Dołączy jednym dotknięciem.')}
              </p>
              <Link to={`/room/${room.code}`} className="btn btn-secondary btn-sm mt-3 w-full">
                {t('Back to your table', 'Wróć do swojego stołu')} <ArrowRight size={13} />
              </Link>
            </section>
          ) : (
            <section className="panel p-4">
              <p className="section-label">{t('Want to invite?', 'Chcesz zaprosić?')}</p>
              <p className="mt-2 text-[0.76rem] leading-relaxed muted">
                {t('Open a table first, then invite anyone who is online straight from this directory.', 'Najpierw otwórz stół, a potem zaproś z tego katalogu dowolną osobę online.')}
              </p>
              <Link to="/rooms" className="btn btn-primary btn-sm mt-3 w-full">
                <Trophy size={13} /> {t('Find a table', 'Znajdź stół')}
              </Link>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
