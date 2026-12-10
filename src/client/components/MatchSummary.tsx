import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, Crown, Flag, ListOrdered, RotateCcw, Trophy } from 'lucide-react';
import type { RoomView } from '../../shared/protocol';
import { useApp } from '../store';
import { useLang } from '../i18n';
import { Avatar } from './Avatar';
import { callLabel, contractLabel, cn, scoringLabel, sideLabel } from '../lib';

export function MatchSummary({ room }: { room: RoomView }) {
  const navigate = useNavigate();
  const rematch = useApp((state) => state.rematch);
  const leaveRoom = useApp((state) => state.leaveRoom);
  const [openBoard, setOpenBoard] = useState<number | null>(null);
  const { t, lang } = useLang();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);
  const isHost = room.hostKey === room.selfKey;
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
                      {result ? `${result.tricksTaken} ${t('tricks', 'lew')} · ${made ? t('made', 'wygrany') : t('down', 'obłożony')}` : t('Not played', 'Nierozegrane')}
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
