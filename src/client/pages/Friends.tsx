import { useEffect, useMemo, useState } from 'react';
import { Check, Loader2, UserPlus, UserRoundPlus, Users, X } from 'lucide-react';
import type { FriendEntry } from '../../shared/protocol';
import { useApp } from '../store';
import { useLang } from '../i18n';
import { Avatar } from '../components/Avatar';
import { cn } from '../lib';

export function FriendsPage() {
  const profile = useApp((state) => state.profile);
  const token = useApp((state) => state.token);
  const room = useApp((state) => state.room);
  const liveFriends = useApp((state) => state.friends);
  const setAuthDialog = useApp((state) => state.setAuthDialog);
  const inviteFriend = useApp((state) => state.inviteFriend);
  const notify = useApp((state) => state.notify);
  const { t } = useLang();
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const headers = useMemo(() => ({
    'content-type': 'application/json',
    ...(token ? { authorization: `Bearer ${token}` } : {})
  }), [token]);

  const load = async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const response = await fetch('/api/friends', { headers });
      const data = (await response.json()) as { friends?: FriendEntry[]; error?: string };
      if (!response.ok) throw new Error(data.error ?? t('Could not load friends.', 'Nie udało się wczytać znajomych.'));
      setFriends(data.friends ?? []);
    } catch (error) {
      notify(error instanceof Error ? error.message : t('Could not load friends.', 'Nie udało się wczytać znajomych.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const merged = friends.map((friend) => {
    const live = liveFriends.find((entry) => entry.id === friend.id);
    return { ...friend, online: live?.online ?? friend.online, inRoom: live?.inRoom ?? friend.inRoom };
  });
  const accepted = merged.filter((friend) => friend.status !== 'pending');
  const incoming = merged.filter((friend) => friend.status === 'pending' && friend.incoming);
  const outgoing = merged.filter((friend) => friend.status === 'pending' && !friend.incoming);

  const addFriend = async () => {
    if (!username.trim()) return;
    setBusy('add');
    try {
      const response = await fetch('/api/friends/request', {
        method: 'POST',
        headers,
        body: JSON.stringify({ username: username.trim().replace(/^@/, '') })
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? t('Could not send the request.', 'Nie udało się wysłać zaproszenia.'));
      notify(t('Friend request sent.', 'Zaproszenie do znajomych wysłane.'), 'success');
      setUsername('');
      await load();
    } catch (error) {
      notify(error instanceof Error ? error.message : t('Could not send the request.', 'Nie udało się wysłać zaproszenia.'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const respond = async (friendshipId: string, accept: boolean) => {
    setBusy(friendshipId);
    try {
      const response = await fetch('/api/friends/respond', {
        method: 'POST',
        headers,
        body: JSON.stringify({ friendshipId, accept })
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? t('Could not update the request.', 'Nie udało się zaktualizować zaproszenia.'));
      notify(accept ? t('Friend added.', 'Dodano znajomego.') : t('Request declined.', 'Zaproszenie odrzucone.'), 'success');
      await load();
    } catch (error) {
      notify(error instanceof Error ? error.message : t('Could not update the request.', 'Nie udało się zaktualizować zaproszenia.'), 'error');
    } finally {
      setBusy(null);
    }
  };

  if (!profile) {
    return (
      <div className="pt-6 md:pt-10">
        <div className="panel mx-auto max-w-2xl p-8 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]"><Users size={22} /></span>
          <h1 className="display-md mt-4">{t('Bridge is better with company.', 'Brydż jest lepszy w towarzystwie.')}</h1>
          <p className="mx-auto mt-2 max-w-md text-[0.85rem] leading-relaxed muted">
            {t(
              'Friends, presence, and invitations need an optional account. Guest tables still work perfectly — you can also share a room code without signing in.',
              'Znajomi, status online i zaproszenia wymagają opcjonalnego konta. Stoły gościa nadal działają bez zarzutu — możesz też udostępnić kod stołu bez logowania.'
            )}
          </p>
          <button type="button" className="btn btn-primary mt-4" onClick={() => setAuthDialog('signin')}>{t('Sign in or create an account', 'Zaloguj się lub załóż konto')}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-6 md:pt-10">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="section-label">{t('Your circle', 'Twoje grono')}</p>
          <h1 className="display-lg mt-1">{t('Friends at the table.', 'Znajomi przy stole.')}</h1>
          <p className="mt-2 max-w-xl text-[0.86rem] muted">
            {t(
              'Add people by username. Presence updates live while you are both online, and invitations arrive as a tap-to-join card.',
              'Dodawaj osoby po nazwie użytkownika. Status online aktualizuje się na żywo, a zaproszenia przychodzą jako karta do dołączenia jednym dotknięciem.'
            )}
          </p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <UserRoundPlus size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--faint)]" />
            <input
              className="input has-icon"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder={t('Username', 'Nazwa użytkownika')}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void addFriend();
              }}
            />
          </div>
          <button type="button" className="btn btn-primary shrink-0" onClick={() => void addFriend()} disabled={busy === 'add' || !username.trim()}>
            {busy === 'add' ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />}
            {t('Add', 'Dodaj')}
          </button>
        </div>
      </div>

      {incoming.length > 0 && (
        <section className="panel mt-5 p-4">
          <p className="section-label">{t('Requests for you', 'Zaproszenia do Ciebie')}</p>
          <div className="mt-2 space-y-2">
            {incoming.map((friend) => (
              <div key={friend.friendshipId} className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface-3)] p-2.5">
                <Avatar name={friend.displayName} seed={friend.id} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.8rem] font-extrabold">{friend.displayName}</p>
                  <p className="text-[0.62rem] faint">@{friend.username}</p>
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => friend.friendshipId && void respond(friend.friendshipId, true)} disabled={busy === friend.friendshipId}>
                  <Check size={14} /> {t('Accept', 'Akceptuj')}
                </button>
                <button type="button" className="icon-btn !h-8 !w-8" onClick={() => friend.friendshipId && void respond(friend.friendshipId, false)} disabled={busy === friend.friendshipId} aria-label={t('Decline', 'Odrzuć')}>
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_20rem]">
        <section className="panel p-4">
          <div className="flex items-center justify-between">
            <p className="section-label">{t('Friends', 'Znajomi')} · {accepted.length}</p>
            <span className="inline-flex items-center gap-1 text-[0.64rem] font-bold faint"><span className="badge-dot online" /> {accepted.filter((friend) => friend.online).length} {t('online', 'online')}</span>
          </div>
          {loading ? (
            <div className="empty-state"><Loader2 size={20} className="animate-spin" /></div>
          ) : accepted.length === 0 ? (
            <div className="empty-state">
              <Users size={28} />
              <p className="font-extrabold text-[var(--ink)]">{t('No friends yet.', 'Nie masz jeszcze znajomych.')}</p>
              <p className="max-w-xs text-[0.75rem]">{t('Add someone by username above, or share a table code from the lobby.', 'Dodaj kogoś po nazwie użytkownika powyżej albo udostępnij kod stołu z poczekalni.')}</p>
            </div>
          ) : (
            <div className="mt-2 space-y-1">
              {accepted.map((friend) => (
                <div key={friend.id} className="flex items-center gap-2.5 rounded-xl px-1.5 py-2 transition hover:bg-[var(--surface-3)]">
                  <Avatar name={friend.displayName} seed={friend.id} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-[0.8rem] font-extrabold">{friend.displayName}</p>
                      <span className={cn('badge-dot', friend.online && 'online')} />
                    </div>
                    <p className="truncate text-[0.62rem] faint">
                      @{friend.username} · {friend.rating} Elo
                      {friend.online ? friend.inRoom ? ` · ${t(`at ${friend.inRoom}`, `przy stole ${friend.inRoom}`)}` : ` · ${t('online', 'online')}` : ` · ${t('offline', 'offline')}`}
                    </p>
                  </div>
                  {room && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void inviteFriend(friend.id, room.code)}
                      disabled={!friend.online}
                    >
                      {t('Invite', 'Zaproś')}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <aside className="space-y-4">
          <section className="panel p-4">
            <p className="section-label">{t('Sent requests', 'Wysłane zaproszenia')}</p>
            {outgoing.length === 0 ? (
              <p className="mt-2 text-[0.74rem] muted">{t('No pending invitations.', 'Brak oczekujących zaproszeń.')}</p>
            ) : (
              <div className="mt-2 space-y-2">
                {outgoing.map((friend) => (
                  <div key={friend.friendshipId} className="flex items-center gap-2">
                    <Avatar name={friend.displayName} seed={friend.id} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[0.74rem] font-extrabold">{friend.displayName}</p>
                      <p className="text-[0.6rem] faint">@{friend.username} · {t('pending', 'oczekuje')}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
          <div className="wj-note">
            <strong className="text-[var(--ink)]">{t('Presence is live.', 'Status jest na żywo.')}</strong>{' '}
            {t('When a friend opens a table, their name shows the room code. Invite them in one tap from this page.', 'Gdy znajomy otworzy stół, przy jego nazwie pojawi się kod stołu. Zaproś go jednym dotknięciem z tej strony.')}
          </div>
        </aside>
      </div>
    </div>
  );
}
