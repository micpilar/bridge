import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, Plus, Search, Spade, Users } from 'lucide-react';
import { useApp } from '../store';
import { useLang } from '../i18n';
import { CreateRoomModal } from '../components/CreateRoomModal';
import { RoomRow } from '../components/RoomRow';
import { cn } from '../lib';

export function RoomsPage() {
  const rooms = useApp((state) => state.rooms);
  const room = useApp((state) => state.room);
  const joinRoom = useApp((state) => state.joinRoom);
  const { t } = useLang();
  const [createOpen, setCreateOpen] = useState(false);
  const [code, setCode] = useState('');
  const [spectator, setSpectator] = useState(false);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'all' | 'lobby' | 'playing'>('all');
  const navigate = useNavigate();

  const filtered = useMemo(
    () =>
      rooms.filter((entry) => {
        if (tab === 'lobby' && entry.status !== 'lobby') return false;
        if (tab === 'playing' && entry.status !== 'playing') return false;
        if (query && !`${entry.name} ${entry.code} ${entry.hostName}`.toLowerCase().includes(query.toLowerCase())) return false;
        return true;
      }),
    [rooms, tab, query]
  );

  const join = async () => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    const ok = await joinRoom(clean, spectator);
    if (ok) navigate(`/room/${clean}`);
  };

  return (
    <div className="pt-6 md:pt-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="section-label">{t('The lobby', 'Poczekalnia')}</p>
          <h1 className="display-lg mt-1">{t('Find a table, or set your own.', 'Znajdź stół albo rozstaw własny.')}</h1>
          <p className="mt-2 max-w-xl text-[0.86rem] muted">
            {t(
              'Public tables are open to everyone. Private ones need a six-letter code. Spectators can watch any live match.',
              'Publiczne stoły są otwarte dla wszystkich. Prywatne wymagają sześcioliterowego kodu. Widzowie mogą oglądać każdy trwający mecz.'
            )}
          </p>
        </div>
        <button type="button" className="btn btn-primary btn-lg shrink-0" onClick={() => setCreateOpen(true)}>
          <Plus size={17} />
          {t('Open a table', 'Otwórz stół')}
        </button>
      </div>

      {room && (
        <button
          type="button"
          onClick={() => navigate(`/room/${room.code}`)}
          className="mt-5 flex w-full items-center gap-3 rounded-2xl border border-[color-mix(in_srgb,var(--accent)_35%,transparent)] bg-[var(--accent-soft)] px-4 py-3 text-left"
        >
          <Spade size={18} className="text-[var(--accent)]" />
          <div className="min-w-0 flex-1">
            <p className="text-[0.8rem] font-extrabold">{t('You already have a table open', 'Masz już otwarty stół')}</p>
            <p className="truncate text-[0.68rem] muted">{room.name} · {room.code}</p>
          </div>
          <ArrowRight size={16} className="text-[var(--accent)]" />
        </button>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_20rem]">
        <section className="panel p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="segmented">
              {(['all', 'lobby', 'playing'] as const).map((value) => (
                <button key={value} type="button" className={cn(tab === value && 'active')} onClick={() => setTab(value)}>
                  {value === 'all' ? t('All', 'Wszystkie') : value === 'lobby' ? t('Waiting', 'Czekają') : t('Live', 'W grze')}
                </button>
              ))}
            </div>
            <div className="relative sm:w-56">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--faint)]" />
              <input className="input !py-2 pl-8 text-[0.8rem]" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('Search tables', 'Szukaj stołów')} />
            </div>
          </div>

          <div className="mt-3 space-y-2">
            {filtered.length === 0 ? (
              <div className="empty-state">
                <Users size={30} />
                <p className="text-[0.85rem] font-extrabold text-[var(--ink)]">{t('No tables match.', 'Brak pasujących stołów.')}</p>
                <p className="max-w-xs text-[0.75rem]">{t('Try another filter, or open a fresh table and let the bots keep you company.', 'Zmień filtr albo otwórz nowy stół i pozwól botom dotrzymać towarzystwa.')}</p>
                <button type="button" className="btn btn-primary btn-sm mt-1" onClick={() => setCreateOpen(true)}>
                  {t('Open a table', 'Otwórz stół')}
                </button>
              </div>
            ) : (
              filtered.map((entry) => <RoomRow key={entry.code} room={entry} />)
            )}
          </div>
        </section>

        <aside className="space-y-4">
          <section className="panel p-4">
            <p className="section-label">{t('Join with a code', 'Dołącz z kodem')}</p>
            <div className="mt-2 flex gap-2">
              <input
                className="input font-mono font-bold uppercase tracking-[0.18em]"
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase().slice(0, 8))}
                placeholder={t('Code', 'Kod')}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void join();
                }}
              />
              <button type="button" className="btn btn-primary shrink-0" onClick={() => void join()} disabled={!code.trim()}>
                {t('Enter', 'Dołącz')}
              </button>
            </div>
            <label className="mt-2 flex items-center gap-2 text-[0.7rem] font-semibold muted">
              <input type="checkbox" checked={spectator} onChange={(event) => setSpectator(event.target.checked)} className="accent-[var(--accent)]" />
              <Eye size={13} /> {t('Watch instead of play', 'Oglądaj zamiast grać')}
            </label>
          </section>

          <section className="panel p-4">
            <p className="section-label">{t('Quick start', 'Szybki start')}</p>
            <p className="mt-2 text-[0.76rem] leading-relaxed muted">
              {t(
                'A solo table is a real server room with three bots. You can pause, reconnect, or share the room code and let another player replace a bot later.',
                'Stół z botami to prawdziwy stół na serwerze z trzema botami. Możesz przerwać, połączyć się ponownie lub udostępnić kod i później zastąpić bota innym graczem.'
              )}
            </p>
          </section>

          <div className="wj-note">
            <strong className="text-[var(--ink)]">{t('Private means private.', 'Prywatny znaczy prywatny.')}</strong>{' '}
            {t('A private table never appears in this list. Share its six-letter code or invite any online player directly.', 'Prywatny stół nigdy nie pojawia się na tej liście. Udostępnij jego sześcioliterowy kod lub zaproś bezpośrednio dowolnego gracza online.')}
          </div>
        </aside>
      </div>

      <CreateRoomModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
