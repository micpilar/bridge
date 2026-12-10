import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bot, DoorOpen, Globe2, Loader2, Lock, Sparkles, Users } from 'lucide-react';
import type { BotLevel, ScoringMode, Seat } from '../../engine/types';
import type { SeatKind } from '../../shared/protocol';
import { SEATS } from '../../engine/types';
import { useApp } from '../store';
import { useLang } from '../i18n';
import { botLevelLabel, cn, scoringLabel } from '../lib';
import { Modal } from './Overlay';
import { Avatar } from './Avatar';

interface SeatChoice {
  kind: SeatKind;
}

const defaultSeats: Record<Seat, SeatChoice> = {
  N: { kind: 'human' },
  E: { kind: 'bot' },
  S: { kind: 'bot' },
  W: { kind: 'bot' }
};

const DEFAULTS_KEY = 'bridge.defaults';
const LEGACY_DEFAULTS_KEY = 'aurora.defaults';

function loadDefaults(): { scoring: ScoringMode; botLevel: BotLevel } {
  try {
    const parsed = JSON.parse(localStorage.getItem(DEFAULTS_KEY) ?? localStorage.getItem(LEGACY_DEFAULTS_KEY) ?? '{}') as { scoring?: ScoringMode; botLevel?: BotLevel };
    return {
      scoring: parsed.scoring === 'rubber' || parsed.scoring === 'single' ? parsed.scoring : 'chicago',
      botLevel: parsed.botLevel === 'friendly' || parsed.botLevel === 'expert' ? parsed.botLevel : 'club'
    };
  } catch {
    return { scoring: 'chicago', botLevel: 'club' };
  }
}

export function CreateRoomModal({
  open,
  onClose,
  solo = false
}: {
  open: boolean;
  onClose: () => void;
  solo?: boolean;
}) {
  const navigate = useNavigate();
  const createRoom = useApp((state) => state.createRoom);
  const displayName = useApp((state) => state.displayName);
  const { t, lang } = useLang();
  const defaults = loadDefaults();
  const [name, setName] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'private'>(solo ? 'private' : 'public');
  const [scoring, setScoring] = useState<ScoringMode>(defaults.scoring);
  const [level, setLevel] = useState<BotLevel>(defaults.botLevel);
  const [seats, setSeats] = useState<Record<Seat, SeatChoice>>(defaultSeats);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(solo ? (lang === 'pl' ? `${displayName} kontra boty` : `${displayName} vs bots`) : (lang === 'pl' ? `Stół gracza ${displayName}` : `${displayName}’s table`));
    setVisibility(solo ? 'private' : 'public');
    setScoring(defaults.scoring);
    setLevel(defaults.botLevel);
    setSeats(defaultSeats);
    setBusy(false);
  }, [open, solo, displayName, lang]);

  const submit = async () => {
    setBusy(true);
    localStorage.setItem(DEFAULTS_KEY, JSON.stringify({ scoring, botLevel: level }));
    const seatKinds = {} as Record<Seat, SeatKind>;
    for (const seat of SEATS) seatKinds[seat] = seats[seat].kind;
    const code = await createRoom({
      name: name.trim() || (solo ? (lang === 'pl' ? `${displayName} kontra boty` : `${displayName} vs bots`) : (lang === 'pl' ? `Stół gracza ${displayName}` : `${displayName}’s table`)),
      visibility,
      scoringMode: scoring,
      botLevel: level,
      seats: seatKinds,
      solo
    });
    setBusy(false);
    if (code) {
      onClose();
      navigate(`/room/${code}`);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide={!solo}
      title={solo ? t('Sit down with three bots', 'Zasiądź do stołu z trzema botami') : t('Open a new table', 'Otwórz nowy stół')}
      subtitle={
        solo
          ? t('A full Chicago or rubber match against the bots. Change the pace any time.', 'Pełny mecz Chicago lub rober z botami. Tempo możesz zmienić w każdej chwili.')
          : t('Invite any player, fill seats with bots, or leave a place open for someone new.', 'Zaproś dowolnego gracza, uzupełnij miejsca botami albo zostaw wolne dla kogoś nowego.')
      }
    >
      <div className="space-y-4">
        {!solo && (
          <div className="grid gap-4 sm:grid-cols-[1.2fr_0.8fr]">
            <label className="field">
              <span className="field-label">{t('Table name', 'Nazwa stołu')}</span>
              <input className="input" value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
            </label>
            <div className="field">
              <span className="field-label">{t('Visibility', 'Widoczność')}</span>
              <div className="segmented segmented-equal w-full">
                <button type="button" className={cn('flex-1', visibility === 'public' && 'active')} onClick={() => setVisibility('public')}>
                  <Globe2 size={13} className="mr-1 inline" /> {t('Public', 'Publiczny')}
                </button>
                <button type="button" className={cn('flex-1', visibility === 'private' && 'active')} onClick={() => setVisibility('private')}>
                  <Lock size={13} className="mr-1 inline" /> {t('Private', 'Prywatny')}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="field">
            <span className="field-label">{t('Scoring', 'Punktacja')}</span>
            <div className="segmented segmented-equal w-full">
              {(['chicago', 'rubber', 'single'] as ScoringMode[]).map((mode) => (
                <button key={mode} type="button" className={cn('flex-1', scoring === mode && 'active')} onClick={() => setScoring(mode)}>
                  {scoringLabel(mode, lang)}
                </button>
              ))}
            </div>
            <p className="text-[0.68rem] faint">
              {scoring === 'chicago'
                ? t('Four deals, vulnerability rotates. The classic pick-up game.', 'Cztery rozdania, zmienne założenia. Klasyczna gra na cztery rozdania.')
                : scoring === 'rubber'
                  ? t('Play until one side wins two games. Partscore points carry over.', 'Gra do dwóch wygranych gier; częściówki przechodzą na kolejne rozdanie.')
                  : t('One deal, one result. Quick and casual.', 'Jedno rozdanie, jeden wynik. Szybko i na luzie.')}
            </p>
          </div>
          <div className="field">
            <span className="field-label">{t('Bot strength', 'Poziom botów')}</span>
            <div className="segmented segmented-equal w-full">
              {(['friendly', 'club', 'expert'] as BotLevel[]).map((botLevel) => (
                <button key={botLevel} type="button" className={cn('flex-1', level === botLevel && 'active')} onClick={() => setLevel(botLevel)}>
                  {botLevelLabel(botLevel, lang)}
                </button>
              ))}
            </div>
            <p className="text-[0.68rem] faint">
              {level === 'friendly'
                ? t('Relaxed play with gentle mistakes and full hints.', 'Spokojna gra z drobnymi błędami i pełnymi podpowiedziami.')
                : level === 'club'
                  ? t('Solid bidding and card play. A fair match.', 'Solidna licytacja i rozgrywka. Wyrównany mecz.')
                  : t('Sharper card play with simulation and tighter defence.', 'Ostrzejsza rozgrywka z symulacją i dokładniejszą obroną.')}
            </p>
          </div>
        </div>

        {!solo && (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="field-label">{t('Seats', 'Miejsca')}</span>
              <span className="text-[0.68rem] faint">{t('You take North. Set the other three seats.', 'Ty siadasz na N. Ustaw pozostałe trzy miejsca.')}</span>
            </div>
            <div className="seat-grid">
              {SEATS.map((seat) => {
                const isHost = seat === 'N';
                const choice = seats[seat];
                return (
                  <div key={seat} className={cn('seat-card', isHost && 'you')}>
                    <span className="seat-letter">{seat}</span>
                    <div className="flex items-center gap-2">
                      <Avatar name={isHost ? displayName : choice.kind === 'bot' ? 'Bot' : 'Open'} seed={seat} size="sm" bot={choice.kind === 'bot'} />
                      <div className="min-w-0">
                        <p className="truncate text-[0.78rem] font-extrabold">
                          {isHost ? displayName : choice.kind === 'bot' ? t('Bot', 'Bot') : choice.kind === 'human' ? t('Open for a human', 'Wolne dla gracza') : t('Empty seat', 'Puste miejsce')}
                        </p>
                        <p className="text-[0.64rem] faint">
                          {isHost ? t('Host · you', 'Gospodarz · Ty') : choice.kind === 'bot' ? botLevelLabel(level, lang) : choice.kind === 'human' ? t('Can be claimed in the lobby', 'Do zajęcia w poczekalni') : t('Must be filled before start', 'Trzeba wypełnić przed startem')}
                        </p>
                      </div>
                    </div>
                    {!isHost && (
                      <div className="segmented mt-1 w-full">
                        {(['human', 'bot', 'empty'] as SeatKind[]).map((kind) => (
                          <button
                            key={kind}
                            type="button"
                            className={cn('flex-1 !px-1', choice.kind === kind && 'active')}
                            onClick={() => setSeats((current) => ({ ...current, [seat]: { kind } }))}
                          >
                            {kind === 'human' ? <Users size={12} /> : kind === 'bot' ? <Bot size={12} /> : <DoorOpen size={12} />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {solo && (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-3)] p-3">
            <div className="lobby-seat-preview">
              <div className="mini-seat"><Avatar name={displayName} seed={displayName} size="sm" /> {displayName} · N</div>
              <div className="mini-seat"><Avatar name="Bot" seed="e" size="sm" bot /> Bot · E</div>
              <div className="mini-seat"><Avatar name="Bot" seed="s" size="sm" bot /> Polaris · S</div>
              <div className="mini-seat"><Avatar name="Bot" seed="w" size="sm" bot /> Vega · W</div>
            </div>
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t('Cancel', 'Anuluj')}
          </button>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={busy}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
            {solo ? t('Deal the first board', 'Rozdaj pierwsze rozdanie') : t('Open the table', 'Otwórz stół')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
