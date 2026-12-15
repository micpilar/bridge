import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  Copy,
  DoorOpen,
  Link2,
  Loader2,
  Lock,
  Play,
  Share2,
  Sparkles,
  UserPlus,
  Users,
  Bot
} from 'lucide-react';
import type { RoomView, SeatConfig } from '../../shared/protocol';
import type { Seat } from '../../engine/types';
import type { SeatKind } from '../../shared/protocol';
import { SEATS } from '../../engine/types';
import { useApp } from '../store';
import { useLang } from '../i18n';
import { Avatar } from './Avatar';
import { ChatPanel } from './ChatPanel';
import { cn, botLevelLabel, copyText, makeShareLink, scoringLabel, viewerIsHost } from '../lib';

function SeatBubble({
  seat,
  config,
  isYou,
  isDealer,
  onTake
}: {
  seat: Seat;
  config: SeatConfig;
  isYou: boolean;
  isDealer: boolean;
  onTake?: () => void;
}) {
  const { t, lang } = useLang();
  const occupied = config.kind === 'human' && Boolean(config.name);
  return (
    <div className="flex w-24 flex-col items-center gap-1 text-center">
      <div className="relative">
        {config.kind === 'empty' ? (
          <div className="grid h-12 w-12 place-items-center rounded-full border border-dashed border-[rgba(244,255,249,0.35)] bg-[rgba(4,26,21,0.3)] text-[rgba(244,255,249,0.6)]" aria-label={t('Empty seat', 'Puste miejsce')}>
            <DoorOpen size={17} />
          </div>
        ) : config.kind === 'bot' ? (
          <Avatar name={config.name ?? 'Bot'} seed={seat} bot size="md" className="h-12 w-12 ring-2 ring-[rgba(244,255,249,0.22)]" />
        ) : occupied ? (
          <Avatar name={config.name ?? 'Player'} seed={config.name ?? seat} size="md" className="h-12 w-12 ring-2 ring-[rgba(244,255,249,0.22)]" />
        ) : (
          <button type="button" onClick={onTake} className="grid h-12 w-12 place-items-center rounded-full border border-dashed border-[rgba(244,255,249,0.35)] bg-[rgba(4,26,21,0.3)] text-[rgba(244,255,249,0.6)]" aria-label={t('Take seat', 'Zajmij miejsce')}>
            <UserPlus size={17} />
          </button>
        )}
        <span className="absolute -bottom-1 -right-1 rounded-full bg-[rgba(4,26,21,0.85)] px-1.5 py-0.5 text-[0.5rem] font-black text-[#f4fff9]">{seat}</span>
      </div>
      <span className="max-w-full truncate text-[0.68rem] font-extrabold text-[#f3fbf6]">
        {config.kind === 'empty' || !config.name ? t('Open', 'Wolne') : config.name}
      </span>
      <span className="text-[0.54rem] font-bold uppercase tracking-wider text-[rgba(243,251,246,0.55)]">
        {isYou ? t('You', 'Ty') : config.kind === 'bot' ? (lang === 'pl' ? `Bot ${botLevelLabel(config.level ?? 'club', lang).toLowerCase()}` : `${botLevelLabel(config.level ?? 'club', lang)} bot`) : config.kind === 'human' && !config.name ? t('Seat open', 'Miejsce wolne') : isDealer ? t('Dealer', 'Rozdający') : ''}
      </span>
    </div>
  );
}

function SeatEditor({
  seat,
  config,
  isHost,
  isYou,
  onConfigure,
  onTake
}: {
  seat: Seat;
  config: SeatConfig;
  isHost: boolean;
  isYou: boolean;
  onConfigure: (kind: SeatKind, level?: 'friendly' | 'club' | 'expert') => void;
  onTake: () => void;
}) {
  const { t, lang } = useLang();
  const botLevel = config.level ?? 'club';
  return (
    <div className={cn('seat-card', isYou && 'you', config.kind === 'bot' && 'bot')}>
      <span className="seat-letter">{seat}</span>
      <div className="flex items-center gap-2">
        {config.kind === 'bot' ? (
          <Avatar name={config.name ?? 'Bot'} seed={seat} bot size="sm" />
        ) : (
          <Avatar name={config.name || seat} seed={config.name || seat} size="sm" />
        )}
        <div className="min-w-0">
          <p className="truncate text-[0.78rem] font-extrabold">
            {config.kind === 'empty'
              ? t('Empty seat', 'Puste miejsce')
              : config.kind === 'human' && !config.name
                ? t('Open for a human', 'Wolne dla gracza')
                : config.name}
          </p>
          <p className="text-[0.62rem] faint">
            {isYou
              ? isHost ? t('Host · you', 'Gospodarz · Ty') : t('You', 'Ty')
              : config.kind === 'bot'
                ? `${botLevelLabel(botLevel, lang)} ${t('bot', 'bot')}`
                : config.kind === 'human'
                  ? config.name ? (config.connected ? t('Connected', 'Połączony') : t('Reconnecting', 'Ponownie się łączy')) : t('Waiting for a player', 'Czeka na gracza')
                  : t('Choose a player or bot', 'Wybierz gracza lub bota')}
          </p>
        </div>
      </div>
      {isHost && !isYou ? (
        <div className="space-y-1.5">
          <div className="segmented w-full">
            {(['human', 'bot', 'empty'] as SeatKind[]).map((kind) => (
              <button
                key={kind}
                type="button"
                className={cn('flex-1 !px-1.5', config.kind === kind && 'active')}
                onClick={() => onConfigure(kind)}
                title={kind === 'human' ? t('Human', 'Gracz') : kind === 'bot' ? t('Bot', 'Bot') : t('Empty', 'Puste')}
              >
                {kind === 'human' ? <Users size={12} /> : kind === 'bot' ? <Bot size={12} /> : <DoorOpen size={12} />}
                <span className="ml-1 hidden text-[0.6rem] sm:inline">{kind === 'human' ? t('Human', 'Gracz') : kind === 'bot' ? t('Bot', 'Bot') : t('Empty', 'Puste')}</span>
              </button>
            ))}
          </div>
          {config.kind === 'bot' && (
            <select
              className="select !py-1 !text-[0.68rem]"
              value={botLevel}
              onChange={(event) => onConfigure('bot', event.target.value as 'friendly' | 'club' | 'expert')}
              aria-label={t('Bot level', 'Poziom bota')}
            >
              <option value="friendly">{t('Friendly', 'Towarzyski')}</option>
              <option value="club">{t('Club', 'Klubowy')}</option>
              <option value="expert">{t('Expert', 'Ekspert')}</option>
            </select>
          )}
        </div>
      ) : config.kind === 'human' && !config.name && !isYou ? (
        <button type="button" className="btn btn-secondary btn-sm w-full" onClick={onTake}>
          <UserPlus size={13} /> {t('Take this seat', 'Zajmij to miejsce')}
        </button>
      ) : null}
    </div>
  );
}

export function LobbyRoom({ room }: { room: RoomView }) {
  const navigate = useNavigate();
  const takeSeat = useApp((state) => state.takeSeat);
  const configureSeat = useApp((state) => state.configureSeat);
  const startRoom = useApp((state) => state.startRoom);
  const leaveRoom = useApp((state) => state.leaveRoom);
  const players = useApp((state) => state.players);
  const profile = useApp((state) => state.profile);
  const invitePlayer = useApp((state) => state.invitePlayer);
  const notify = useApp((state) => state.notify);
  const { t, lang } = useLang();
  const [starting, setStarting] = useState(false);
  const isHost = viewerIsHost(room);
  const hostSeat = SEATS.find((seat) => room.seats[seat].isHost) ?? 'N';
  const seatedCount = SEATS.filter((seat) => Boolean(room.seats[seat].name)).length;
  const humanOpen = SEATS.some((seat) => room.seats[seat].kind === 'human' && !room.seats[seat].name);
  const emptySeat = SEATS.some((seat) => room.seats[seat].kind === 'empty');
  const canStart = !humanOpen && !emptySeat;
  const onlinePlayers = players.filter((player) => player.online && player.id !== profile?.id && player.inRoom !== room.code);

  const copyLink = async () => {
    const link = makeShareLink(room.code);
    if (await copyText(link)) {
      notify(t('Invite link copied.', 'Link zaproszenia skopiowany.'), 'success');
    } else {
      notify(link);
    }
  };

  const copyCode = async () => {
    if (await copyText(room.code)) {
      notify(t('Room code copied.', 'Kod stołu skopiowany.'), 'success');
    } else {
      notify(room.code);
    }
  };

  const share = async () => {
    const link = makeShareLink(room.code);
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Bridge', text: t(`Join my table ${room.code}`, `Dołącz do mojego stołu ${room.code}`), url: link });
      } catch (error) {
        // Cancelling the share sheet must not fall through to the clipboard.
        if (error instanceof DOMException && error.name === 'AbortError') return;
        await copyLink();
      }
      return;
    }
    await copyLink();
  };

  const start = async () => {
    setStarting(true);
    await startRoom();
    setStarting(false);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        <section className="table-shell">
          <div className="table-inner !p-4 md:!p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[0.6rem] font-black uppercase tracking-[0.2em] text-[rgba(243,251,246,0.55)]">{t('Waiting room', 'Poczekalnia')}</p>
                <h1 className="font-display text-[1.35rem] font-semibold text-[#f3fbf6]">{room.name}</h1>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <span className="chip !border-[rgba(244,255,249,0.2)] !bg-[rgba(4,26,21,0.35)] !text-[#d9eee4]">
                  {room.visibility === 'private' ? <Lock size={10} /> : <Share2 size={10} />} {room.visibility === 'private' ? t('Private', 'Prywatny') : t('Public', 'Publiczny')}
                </span>
                <span className="chip !border-[rgba(244,255,249,0.2)] !bg-[rgba(4,26,21,0.35)] !text-[#d9eee4]">{scoringLabel(room.scoringMode, lang)}</span>
              </div>
            </div>

            <div className="relative mx-auto mt-3 aspect-[4/3] max-h-[22rem] w-full max-w-[27rem]">
              <div className="absolute inset-[15%] rounded-[50%] border border-[rgba(244,240,214,0.22)] bg-[radial-gradient(circle_at_50%_35%,rgba(255,255,255,0.09),rgba(3,28,22,0.2))] shadow-[inset_0_16px_40px_rgba(0,0,0,0.22)]" />
              <div className="absolute left-1/2 top-0 -translate-x-1/2">
                <SeatBubble seat="N" config={room.seats.N} isYou={room.yourSeat === 'N'} isDealer={false} onTake={() => void takeSeat('N')} />
              </div>
              <div className="absolute left-0 top-1/2 -translate-y-1/2">
                <SeatBubble seat="W" config={room.seats.W} isYou={room.yourSeat === 'W'} isDealer={false} onTake={() => void takeSeat('W')} />
              </div>
              <div className="absolute right-0 top-1/2 -translate-y-1/2">
                <SeatBubble seat="E" config={room.seats.E} isYou={room.yourSeat === 'E'} isDealer={false} onTake={() => void takeSeat('E')} />
              </div>
              <div className="absolute bottom-0 left-1/2 -translate-x-1/2">
                <SeatBubble seat="S" config={room.seats.S} isYou={room.yourSeat === 'S'} isDealer={false} onTake={() => void takeSeat('S')} />
              </div>
              <div className="absolute left-1/2 top-1/2 w-[88%] -translate-x-1/2 -translate-y-1/2 text-center">
                <p className="text-[0.58rem] font-black uppercase tracking-[0.22em] text-[rgba(243,251,246,0.5)]">{t('Table code', 'Kod stołu')}</p>
                <button
                  type="button"
                  className="room-code mt-1 !text-[#f7e7bd]"
                  onClick={() => void copyCode()}
                  title={t('Copy code', 'Kopiuj kod')}
                >
                  {room.code}
                </button>
                <div className="mt-1.5 flex justify-center gap-1">
                  <button type="button" className="chip !border-[rgba(244,255,249,0.2)] !bg-[rgba(4,26,21,0.4)] !text-[#d9eee4]" onClick={copyLink}>
                    <Link2 size={11} /> {t('Copy link', 'Kopiuj link')}
                  </button>
                  <button type="button" className="chip !border-[rgba(244,255,249,0.2)] !bg-[rgba(4,26,21,0.4)] !text-[#d9eee4]" onClick={() => void share()}>
                    <Share2 size={11} /> {t('Share', 'Udostępnij')}
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[0.62rem] font-bold text-[rgba(243,251,246,0.6)]">
              <span className="inline-flex items-center gap-1"><span className="badge-dot online" /> {seatedCount}/4 {t('seated', 'przy stole')}</span>
              <span>{room.spectators} {t('spectators', 'widzów')}</span>
              <span>{t('Host', 'Gospodarz')}: {room.hostName}</span>
            </div>
          </div>
        </section>

        <section className="panel p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="section-label">{t('Fill the seats', 'Wypełnij miejsca')}</p>
              <h2 className="display-md mt-0.5">{t('Humans, bots, or both', 'Ludzie, boty albo jedno i drugie')}</h2>
            </div>
            <span className={cn('chip', canStart ? 'accent' : 'gold')}>{canStart ? t('Ready', 'Gotowe') : humanOpen ? t('Open seats', 'Wolne miejsca') : t('Empty seats', 'Puste miejsca')}</span>
          </div>
          <div className="seat-grid mt-3">
            {SEATS.map((seat) => (
              <SeatEditor
                key={seat}
                seat={seat}
                config={room.seats[seat]}
                isHost={isHost}
                isYou={room.yourSeat === seat}
                onConfigure={(kind, level) => void configureSeat(seat, kind, level)}
                onTake={() => void takeSeat(seat)}
              />
            ))}
          </div>
          <div className="mt-3 flex flex-col gap-2 border-t border-[var(--line)] pt-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[0.68rem] leading-relaxed faint">
              {isHost
                ? canStart
                  ? t('Every seat is ready. Deal when you are.', 'Wszystkie miejsca gotowe. Rozdaj, kiedy chcesz.')
                  : t('Fill or replace every empty seat before dealing.', 'Wypełnij lub zastąp każde puste miejsce przed rozdaniem.')
                : t('The host starts the match. You can claim any open human seat.', 'Gospodarz rozpoczyna mecz. Możesz zająć każde wolne miejsce dla gracza.')}
            </p>
            {isHost ? (
              <button type="button" className="btn btn-primary shrink-0" disabled={!canStart || starting} onClick={() => void start()}>
                {starting ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}
                {t('Deal the first board', 'Rozdaj pierwsze rozdanie')}
              </button>
            ) : (
              <span className="chip"><Sparkles size={11} /> {t('Waiting for the host', 'Czekamy na gospodarza')}</span>
            )}
          </div>
        </section>

        <div className="flex items-center justify-between gap-2 text-[0.7rem]">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              leaveRoom();
              navigate('/rooms');
            }}
          >
            {t('Leave table', 'Opuść stół')}
          </button>
          <span className="inline-flex items-center gap-1 faint"><Check size={12} /> {t('Reconnects keep your seat in a match', 'Ponowne połączenie zachowuje miejsce w meczu')}</span>
        </div>
      </div>

      <aside className="panel flex h-[30rem] flex-col overflow-hidden lg:h-auto">
        <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
          <div>
            <p className="text-[0.78rem] font-extrabold">{t('Table chat', 'Czat stołu')}</p>
            <p className="text-[0.62rem] faint">{t('Visible to seated players and spectators', 'Widoczny dla graczy i widzów')}</p>
          </div>
          <span className="chip"><Users size={11} /> {room.spectators}</span>
        </div>
        <ChatPanel room={room} className="min-h-0 flex-1" />
        {profile && onlinePlayers.length > 0 && (
          <div className="border-t border-[var(--line)] p-3">
            <p className="section-label mb-2">{t('Invite online players', 'Zaproś graczy online')}</p>
            <div className="flex flex-wrap gap-1.5">
              {onlinePlayers.slice(0, 4).map((player) => (
                <button
                  key={player.id}
                  type="button"
                  className="chip hover:border-[var(--accent)]"
                  onClick={() => void invitePlayer(player.id, room.code)}
                >
                  <Avatar name={player.displayName} seed={player.avatarSeed} size="sm" className="!h-5 !w-5 !text-[0.55rem]" />
                  {player.displayName}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="border-t border-[var(--line)] px-3 py-2 text-[0.62rem] faint">
          <button type="button" className="inline-flex items-center gap-1 font-extrabold text-[var(--accent)]" onClick={copyLink}>
            <Copy size={11} /> {t('Copy invite link', 'Kopiuj link zaproszenia')}
          </button>
        </div>
      </aside>
    </div>
  );
}
