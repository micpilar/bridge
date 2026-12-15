import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Crown,
  Flag,
  Lightbulb,
  ListOrdered,
  Loader2,
  RotateCcw,
  Trophy
} from 'lucide-react';
import type { Card, Seat } from '../../engine/types';
import { RANK_NAMES, SEATS, SUIT_SYMBOLS } from '../../engine/types';
import type { BoardSummary, RoomView } from '../../shared/protocol';
import type {
  AnalysisSeatCounts,
  MatchAnalysis,
  PlayAnalysisItem
} from '../../shared/analysis';
import { useApp } from '../store';
import { useLang } from '../i18n';
import { Avatar } from './Avatar';
import { callLabel, contractLabel, cn, scoringLabel, sideLabel, viewerIsHost } from '../lib';

function playedCardLabel(card: Card): string {
  return `${RANK_NAMES[card.rank]}${SUIT_SYMBOLS[card.suit]}`;
}

function cardTone(card: Card): string {
  return card.suit === 'H' || card.suit === 'D' ? 'text-[var(--card-red)]' : '';
}

function tricksWord(count: number, lang: 'en' | 'pl'): string {
  if (lang === 'en') return count === 1 ? 'trick' : 'tricks';
  if (count === 1) return 'lewa';
  if (count >= 2 && count <= 4) return 'lewy';
  return 'lew';
}

function AnalysisRow({
  item,
  room,
  lang,
  t
}: {
  item: PlayAnalysisItem;
  room: RoomView;
  lang: 'en' | 'pl';
  t: (en: string, pl: string) => string;
}) {
  const name = room.seats[item.seat].name ?? item.seat;
  const blunder = item.verdict === 'blunder';
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-[var(--line)] px-3 py-2 first:border-t-0 sm:px-4">
      <span className="grid h-6 min-w-6 place-items-center rounded-md bg-[var(--surface-3)] px-1 text-[0.58rem] font-black text-[var(--faint)]">
        {item.trick}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[0.72rem] font-extrabold">
          <span className="text-[var(--accent)]">{item.seat}</span> · {name}
        </p>
        <p className="text-[0.62rem] faint">
          {t('Played', 'Zagrano')}{' '}
          <span className={cn('font-extrabold', cardTone(item.card))}>{playedCardLabel(item.card)}</span>
          {' · '}
          {t('Best', 'Najlepsza')}{' '}
          <span className={cn('font-extrabold', cardTone(item.bestCard))}>{playedCardLabel(item.bestCard)}</span>
        </p>
        <p className="mt-1 flex items-start gap-1.5 text-[0.62rem] leading-relaxed muted">
          <Lightbulb size={11} className="mt-0.5 shrink-0 text-[var(--accent)]" />
          <span>
            <span className="font-extrabold text-[var(--accent)]">{t('Why', 'Dlaczego')}:</span>{' '}
            {lang === 'pl' ? item.reason.pl : item.reason.en}
          </span>
        </p>
      </div>
      <span className={cn('chip !py-0.5 !text-[0.56rem]', blunder ? 'border-[color-mix(in_srgb,var(--danger)_45%,transparent)] bg-[var(--danger-soft)] text-[var(--danger)]' : 'border-[color-mix(in_srgb,var(--gold)_45%,transparent)] text-[var(--gold)]')}>
        {blunder ? t('Blunder', 'Rażący błąd') : t('Mistake', 'Błąd')}
      </span>
      <span className="shrink-0 text-[0.6rem] font-extrabold text-[var(--danger)]">
        −{item.tricksLost} {tricksWord(item.tricksLost, lang)}
      </span>
    </div>
  );
}

function AnalysisStat({ label, value, danger = false }: { label: string; value: number; danger?: boolean }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-3)] px-3 py-2">
      <p className={cn('font-display text-[1.35rem] font-semibold leading-none', danger && value > 0 && 'text-[var(--danger)]')}>{value}</p>
      <p className="mt-1 text-[0.56rem] font-black uppercase tracking-wider faint">{label}</p>
    </div>
  );
}

/**
 * The double-dummy review is deliberately heavier than a normal render, so it
 * runs in a worker. Room broadcasts rebuild the boards array even when the
 * finished match has not changed; the serialized key prevents a re-run for
 * presence or chat updates.
 */
function useMatchAnalysis(boards: BoardSummary[]): {
  analysis: MatchAnalysis | null;
  loading: boolean;
  failed: boolean;
} {
  const boardsKey = useMemo(() => JSON.stringify(boards), [boards]);
  const [result, setResult] = useState<{ key: string; analysis: MatchAnalysis } | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let worker: Worker | null = null;
    setLoading(true);
    setFailed(false);

    const finish = (response: { key: string; analysis?: MatchAnalysis }) => {
      if (cancelled || response.key !== boardsKey) return;
      setLoading(false);
      if (response.analysis) {
        setResult({ key: boardsKey, analysis: response.analysis });
      } else {
        setFailed(true);
      }
    };

    try {
      worker = new Worker(new URL('../analysis.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<{ key: string; analysis?: MatchAnalysis; error?: string }>) => {
        finish(event.data);
      };
      worker.onerror = () => {
        if (!cancelled) {
          setLoading(false);
          setFailed(true);
        }
      };
      worker.postMessage({ key: boardsKey, boards });
    } catch {
      setLoading(false);
      setFailed(true);
    }

    return () => {
      cancelled = true;
      worker?.terminate();
    };
  }, [boardsKey]);

  return {
    analysis: result?.key === boardsKey ? result.analysis : null,
    loading: !failed && (!result || result.key !== boardsKey || loading),
    failed
  };
}

function MatchAnalysisPanel({ room }: { room: RoomView }) {
  const { t, lang } = useLang();
  const [scope, setScope] = useState<Seat | 'all'>('all');
  const boards = room.game?.boards ?? [];
  const { analysis, loading, failed } = useMatchAnalysis(boards);

  if (!analysis) {
    return (
      <section className="panel mt-4 overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <BarChart3 size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[0.86rem] font-extrabold">{t('Match analysis', 'Analiza meczu')}</p>
            <p className="mt-0.5 text-[0.66rem] faint">
              {loading
                ? t('Double-dummy review in progress…', 'Trwa analiza z otwartymi kartami…')
                : failed
                  ? t('Analysis unavailable on this device.', 'Analiza niedostępna na tym urządzeniu.')
                  : t('Analysis unavailable.', 'Analiza niedostępna.')}
            </p>
          </div>
          {loading && <Loader2 size={17} className="animate-spin text-[var(--accent)]" />}
        </div>
      </section>
    );
  }

  const counts: AnalysisSeatCounts = scope === 'all'
    ? SEATS.reduce(
        (total, seat) => {
          const next = analysis.seats[seat];
          return {
            blunders: total.blunders + next.blunders,
            mistakes: total.mistakes + next.mistakes,
            tricksLost: total.tricksLost + next.tricksLost,
            cardsReviewed: total.cardsReviewed + next.cardsReviewed
          };
        },
        { blunders: 0, mistakes: 0, tricksLost: 0, cardsReviewed: 0 }
      )
    : analysis.seats[scope];
  const visibleBoards = analysis.boards
    .map((board) => ({
      ...board,
      items: scope === 'all' ? board.items : board.items.filter((item) => item.seat === scope)
    }))
    .filter((board) => board.items.length > 0);
  const flagged = counts.blunders + counts.mistakes;

  return (
    <section className="panel mt-4 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--line)] px-4 py-3.5">
        <div className="flex items-start gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <BarChart3 size={17} />
          </span>
          <div>
            <p className="text-[0.86rem] font-extrabold">{t('Match analysis', 'Analiza meczu')}</p>
            <p className="mt-0.5 max-w-2xl text-[0.66rem] leading-relaxed faint">
              {t(
                'A card-by-card review of the deal. Every card played with a real choice is checked with a double-dummy solver; forced cards are skipped, and only choices that cost a trick are listed.',
                'Przegląd rozgrywki karta po karcie. Każda karta zagrana przy realnym wyborze jest sprawdzana solverem z otwartymi kartami; karty wymuszone są pomijane, a wymieniamy tylko wybory, które kosztowały lewę.'
              )}
            </p>
          </div>
        </div>
        <span className="chip !py-1 !text-[0.6rem]">
          <CheckCircle2 size={12} /> {analysis.cardsReviewed} {t('cards reviewed', 'kart sprawdzonych')}
        </span>
      </div>

      <div className="border-b border-[var(--line)] px-4 py-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('Analysis player', 'Gracz w analizie')}>
          <button
            type="button"
            className={cn('chip !py-1.5', scope === 'all' && 'accent')}
            onClick={() => setScope('all')}
            aria-pressed={scope === 'all'}
          >
            {t('All players', 'Wszyscy gracze')}
            <span className="ml-1 text-[0.55rem] font-black opacity-70">
              {SEATS.reduce((total, seat) => total + analysis.seats[seat].blunders + analysis.seats[seat].mistakes, 0)}
            </span>
          </button>
          {SEATS.map((seat) => {
            const name = room.seats[seat].name ?? seat;
            const seatCounts = analysis.seats[seat];
            const seatFlagged = seatCounts.blunders + seatCounts.mistakes;
            return (
              <button
                key={seat}
                type="button"
                className={cn('chip !py-1.5', scope === seat && 'accent')}
                onClick={() => setScope(seat)}
                aria-pressed={scope === seat}
              >
                <span className="font-black">{seat}</span>
                <span className="max-w-[6.5rem] truncate">{name}</span>
                <span className={cn('text-[0.55rem] font-black', seatFlagged > 0 ? 'text-[var(--danger)]' : 'opacity-60')}>
                  {seatFlagged}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <AnalysisStat label={t('Blunders', 'Rażące błędy')} value={counts.blunders} danger />
          <AnalysisStat label={t('Mistakes', 'Błędy')} value={counts.mistakes} danger />
          <AnalysisStat label={t('Tricks lost', 'Stracone lewy')} value={counts.tricksLost} danger />
        </div>
      </div>

      {visibleBoards.length === 0 ? (
        <div className="flex items-center gap-2.5 px-4 py-5 text-[0.76rem] muted">
          <CheckCircle2 size={18} className="shrink-0 text-[var(--accent)]" />
          {t(
            flagged === 0
              ? 'No clear card-play mistakes found. Nicely played.'
              : 'No clear mistakes from this player in the reviewed cards.',
            flagged === 0
              ? 'Nie znaleziono wyraźnych błędów w rozgrywce. Dobra gra.'
              : 'Brak wyraźnych błędów tego gracza w sprawdzonych kartach.'
          )}
        </div>
      ) : (
        <div className="divide-y divide-[var(--line)]">
          {visibleBoards.map((board) => (
            <div key={board.boardIndex}>
              <div className="flex items-center justify-between gap-3 bg-[var(--surface-3)] px-4 py-2">
                <p className="text-[0.64rem] font-black uppercase tracking-wider text-[var(--faint)]">
                  {t('Board', 'Rozdanie')} {board.boardNumber}
                </p>
                <p className="text-[0.64rem] font-extrabold muted">{contractLabel(board.contract, lang)}</p>
              </div>
              {board.items.map((item, index) => (
                <AnalysisRow key={`${item.boardIndex}-${item.trick}-${item.seat}-${index}`} item={item} room={room} lang={lang} t={t} />
              ))}
            </div>
          ))}
        </div>
      )}

      <div className="flex items-start gap-1.5 border-t border-[var(--line)] px-4 py-2.5 text-[0.58rem] faint">
        <AlertTriangle size={12} className="mt-0.5 shrink-0" />
        {t(
          'The review solves the remaining cards with the DDS double-dummy engine. Equivalent touching cards have the same value and are never flagged against each other.',
          'Analiza rozwiązuje pozostałe karty silnikiem double-dummy DDS. Karty stykające się mają tę samą wartość i nigdy nie są oznaczane przeciwko sobie.'
        )}
      </div>
    </section>
  );
}

export function MatchSummary({ room }: { room: RoomView }) {
  const navigate = useNavigate();
  const rematch = useApp((state) => state.rematch);
  const leaveRoom = useApp((state) => state.leaveRoom);
  const [openBoard, setOpenBoard] = useState<number | null>(null);
  const { t, lang } = useLang();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);
  const isHost = viewerIsHost(room);
  const game = room.game;
  if (!game) return null;
  const winner = game.winner;
  const boards = game.boards ?? [];

  return (
    <div className="game-screen">
      <section className="hero-panel overflow-hidden p-5 md:p-8">
        <div className="relative">
          <span className="eyebrow"><Trophy size={12} /> {t('Match complete', 'Mecz zakończony')}</span>
          <h1 className="display-lg mt-3">
            {winner === 'NS' || winner === 'EW'
              ? `${sideLabel(winner, lang)} ${t('take the table.', 'wygrywają mecz.')}`
              : t('A dead heat.', 'Remis.')}
          </h1>
          <p className="mt-2 text-[0.82rem] muted">
            {scoringLabel(game.mode, lang)} · {game.boardsPlayed} {t('boards played', 'rozdań rozegranych')}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:max-w-lg">
            {(['NS', 'EW'] as const).map((side) => (
              <div key={side} className={cn('rounded-2xl border p-4', winner === side ? 'border-[color-mix(in_srgb,var(--gold)_50%,transparent)] bg-[color-mix(in_srgb,var(--gold)_10%,transparent)]' : 'border-[var(--line)] bg-[var(--surface)]')}>
                <div className="flex items-center justify-between">
                  <span className="text-[0.7rem] font-extrabold uppercase tracking-wider muted">{sideLabel(side, lang)}</span>
                  {winner === side && <Crown size={16} className="text-[var(--gold)]" />}
                </div>
                <p className="mt-2 font-display text-[2.4rem] font-semibold leading-none">{game.scores[side]}</p>
                <p className="mt-1 text-[0.65rem] faint">{t('games', 'gry')}: {game.games[side]} · {t('partscores', 'częściówki')}: {game.legs[side]}</p>
              </div>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {isHost ? (
              <button type="button" className="btn btn-primary" onClick={rematch}>
                <RotateCcw size={16} /> {t('Rematch at this table', 'Rewanż przy tym stole')}
              </button>
            ) : (
              <span className="chip gold"><RotateCcw size={12} /> {t('Waiting for the host to start a rematch', 'Czekamy, aż gospodarz rozpocznie rewanż')}</span>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                leaveRoom();
                navigate('/rooms');
              }}
            >
              <Flag size={15} /> {t('Leave table', 'Opuść stół')}
            </button>
          </div>
        </div>
      </section>

      <MatchAnalysisPanel room={room} />

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_19rem]">
        <section className="panel overflow-hidden">
          <div className="border-b border-[var(--line)] px-4 py-3">
            <p className="section-label">{t('Board by board', 'Rozdanie po rozdaniu')}</p>
          </div>
          {boards.map((board) => {
            const result = board.result;
            const made = result?.made ?? false;
            const open = openBoard === board.index;
            return (
              <div key={board.index} className="border-b border-[var(--line)] last:border-0">
                <div className="flex items-center gap-3 px-4 py-3">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--surface-3)] text-[0.68rem] font-black">{board.boardNumber}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[0.78rem] font-extrabold">{contractLabel(board.contract, lang)}</p>
                    <p className="text-[0.64rem] faint">
                      {result ? `${result.tricksTaken} ${tricksWord(result.tricksTaken, lang)} · ${made ? t('made', 'wygrany') : t('down', 'obłożony')}` : t('Not played', 'Nierozegrane')}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className={cn('font-display text-[1.05rem] font-semibold', result && (result.score >= 0 ? 'text-[var(--accent)]' : 'text-[var(--danger)]'))}>
                      {result ? (result.score > 0 ? `+${result.score}` : result.score) : '—'}
                    </p>
                    <p className="text-[0.58rem] faint">{board.status === 'scored' ? t('scored', 'rozliczone') : ''}</p>
                  </div>
                  {board.auction.length > 0 && (
                    <button
                      type="button"
                      className="text-[var(--faint)] transition hover:text-[var(--ink)]"
                      onClick={() => setOpenBoard(open ? null : board.index)}
                      aria-label={t('Full auction', 'Pełna licytacja')}
                    >
                      <ChevronDown size={16} className={cn('transition-transform', open && 'rotate-180')} />
                    </button>
                  )}
                </div>
                {open && board.auction.length > 0 && (
                  <div className="px-4 pb-3">
                    <div className="mb-1 flex items-center gap-1.5 text-[0.6rem] font-extrabold uppercase tracking-wider faint">
                      <ListOrdered size={12} /> {t('Full auction', 'Pełna licytacja')} · {t('Dealer', 'Rozdający')} {board.dealer}
                    </div>
                    <div className="auction-history">
                      {board.auction.map((entry, index) => (
                        <span
                          key={`${entry.seat}-${index}`}
                          className={cn(
                            'inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--surface-3)] px-1.5 py-0.5 text-[0.67rem] font-extrabold leading-none',
                            entry.call.type === 'pass' && 'opacity-55',
                            entry.alert && 'border-[color-mix(in_srgb,var(--gold)_55%,transparent)] bg-[color-mix(in_srgb,var(--gold)_8%,transparent)]'
                          )}
                          title={lang === 'pl' ? entry.explanationPl ?? entry.explanation : entry.explanation}
                        >
                          <span className="text-[0.52rem] font-black text-[var(--faint)]">{entry.seat}</span>
                          {callLabel(entry.call, lang)}
                          {entry.alert && <span className="text-[var(--gold)]">!</span>}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </section>

        <aside className="space-y-3">
          <section className="panel p-4">
            <p className="section-label">{t('The table', 'Stół')}</p>
            <div className="mt-2 space-y-2">
              {(['N', 'E', 'S', 'W'] as const).map((seat) => {
                const config = room.seats[seat];
                return (
                  <div key={seat} className="flex items-center gap-2">
                    <Avatar name={config.name ?? seat} seed={seat} size="sm" bot={config.kind === 'bot'} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[0.72rem] font-extrabold">{config.name ?? t('Open', 'Wolne')}</p>
                      <p className="text-[0.6rem] faint">{seat} · {config.kind === 'bot' ? t('bot', 'bot') : t('human', 'gracz')}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
          <div className="wj-note">
            {t(
              'Rated Elo changes are recorded when four signed-in humans finish a Chicago or rubber match. Bot matches are always casual.',
              'Zmiany rankingu Elo są zapisywane, gdy czterech zalogowanych graczy kończy mecz Chicago lub rober. Mecze z botami są zawsze towarzyskie.'
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
