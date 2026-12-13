import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Copy,
  Eye,
  Globe2,
  HeartHandshake,
  Smartphone,
  Sparkles,
  Spade,
  Users,
  Zap
} from 'lucide-react';
import { useApp } from '../store';
import { useLang } from '../i18n';
import { Avatar } from '../components/Avatar';
import { CreateRoomModal } from '../components/CreateRoomModal';
import { RoomRow } from '../components/RoomRow';
import { CountdownLine } from '../components/Timer';
import { cn, scoringLabel } from '../lib';

const tips = [
  {
    en: 'After partner opens 1NT, 2♦ shows hearts. Responder completes the transfer before thinking about game.',
    pl: 'Po otwarciu 1BA przez partnera 2♦ pokazuje kiery. Odpowiadający najpierw dopełnia teksas, a dopiero potem myśli o końcówce.'
  },
  {
    en: 'A Sputnik double after their 1♠ overcall shows exactly four hearts — it does not promise extra strength.',
    pl: 'Kontra Sputnik po ich wejściu 1♠ pokazuje dokładnie cztery kiery — nie obiecuje nadwyżki.'
  },
  {
    en: 'With 18–22 points, WJ Mini opens the Polish 1♣. Partner’s 1♦ is negative; every other response is natural and positive.',
    pl: 'Z 18–22 PC WJ Mini otwiera 1♣ (polski trefl). 1♦ partnera to negat; każda inna odpowiedź jest naturalna i pozytywna.'
  },
  {
    en: 'When a sequence is outside the WJ Mini chart, the coach offers the descriptive calls it knows and always allows pass; it does not invent a convention.',
    pl: 'Gdy sekwencja wykracza poza tabelę WJ Mini, trener proponuje znane mu odzywki opisowe i zawsze dopuszcza pas; nie wymyśla konwencji.'
  }
];

export function HomePage() {
  const navigate = useNavigate();
  const rooms = useApp((state) => state.rooms);
  const room = useApp((state) => state.room);
  const profile = useApp((state) => state.profile);
  const players = useApp((state) => state.players);
  const joinRoom = useApp((state) => state.joinRoom);
  const notify = useApp((state) => state.notify);
  const { t, lang } = useLang();
  const [soloOpen, setSoloOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [code, setCode] = useState('');
  const [spectator, setSpectator] = useState(false);
  const [joining, setJoining] = useState(false);
  // Choose one tip per visit instead of re-rolling on every store update.
  const [tip] = useState(() => tips[Math.floor(Math.random() * tips.length)]!);

  const publicRooms = rooms.filter((entry) => entry.visibility === 'public').slice(0, 4);
  const onlinePlayers = players.filter((player) => player.online && player.id !== profile?.id).slice(0, 4);
  const humans = rooms.reduce((sum, entry) => sum + entry.players, 0);

  const join = async () => {
    if (!code.trim()) return;
    setJoining(true);
    const ok = await joinRoom(code, spectator);
    setJoining(false);
    if (ok) navigate(`/room/${code.trim().toUpperCase()}`);
  };

  return (
    <div className="pt-5 md:pt-9">
      {room && (
        <Link
          to={`/room/${room.code}`}
          className="mb-4 flex items-center gap-3 rounded-2xl border border-[color-mix(in_srgb,var(--accent)_35%,transparent)] bg-[var(--accent-soft)] px-4 py-3 transition hover:brightness-105"
        >
          <span className="grid h-9 w-9 place-items-center rounded-full bg-[var(--accent)] text-[#04130f]">
            <Spade size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[0.82rem] font-extrabold">
              {room.status === 'lobby'
                ? t('Your table is waiting', 'Twój stół czeka')
                : room.status === 'playing'
                  ? t('Return to the table', 'Wróć do stołu')
                  : t('Your completed match', 'Twój zakończony mecz')}
            </p>
            <p className="truncate text-[0.7rem] muted">
              {room.name} · {room.code} · {scoringLabel(room.scoringMode, lang)}
            </p>
          </div>
          <ArrowRight size={17} className="text-[var(--accent)]" />
        </Link>
      )}

      <section className="hero-panel p-5 md:p-8">
        <div className="max-w-3xl">
          <span className="eyebrow">
            <Sparkles size={12} />
            WJ Mini · Chicago · {t('3 bots', '3 boty')}
          </span>
          <h1 className="display-xl mt-4">{t('Bridge.', 'Brydż.')}</h1>
          <p className="mt-4 max-w-xl text-[0.94rem] leading-relaxed muted">
            {t(
              'A complete contract bridge table that fits in your pocket. Play polished WJ Mini against the bots, or open a table and invite any player. Every bid and every card comes with a reason.',
              'Kompletny stół brydżowy, który mieści się w kieszeni. Graj dopracowanym WJ Mini przeciw botom albo otwórz stół i zaproś dowolnego gracza. Każda odzywka i każda karta ma swoje uzasadnienie.'
            )}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => setSoloOpen(true)}>
              <Spade size={18} />
              {t('Play solo', 'Graj z botami')}
            </button>
            <button type="button" className="btn btn-secondary btn-lg" onClick={() => setCreateOpen(true)}>
              <Users size={17} />
              {t('Open a table', 'Otwórz stół')}
            </button>
            <Link to="/tutorial" className="btn btn-ghost btn-lg">
              <BookOpen size={17} />
              {t('How to play', 'Jak grać')}
            </Link>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.7rem] font-bold faint">
            <span className="inline-flex items-center gap-1.5"><Zap size={13} className="text-[var(--gold)]" /> {t('No download', 'Bez instalacji')}</span>
            <span className="inline-flex items-center gap-1.5"><Globe2 size={13} className="text-[var(--accent)]" /> EN / PL</span>
            <span className="inline-flex items-center gap-1.5"><Smartphone size={13} /> {t('Mobile first', 'Na telefon')}</span>
            <span className="inline-flex items-center gap-1.5"><HeartHandshake size={13} /> {t('Guest friendly', 'Gra bez konta')}</span>
          </div>
        </div>
      </section>

      <div className="mt-5 grid gap-4 md:mt-6 md:grid-cols-[1.35fr_0.65fr]">
        <section className="panel p-4 md:p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="section-label">{t('Live tables', 'Stoły na żywo')}</p>
              <h2 className="display-md mt-1">{t('Pull up a chair', 'Zajmij miejsce przy stole')}</h2>
            </div>
            <Link to="/rooms" className="btn btn-secondary btn-sm">
              {t('All tables', 'Wszystkie stoły')} <ArrowRight size={14} />
            </Link>
          </div>
          <div className="mt-4 space-y-2">
            {publicRooms.length === 0 ? (
              <div className="empty-state">
                <Spade size={30} className="text-[var(--faint)]" />
                <p className="text-[0.85rem] font-extrabold text-[var(--ink)]">{t('The room is quiet — for now.', 'Na razie panuje tu cisza.')}</p>
                <p className="max-w-xs text-[0.76rem]">{t('Open a public table, or fill one with bots and start in seconds.', 'Otwórz publiczny stół albo wypełnij go botami i zacznij w kilka sekund.')}</p>
                <button type="button" className="btn btn-primary btn-sm mt-1" onClick={() => setCreateOpen(true)}>
                  {t('Open a table', 'Otwórz stół')}
                </button>
              </div>
            ) : (
              publicRooms.map((entry) => <RoomRow key={entry.code} room={entry} />)
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-3 text-[0.67rem] faint">
            <span className="inline-flex items-center gap-1"><span className="badge-dot online" /> {rooms.length} {t('tables', 'stołów')}</span>
            <span>·</span>
            <span>{humans} {t('players seated', 'graczy przy stołach')}</span>
            <span>·</span>
            <span>{t('Spectators welcome', 'Widzowie mile widziani')}</span>
          </div>
        </section>

        <aside className="flex flex-col gap-4">
          <section className="panel p-4">
            <p className="section-label">{t('Have a code?', 'Masz kod?')}</p>
            <div className="mt-2 flex gap-2">
              <input
                className="input font-mono !text-[0.95rem] font-bold uppercase tracking-[0.18em]"
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase().slice(0, 8))}
                placeholder={t('CODE', 'KOD')}
                aria-label={t('Room code', 'Kod stołu')}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void join();
                }}
              />
              <button type="button" className="btn btn-primary shrink-0" onClick={() => void join()} disabled={joining || !code.trim()}>
                {t('Join', 'Dołącz')}
              </button>
            </div>
            <label className="mt-2 flex items-center gap-2 text-[0.7rem] font-semibold muted">
              <input type="checkbox" checked={spectator} onChange={(event) => setSpectator(event.target.checked)} className="accent-[var(--accent)]" />
              <Eye size={13} /> {t('Join as a spectator', 'Wejdź jako widz')}
            </label>
          </section>

          <section className="panel p-4">
            <div className="flex items-center justify-between">
              <p className="section-label">{t('Players online', 'Gracze online')}</p>
              <Link to="/players" className="text-[0.68rem] font-extrabold text-[var(--accent)]">{t('See all', 'Zobacz wszystkich')}</Link>
            </div>
            {onlinePlayers.length > 0 ? (
              <div className="mt-2 space-y-2">
                {onlinePlayers.map((player) => (
                  <div key={player.id} className="flex items-center gap-2">
                    <Avatar name={player.displayName} seed={player.avatarSeed} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[0.76rem] font-extrabold">{player.displayName}</p>
                      <p className="text-[0.62rem] faint">
                        {player.inRoom
                          ? t(`At table ${player.inRoom}`, `Przy stole ${player.inRoom}`)
                          : player.inPrivateRoom
                            ? t('At a private table', 'Przy prywatnym stole')
                            : t('In the lobby', 'W poczekalni')}
                      </p>
                    </div>
                    <span className="badge-dot online" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-2 text-[0.75rem] muted">
                <p>{t('No players online right now. Open a public table and they will see it here.', 'Nikt nie jest teraz online. Otwórz publiczny stół, a gracze zobaczą go tutaj.')}</p>
                {!profile && (
                  <button type="button" className="btn btn-secondary btn-sm mt-2" onClick={() => useApp.getState().setAuthDialog('signin')}>
                    {t('Sign in to invite players', 'Zaloguj się, aby zapraszać graczy')}
                  </button>
                )}
              </div>
            )}
          </section>

          <section className="relative overflow-hidden rounded-2xl border border-[color-mix(in_srgb,var(--gold)_35%,transparent)] bg-[color-mix(in_srgb,var(--gold)_8%,var(--surface))] p-4">
            <div className="absolute -right-8 -top-8 h-24 w-24 rounded-full bg-[var(--gold)] opacity-10 blur-2xl" />
            <p className="section-label !text-[var(--gold)]">{t('WJ Mini tip', 'Wskazówka WJ Mini')}</p>
            <p className="mt-2 text-[0.79rem] leading-relaxed text-[var(--ink)]">{t(tip.en, tip.pl)}</p>
            <Link to="/tutorial" className="mt-2 inline-flex items-center gap-1 text-[0.7rem] font-extrabold text-[var(--gold)]">
              {t('Open the tutorial', 'Otwórz samouczek')} <ArrowRight size={12} />
            </Link>
          </section>
        </aside>
      </div>

      <section className="mt-5 grid gap-3 sm:grid-cols-3">
        {[
          {
            icon: BookOpen,
            title: t('Bidding that explains itself', 'Licytacja, która się tłumaczy'),
            body: t('Full WJ Mini, alerts on every conventional call, and a coach hint when the choice is close.', 'Pełne WJ Mini, alerty przy każdej konwencji i podpowiedź trenera, gdy wybór nie jest oczywisty.'),
            tone: 'text-[var(--accent)] bg-[var(--accent-soft)]'
          },
          {
            icon: Users,
            title: t('A table for every group', 'Stół dla każdej ekipy'),
            body: t('One human and three bots, two humans and two bots, or a full room with spectators and chat.', 'Jeden gracz i trzy boty, dwóch graczy i dwa boty albo pełny stół z widzami i czatem.'),
            tone: 'text-[var(--gold)] bg-[color-mix(in_srgb,var(--gold)_12%,transparent)]'
          },
          {
            icon: Smartphone,
            title: t('Built for one thumb', 'Zbudowane pod jeden palec'),
            body: t('Large cards, a bidding box that never hides the table, and a layout that rotates to your seat.', 'Duże karty, pudełko licytacyjne, które nie zasłania stołu, i układ obracający się do Twojego miejsca.'),
            tone: 'text-[#8d7bea] bg-[rgba(141,123,234,0.12)]'
          }
        ].map((feature) => (
          <div key={feature.title} className="panel p-4">
            <span className={cn('grid h-9 w-9 place-items-center rounded-xl', feature.tone)}>
              <feature.icon size={17} />
            </span>
            <h3 className="mt-3 text-[0.92rem] font-extrabold">{feature.title}</h3>
            <p className="mt-1 text-[0.76rem] leading-relaxed muted">{feature.body}</p>
          </div>
        ))}
      </section>

      <footer className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-[var(--line)] py-6 text-[0.68rem] faint sm:flex-row">
        <span>© {new Date().getFullYear()} Bridge · {t('WJ Mini by Sławomir Maciejewski', 'WJ Mini autorstwa Sławomira Maciejewskiego')} · {t('Built with OpenCode using DeepSeek V4.1 Flash Free', 'Zbudowane w OpenCode przy użyciu modelu DeepSeek V4.1 Flash Free')}</span>
        <div className="flex items-center gap-4">
          <Link to="/tutorial" className="hover:text-[var(--ink)]">{t('Tutorial', 'Samouczek')}</Link>
          <Link to="/settings" className="hover:text-[var(--ink)]">{t('Settings', 'Ustawienia')}</Link>
          <span className="inline-flex items-center gap-1"><Copy size={11} /> {t('Share a table code', 'Podziel się kodem stołu')}</span>
        </div>
      </footer>

      <CreateRoomModal open={soloOpen} onClose={() => setSoloOpen(false)} solo />
      <CreateRoomModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
