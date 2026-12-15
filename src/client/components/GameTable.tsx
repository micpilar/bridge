import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronRight,
  Copy,
  Eye,
  Flag,
  Hand,
  Lightbulb,
  Link2,
  ListOrdered,
  Loader2,
  Menu,
  MessageCircle,
  Settings,
  Sparkles,
  Trophy,
  Undo2,
  X
} from 'lucide-react';
import type { AuctionCall, Card, Call, Seat } from '../../engine/types';
import { SEATS, STRAINS, SUIT_SYMBOLS } from '../../engine/types';
import { currentBidder, lastBid, lastBidder, legalCalls } from '../../engine/auction';
import { hcp, sideOf } from '../../engine/cards';
import type { RoomView, SeatConfig } from '../../shared/protocol';
import { useApp } from '../store';
import { useLang } from '../i18n';
import { localizeError } from '../errors';
import {
  botLevelLabel,
  callLabel,
  cardKey,
  cn,
  contractLabel,
  copyText,
  countLabel,
  isVulnerableFor,
  scoringLabel,
  seatPosition,
  sideLabel,
  sortCards,
  strainLabel,
  viewerIsHost,
  vulnerabilityLabel
} from '../lib';
import { Avatar } from './Avatar';
import { CardBacks, PlayingCard } from './PlayingCard';
import { ChatPanel } from './ChatPanel';
import { CountdownLine } from './Timer';
import { Drawer, Modal } from './Overlay';
import { useTheme } from '../theme';

function RoleChip({ role }: { role?: string }) {
  if (!role) return null;
  return <span className="role-chip rounded bg-[rgba(255,255,255,0.12)] px-1.5 py-0.5 text-[0.52rem] font-black uppercase tracking-wider">{role}</span>;
}

function SeatPod({
  seat,
  config,
  active,
  role,
  handCount,
  dealer,
  vulnerable,
  align = 'left',
  spectator,
  won,
  lastCall
}: {
  seat: Seat;
  config: SeatConfig;
  active: boolean;
  role?: string;
  handCount: number;
  dealer?: boolean;
  vulnerable?: boolean;
  align?: 'left' | 'center' | 'right';
  spectator?: boolean;
  won?: boolean;
  lastCall?: Call | null;
}) {
  const { t, lang } = useLang();
  const bot = config.kind === 'bot';
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', align === 'center' ? 'items-center' : align === 'right' ? 'items-end' : 'items-start')}>
      <div className={cn('seat-pod', active && 'turn', won && 'won', spectator && 'you')}>
        <Avatar name={config.name || seat} seed={seat} size="sm" bot={bot} />
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <span className="seat-name">{config.name || t('Open seat', 'Wolne miejsce')}</span>
            {dealer && <span className="text-[0.52rem] font-black text-[#f0c884]">D</span>}
          </div>
          <div className="seat-meta">
            <span>{seat}</span>
            {config.kind === 'bot' ? <span> · {botLevelLabel(config.level ?? 'club', lang).toLowerCase()}</span> : null}
            {vulnerable ? <span className="text-[#f0c884]"> · {t('VUL', 'PO PARTII')}</span> : null}
          </div>
        </div>
        <RoleChip role={role} />
        {lastCall && (
          <span
            className={cn(
              'seat-last-call',
              align === 'center' ? 'top-call' : 'side-call',
              lastCall.type === 'pass' && 'pass'
            )}
            aria-label={t(`Last call: ${callLabel(lastCall, 'en')}`, `Ostatnia odzywka: ${callLabel(lastCall, 'pl')}`)}
          >
            {callLabel(lastCall, lang)}
          </span>
        )}
      </div>
      <div className={cn('flex items-center gap-1', align === 'right' && 'justify-end')}>
        <CardBacks count={handCount} max={4} small />
        <span className="text-[0.58rem] font-bold text-[rgba(243,251,246,0.55)]">{handCount}</span>
        {active && <span className="badge-dot online" />}
      </div>
    </div>
  );
}

const DUMMY_SUIT_ORDER = ['S', 'H', 'D', 'C'] as const;

function suitStacks(cards: Card[]) {
  return DUMMY_SUIT_ORDER.map((suit) => ({
    suit,
    cards: cards.filter((card) => card.suit === suit).sort((a, b) => b.rank - a.rank)
  }));
}

function DummyHandCards({
  cards,
  legal,
  active,
  spectator,
  hintKeys,
  onPlay
}: {
  cards: Card[];
  legal: Card[];
  active: boolean;
  spectator: boolean;
  hintKeys: Set<string>;
  onPlay: (card: Card) => void;
}) {
  const renderCard = (card: Card, index: number) => {
    const isLegal = legal.some((entry) => entry.suit === card.suit && entry.rank === card.rank);
    return (
      <PlayingCard
        key={cardKey(card)}
        card={card}
        index={index}
        compactCorner
        playable={isLegal && active && !spectator}
        dimmed={active && !isLegal}
        inactive={!active}
        hinted={hintKeys.has(cardKey(card))}
        onClick={() => onPlay(card)}
      />
    );
  };

  return (
    <div className="hand dummy-hand dummy-hand-stacks">
      {suitStacks(cards).map(({ suit, cards: stack }) => (
        <div className="dummy-hand-stack" key={suit} data-count={stack.length}>
          {stack.length === 0 ? (
            <span
              className={cn('dummy-hand-empty', (suit === 'H' || suit === 'D') && 'red')}
              aria-hidden="true"
            >
              {SUIT_SYMBOLS[suit]}
            </span>
          ) : (
            stack.map((card, index) => renderCard(card, index))
          )}
        </div>
      ))}
    </div>
  );
}

function AuctionHistory({
  calls,
  dealer,
  seats,
  selected,
  onSelect,
  lang,
  t
}: {
  calls: AuctionCall[];
  dealer: Seat;
  seats?: Record<Seat, SeatConfig>;
  selected: number | null;
  onSelect: (index: number | null) => void;
  lang: 'en' | 'pl';
  t: (en: string, pl: string) => string;
}) {
  const entry = selected != null ? calls[selected] : undefined;
  const entryName = entry ? seats?.[entry.seat]?.name : undefined;
  const seatOrder = useMemo(() => {
    const start = Math.max(0, SEATS.indexOf(dealer));
    return Array.from({ length: 4 }, (_, offset) => SEATS[(start + offset) % 4]!);
  }, [dealer]);
  const rows = useMemo(() => {
    const grid: Array<Array<{ entry: AuctionCall; index: number } | null>> = [];
    calls.forEach((call, index) => {
      const row = Math.floor(index / 4);
      const column = seatOrder.indexOf(call.seat);
      if (!grid[row]) grid[row] = [null, null, null, null];
      if (column >= 0) grid[row]![column] = { entry: call, index };
    });
    return grid;
  }, [calls, seatOrder]);

  return (
    <>
      <div className="auction-table-wrap">
        <table className="auction-table">
          <thead>
            <tr>
              {seatOrder.map((seat) => (
                <th key={seat} scope="col" className={cn(dealer === seat && 'dealer')}>
                  <span className="auction-seat">
                    {seat}
                    {dealer === seat && (
                      <span
                        className="dealer-mark"
                        title={t('Dealer', 'Rozdający')}
                        aria-label={t('Dealer', 'Rozdający')}
                      />
                    )}
                  </span>
                  {seats?.[seat]?.name ? (
                    <span className="auction-seat-name" title={seats[seat]!.name}>{seats[seat]!.name}</span>
                  ) : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="auction-blank">
                  {t('No calls yet. The dealer opens the auction.', 'Brak odzywek. Rozdający otwiera licytację.')}
                </td>
              </tr>
            ) : (
              rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, column) => (
                    <td key={column}>
                      {cell ? (
                        <button
                          type="button"
                          className={cn(
                            'auction-call',
                            cell.entry.call.type === 'pass' && 'pass',
                            cell.entry.alert && 'alert',
                            selected === cell.index && 'selected'
                          )}
                          onClick={() => onSelect(selected === cell.index ? null : cell.index)}
                          aria-pressed={selected === cell.index}
                          title={t('Tap for the explanation', 'Dotknij, aby zobaczyć wyjaśnienie')}
                          aria-label={`${cell.entry.seat}${seats?.[cell.entry.seat]?.name ? ` · ${seats[cell.entry.seat]!.name}` : ''}: ${callLabel(cell.entry.call, lang)}`}
                        >
                          {callLabel(cell.entry.call, lang)}
                          {cell.entry.alert && <span className="auction-alert" aria-hidden="true">!</span>}
                        </button>
                      ) : null}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {entry && (
        <div className="mt-2 rounded-xl border border-[var(--line)] bg-[var(--surface-3)] p-2.5 text-[0.73rem] leading-relaxed">
          <div className="mb-1 flex items-center gap-1.5">
            <span className="font-extrabold">
              {entry.seat}{entryName ? ` · ${entryName}` : ''} · {callLabel(entry.call, lang)}
            </span>
            {entry.alert
              ? <span className="chip gold !py-0 !text-[0.55rem]">{t('Convention', 'Konwencja')}</span>
              : <span className="chip !py-0 !text-[0.55rem]">{t('No alert', 'Bez alertu')}</span>}
            <button type="button" className="ml-auto text-[var(--faint)]" onClick={() => onSelect(null)} aria-label={t('Close', 'Zamknij')}><X size={13} /></button>
          </div>
          <p className="text-[0.58rem] font-black uppercase tracking-wider text-[var(--faint)]">{t('Why this call?', 'Dlaczego ta odzywka?')}</p>
          <p className="mt-0.5 muted">
            {lang === 'pl'
              ? entry.explanationPl ?? entry.explanation ?? t('No explanation recorded.', 'Brak zapisanego wyjaśnienia.')
              : entry.explanation ?? entry.explanationPl ?? t('No explanation recorded.', 'Brak zapisanego wyjaśnienia.')}
          </p>
        </div>
      )}
    </>
  );
}

export function GameTable({ room }: { room: RoomView }) {
  const navigate = useNavigate();
  const playCard = useApp((state) => state.playCard);
  const undoPlay = useApp((state) => state.undoPlay);
  const respondUndo = useApp((state) => state.respondUndo);
  const call = useApp((state) => state.call);
  const requestHint = useApp((state) => state.requestHint);
  const hint = useApp((state) => state.hint);
  const hintLoading = useApp((state) => state.hintLoading);
  const setHint = useApp((state) => state.setHint);
  const notify = useApp((state) => state.notify);
  const claim = useApp((state) => state.claim);
  const respondClaim = useApp((state) => state.respondClaim);
  const concede = useApp((state) => state.concede);
  const leaveRoom = useApp((state) => state.leaveRoom);
  const nextBoard = useApp((state) => state.nextBoard);
  const invitePlayer = useApp((state) => state.invitePlayer);
  const { t, lang } = useLang();
  void useTheme();

  const [chatOpen, setChatOpen] = useState(false);
  const [scoreOpen, setScoreOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);
  const [concedeOpen, setConcedeOpen] = useState(false);
  const [selectedCall, setSelectedCall] = useState<number | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);
  const [claimBusy, setClaimBusy] = useState(false);
  const [concedeBusy, setConcedeBusy] = useState(false);
  const [claimTricks, setClaimTricks] = useState(0);
  const [trickReveal, setTrickReveal] = useState<{ count: number; winner: Seat; phase: 'hold' | 'collect' } | null>(null);
  const lastTrickCount = useRef(0);
  const playLock = useRef(false);
  const bidLock = useRef(false);

  const storePlayers = useApp((state) => state.players);
  const profile = useApp((state) => state.profile);
  const game = room.game;
  const board = game?.board ?? null;
  const play = board?.play ?? null;
  const spectator = room.yourSeat === 'spectator';
  const viewerSeat: Seat = room.yourSeat && room.yourSeat !== 'spectator' ? room.yourSeat : 'S';
  const isHost = viewerIsHost(room);
  const auctionState = useMemo(
    () => (board ? { dealer: board.dealer, vulnerability: board.vulnerability, calls: board.auction } : null),
    [board?.dealer, board?.vulnerability, board?.auction]
  );
  const legal = useMemo(() => (auctionState ? legalCalls(auctionState) : []), [auctionState]);
  const legalKeys = useMemo(() => new Set(legal.map(callKey)), [legal]);
  const auctionTurn = Boolean(!spectator && board?.status === 'auction' && auctionState && currentBidder(auctionState) === viewerSeat);
  const playTurn = Boolean(!spectator && play?.status === 'playing' && play.controllable);
  const pendingClaim = play?.status === 'claim' && play.claim ? play.claim : null;
  const claimAcceptedBy = new Set(play?.claimAcceptedBy ?? []);
  const claimResponders = pendingClaim
    ? SEATS.filter((seat) => seat !== pendingClaim.by && room.seats[seat].kind !== 'empty')
    : [];
  const viewerMustAnswerClaim = Boolean(
    !spectator && pendingClaim && viewerSeat !== pendingClaim.by && claimResponders.includes(viewerSeat) && !claimAcceptedBy.has(viewerSeat)
  );
  const viewerClaimed = Boolean(pendingClaim && viewerSeat === pendingClaim.by);
  const undoRequest = play?.undoRequest ?? null;
  const undoAcceptedBy = new Set(undoRequest?.acceptedBy ?? []);
  const undoResponders = undoRequest
    ? SEATS.filter((seat) => seat !== undoRequest.by && room.seats[seat].kind !== 'empty')
    : [];
  const viewerMustAnswerUndo = Boolean(!spectator && play?.canRespondToUndo);
  const viewerRequestedUndo = Boolean(!spectator && undoRequest && viewerSeat === undoRequest.by);
  const takebackNeedsConsent = SEATS.filter((seat) => room.seats[seat].kind === 'human').length > 1;
  const declarerSide = play ? sideOf(play.declarer) : null;
  const defenderSide = declarerSide ? (declarerSide === 'NS' ? 'EW' : 'NS') : null;
  const declarerTricks = play && declarerSide ? play.tricksWon[declarerSide] : 0;
  const defenderTricks = play && defenderSide ? play.tricksWon[defenderSide] : 0;
  const target = play ? play.contract.level + 6 : 0;
  const defenceTarget = play ? 14 - target : 0;
  const remaining = play ? Math.max(0, 13 - play.tricks.length) : 0;
  const declarerNeeds = play ? Math.max(0, target - declarerTricks) : 0;
  const contractMade = Boolean(play && declarerTricks >= target);
  const contractDown = Boolean(
    play && !contractMade && (defenderTricks >= defenceTarget || declarerTricks + remaining < target)
  );
  const viewerSide = spectator ? null : sideOf(viewerSeat);
  const viewerIsDeclarer = Boolean(viewerSide && declarerSide && viewerSide === declarerSide);
  // When a human dummy takes over a bot declarer, orient the table so the
  // hand they are playing sits at the bottom. Otherwise the viewer's own
  // seat is the anchor.
  const tableAnchor: Seat = play?.playingDeclarerHand ? play.declarer : viewerSeat;
  const currentCalls = board?.auction ?? [];
  const lastCallForSeat = useMemo(() => {
    const result = { N: null, E: null, S: null, W: null } as Record<Seat, Call | null>;
    for (const entry of currentCalls) result[entry.seat] = entry.call;
    return result;
  }, [currentCalls]);
  const topSeat = nextSeatBy(tableAnchor, 2);
  const leftSeat = nextSeatBy(tableAnchor, 1);
  const rightSeat = nextSeatBy(tableAnchor, 3);
  const bid = auctionState ? lastBid(auctionState) : null;
  const bidder = auctionState ? lastBidder(auctionState) : null;
  const lastTrick = play && play.tricks.length > 0 ? play.tricks[play.tricks.length - 1] : null;
  // Keep the completed trick on screen while it flies to the winner, even if
  // the next leader has already played. The new trick appears right after.
  const activeReveal = play && trickReveal?.count === play.tricks.length ? trickReveal : null;
  const showLastTrick = Boolean(activeReveal && lastTrick);
  const displayTrick = showLastTrick && lastTrick
    ? lastTrick.cards
    : play?.currentTrick ?? [];
  const collectPhase = activeReveal?.phase === 'collect';
  const displayIsLast = showLastTrick;
  const auctionDealKey = board
    ? `${board.boardNumber}:${board.dealer}:${board.status}:${board.myHand.map(cardKey).join(',')}:${board.auction.length === 0 ? 'fresh' : 'live'}`
    : '';

  const onlinePlayers = storePlayers.filter((player) => player.online && player.id !== profile?.id && player.inRoom !== room.code);
  const readySeats = new Set(room.readySeats ?? []);
  const humanSeats = SEATS.filter((seat) => room.seats[seat].kind === 'human');
  const readyRequiredSeats = humanSeats.filter((seat) => room.seats[seat].connected !== false);
  const selfSeat = room.yourSeat && room.yourSeat !== 'spectator' ? room.yourSeat : null;
  const selfReady = Boolean(selfSeat && readySeats.has(selfSeat));
  const readyCount = readyRequiredSeats.filter((seat) => readySeats.has(seat)).length;

  useEffect(() => {
    setSelectedCall(null);
  }, [auctionDealKey]);

  useEffect(() => {
    playLock.current = false;
  }, [play?.currentPlayer, play?.tricks.length, board?.status]);

  useEffect(() => {
    if (play && play.status === 'playing') setClaimTricks(Math.max(1, 13 - play.tricks.length));
  }, [play?.tricks.length, play?.status]);

  // When a trick completes, let the fourth card land, then fly the whole
  // trick toward the winner before clearing it from the table.
  useLayoutEffect(() => {
    if (!play) {
      lastTrickCount.current = 0;
      setTrickReveal(null);
      return;
    }
    const count = play.tricks.length;
    if (count > lastTrickCount.current) {
      lastTrickCount.current = count;
      const trick = play.tricks[count - 1];
      if (!trick?.winner) return;
      setTrickReveal({ count, winner: trick.winner, phase: 'hold' });
      const collect = window.setTimeout(() => {
        setTrickReveal((current) => (current?.count === count ? { ...current, phase: 'collect' } : current));
      }, 520);
      const clear = window.setTimeout(() => {
        setTrickReveal((current) => (current?.count === count ? null : current));
      }, 1120);
      return () => {
        window.clearTimeout(collect);
        window.clearTimeout(clear);
      };
    }
    if (count < lastTrickCount.current) {
      lastTrickCount.current = count;
      setTrickReveal(null);
    }
  }, [play?.tricks.length, board?.status]);

  // Fast bot play can start the next trick before the collect animation has
  // finished. Once the new lead lands, show the live trick right away so the
  // next player never has to act on a hidden card.
  useEffect(() => {
    if (!play || !trickReveal) return;
    if (play.tricks.length !== trickReveal.count) return;
    if (play.currentTrick.length === 0) return;
    setTrickReveal(null);
  }, [play?.currentTrick.length, play?.tricks.length, trickReveal]);

  // On a short phone the table is taller than the free viewport, and the
  // player's hand now lives at the bottom of it. Bring the table into view at
  // the start of the auction and of play so the cards are never below the fold.
  const playStarted = useRef<string | null>(null);
  useEffect(() => {
    if (!board || (board.status !== 'auction' && board.status !== 'play') || !game) return;
    const key = `${board.boardNumber}:start`;
    if (playStarted.current === key) return;
    playStarted.current = key;
    const timer = window.setTimeout(() => {
      const table = document.querySelector('.table-shell');
      if (!table) return;
      const rect = table.getBoundingClientRect();
      if (rect.top >= 0 && rect.bottom <= window.innerHeight) return;
      table.scrollIntoView({
        block: 'start',
        behavior: 'instant' as ScrollBehavior
      });
    }, 90);
    return () => window.clearTimeout(timer);
  }, [board?.boardNumber, board?.status]);

  // Bring the hand that must act into view: dummy lives at the top of the
  // table, while the bottom hand is used for the declarer/defender turns.
  const playScrolled = useRef<string | null>(null);
  useEffect(() => {
    if (!board || board.status !== 'play' || !play || !playTurn) return;
    const key = `${board.boardNumber}:${play.currentPlayer}:${play.tricks.length}`;
    if (playScrolled.current === key) return;
    playScrolled.current = key;
    const timer = window.setTimeout(() => {
      // Both the dummy and the player's hand now live on the felt. Bring the
      // acting hand into view only when it is actually clipped, and never
      // scroll past the top of the table: on phones the whole table is the
      // playing surface, so centring one hand can push the other off-screen.
      const dummyTurn = play.currentPlayer === play.dummy;
      const hand = document.querySelector(dummyTurn ? '.table-dummy' : '.table-hand-slot');
      if (!hand) return;
      const rect = hand.getBoundingClientRect();
      const visible = rect.top >= 0 && rect.bottom <= window.innerHeight;
      if (!visible) {
        document.querySelector('.table-shell')?.scrollIntoView({
          block: 'start',
          behavior: 'instant' as ScrollBehavior
        });
      }
    }, 100);
    return () => window.clearTimeout(timer);
  }, [board?.boardNumber, board?.status, play?.currentPlayer, play?.tricks.length, playTurn]);

  if (!game || !board) {
    return (
      <div className="empty-state">
        <Loader2 className="animate-spin" size={22} />
        <p>{t('Dealing the cards…', 'Rozdawanie kart…')}</p>
      </div>
    );
  }

  const canAct = auctionTurn || playTurn;
  const hintKeys = new Set((hint?.cards ?? []).map((entry) => cardKey(entry.card)));
  const dummyIsActive = Boolean(play && play.currentPlayer === play.dummy && playTurn);
  const myHand = sortCards(play?.myHand ?? board.myHand ?? []);
  const dummyHand = sortCards(play?.dummyHand ?? []);
  // In live bridge dummy only comes down after the opening lead. Before that
  // the strip keeps its footprint, but the cards stay face down.
  const dummyRevealed = Boolean(play && (play.tricks.length > 0 || play.currentTrick.length > 0));
  const playingDeclarerHand = Boolean(play?.playingDeclarerHand);
  const viewerIsDummy = Boolean(play && play.dummy === viewerSeat);
  const mainHand = sortCards(playingDeclarerHand ? play?.declarerHand ?? [] : myHand);
  const mainHandSeat: Seat = playingDeclarerHand && play ? play.declarer : viewerSeat;
  const mainHandActive = Boolean(play && playTurn && play.currentPlayer === mainHandSeat);
  const handIsActive = mainHandActive;
  const mainHandConfig = room.seats[mainHandSeat];
  const handOwnerLabel = spectator
    ? t('Spectator', 'Widz')
    : playingDeclarerHand
      ? t('Partner’s hand (you play it)', 'Ręka partnera (grasz nią)')
      : viewerIsDummy
        ? t('Dummy — partner plays it', 'Dziadek — gra partner')
        : t('Your hand', 'Twoja ręka');
  const handTurn = board.status === 'auction' ? auctionTurn : handIsActive;
  const winningSeat = showLastTrick ? activeReveal?.winner ?? null : null;
  const winnerPosition = winningSeat && play ? trickDirection(tableAnchor, winningSeat, play.dummy) : null;

  const roleFor = (seat: Seat): string | undefined => {
    if (play) {
      if (seat === play.declarer) return t('Declarer', 'Rozgrywający');
      if (seat === play.dummy) return t('Dummy', 'Dziadek');
      return t('Defence', 'Obrona');
    }
    if (board.status === 'auction' && seat === board.dealer) return t('Dealer', 'Rozdający');
    return undefined;
  };

  const activeSeat = play && play.status === 'playing'
    ? play.currentPlayer
    : board.status === 'auction' && auctionState
      ? currentBidder(auctionState)
      : null;

  const turnText = (() => {
    if (spectator) return t('Spectating', 'Oglądasz');
    if (board.status === 'auction') {
      if (auctionTurn) return t('Your turn to bid', 'Twoja kolej licytacji');
      return activeSeat ? t(`${room.seats[activeSeat].name ?? activeSeat} is thinking…`, `${room.seats[activeSeat].name ?? activeSeat} myśli…`) : '';
    }
    if (play?.status === 'claim') return t('Claim on the table', 'Roszczenie na stole');
    if (undoRequest) return t('Takeback request on the table', 'Wniosek o cofnięcie na stole');
    if (play) {
      if (playTurn) {
        if (play.currentPlayer === play.dummy) return t('Play dummy’s card', 'Zagraj kartę dziadka');
        if (playingDeclarerHand) return t('Your turn — play partner’s hand', 'Twoja kolej — zagraj ręką partnera');
        return t('Your turn to play', 'Twoja kolej zagrania');
      }
      return t(`${room.seats[play.currentPlayer].name ?? play.currentPlayer} to play`, `${room.seats[play.currentPlayer].name ?? play.currentPlayer} zagrywa`);
    }
    return '';
  })();

  const attemptPlay = async (card: Card, asDummy = false) => {
    if (playLock.current) return;
    if (!playTurn) return;
    if (asDummy && !dummyIsActive) return;
    if (!asDummy && !mainHandActive) return;
    const isLegal = play?.legal.some((entry) => entry.suit === card.suit && entry.rank === card.rank);
    if (!isLegal) return;
    playLock.current = true;
    const ok = await playCard(card);
    if (ok) setHint(null);
    else playLock.current = false;
  };

  const handleUndo = async () => {
    if (undoBusy) return;
    setUndoBusy(true);
    try {
      await undoPlay();
    } finally {
      setUndoBusy(false);
    }
  };

  const chooseCall = async (choice: Call) => {
    if (bidLock.current) return;
    bidLock.current = true;
    try {
      const ok = await call(choice);
      if (ok) {
        setHint(null);
        setSelectedCall(null);
      }
    } finally {
      bidLock.current = false;
    }
  };

  const copyCode = async () => {
    if (await copyText(room.code)) {
      notify(t('Room code copied.', 'Kod stołu skopiowany.'), 'success');
    } else {
      notify(room.code);
    }
  };

  const copyLink = async () => {
    const link = `${window.location.origin}/room/${room.code}`;
    if (await copyText(link)) {
      notify(t('Invite link copied.', 'Link zaproszenia skopiowany.'), 'success');
    } else {
      notify(link);
    }
  };

  return (
    <div className="game-screen !pb-2">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            className="icon-btn shrink-0"
            onClick={() => {
              leaveRoom();
              navigate('/');
            }}
            title={t('Back to the lobby', 'Wróć do poczekalni')}
          >
            <ArrowLeft size={17} />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="truncate text-[0.92rem] font-extrabold">{room.name}</h1>
              <button type="button" className="chip !py-0.5 !text-[0.58rem]" onClick={copyCode} title={t('Copy room code', 'Kopiuj kod stołu')}>
                {room.code} <Copy size={9} />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.62rem] faint">
              <span>{scoringLabel(game.mode, lang)}</span>
              <span>·</span>
              <span>{t('Board', 'Rozdanie')} {board.boardNumber}/{game.boards.length}</span>
              <span>·</span>
              <span>{t('Dealer', 'Rozdający')} {board.dealer}</span>
              <span>·</span>
              <span className={cn('vuln', board.vulnerability)}>{t('Vulnerability', 'Założenia')}: {vulnerabilityLabel(board.vulnerability, lang)}</span>
              <span>·</span>
              <span>{game.scores.NS} : {game.scores.EW}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {spectator && <span className="chip accent"><Eye size={11} /> {t('Watching', 'Widz')}</span>}
          <button type="button" className="icon-btn !h-9 !w-9" onClick={() => setScoreOpen(true)} aria-label={t('Scoreboard', 'Wyniki')} title={t('Scoreboard', 'Wyniki')}>
            <Trophy size={16} />
          </button>
          <button type="button" className="icon-btn !h-9 !w-9" onClick={() => setChatOpen(true)} aria-label={t('Chat', 'Czat')} title={t('Chat', 'Czat')} data-chat>
            <MessageCircle size={16} />
          </button>
          <button type="button" className="icon-btn !h-9 !w-9" onClick={() => setMenuOpen(true)} aria-label={t('Table menu', 'Menu stołu')} title={t('Table menu', 'Menu stołu')}>
            <Menu size={17} />
          </button>
        </div>
      </div>

      {(room.auctionDeadline || room.playDeadline || room.claimDeadline || room.undoDeadline) && board.status !== 'scored' && (
        <div className="mb-2 px-1">
          <CountdownLine deadline={room.auctionDeadline ?? room.playDeadline ?? room.undoDeadline ?? room.claimDeadline} />
        </div>
      )}

      <section className="table-shell">
        <div className="table-inner">
          <div className="flex justify-center">
            <SeatPod
              seat={topSeat}
              config={room.seats[topSeat]}
              active={activeSeat === topSeat}
              role={roleFor(topSeat)}
              handCount={play?.handCounts[topSeat] ?? 13}
              dealer={board.dealer === topSeat}
              vulnerable={isVulnerableFor(board.vulnerability, topSeat)}
              align="center"
              won={winningSeat === topSeat}
              lastCall={lastCallForSeat[topSeat]}
            />
          </div>

          <div className="table-dummy-slot">
            {play && (
              <div className="table-dummy">
                <div className="table-dummy-head">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <Eye size={12} />
                    <span className="font-extrabold">{t('Dummy', 'Dziadek')} · {play.dummy}</span>
                    <span className="truncate opacity-65">{room.seats[play.dummy].name}</span>
                    {play.dummy === viewerSeat && !spectator && (
                      <span className="rounded bg-[rgba(255,255,255,0.12)] px-1 py-0.5 text-[0.5rem] font-black uppercase tracking-wider">
                        {t('Your hand', 'Twoja ręka')}
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 text-[0.56rem] font-bold opacity-65">
                    {!dummyRevealed
                      ? t('Face down until the opening lead', 'Zakryta do pierwszego wyjścia')
                      : play.currentPlayer === play.dummy
                        ? play.controllable
                          ? t('Your turn', 'Twoja kolej')
                          : t('Dummy’s turn', 'Kolej dziadka')
                        : t('Face up', 'Odkryta')}
                  </span>
                </div>
                {dummyRevealed ? (
                  <DummyHandCards
                    cards={dummyHand}
                    legal={play.legal}
                    active={dummyIsActive}
                    spectator={spectator}
                    hintKeys={hintKeys}
                    onPlay={(card) => void attemptPlay(card, true)}
                  />
                ) : (
                  <div className="dummy-concealed">
                    <CardBacks count={dummyHand.length || 13} max={13} small />
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="table-mid">
            <div className="side-seat">
              <SeatPod
                seat={leftSeat}
                config={room.seats[leftSeat]}
                active={activeSeat === leftSeat}
                role={roleFor(leftSeat)}
                handCount={play?.handCounts[leftSeat] ?? 13}
                dealer={board.dealer === leftSeat}
                vulnerable={isVulnerableFor(board.vulnerability, leftSeat)}
                won={winningSeat === leftSeat}
                lastCall={lastCallForSeat[leftSeat]}
              />
            </div>

            <div className="trick-area">
              <div className="center-mat" />
              {displayTrick.map((entry, index) => {
                const pos = seatPosition(tableAnchor, entry.seat);
                const from = trickDirection(tableAnchor, entry.seat, play?.dummy);
                const isNewest = !showLastTrick || index === displayTrick.length - 1;
                const trickKey = showLastTrick ? `last-${play?.tricks.length}` : `live-${play?.tricks.length}`;
                return (
                  <div
                    key={`${trickKey}-${entry.seat}-${cardKey(entry.card)}`}
                    className={cn('trick-slot', pos)}
                  >
                    <div
                      className={cn(
                        'trick-card-wrap',
                        isNewest && 'trick-enter',
                        collectPhase && 'trick-collect'
                      )}
                      style={{
                        ...trickFlyVars('enter', from),
                        ...(winnerPosition ? trickFlyVars('exit', winnerPosition) : {}),
                        animationDelay: collectPhase ? `${index * 38}ms` : undefined
                      }}
                    >
                      <PlayingCard
                        card={entry.card}
                        className="trick-card"
                        static
                      />
                    </div>
                  </div>
                );
              })}
              <div className="trick-slot center">
                <div className="center-status">
                  {play && play.contract ? (
                    <>
                      <span className="contract-big">
                        {contractLabel(play.contract, lang, false)}
                      </span>
                      <span className="contract-sub">
                        {t('by', 'rozgrywa')} {play.declarer} · {contractMade
                          ? t('contract made', 'kontrakt wygrany')
                          : contractDown
                            ? t('contract down', 'kontrakt obłożony')
                            : t(`${declarerNeeds} more to make`, `${declarerNeeds} do wygrania`)}
                      </span>
                      <div className="mt-1 w-24">
                        <div className="mb-1 flex items-center justify-between text-[0.55rem] font-black uppercase tracking-wider opacity-70">
                          <span>{declarerTricks}</span>
                          <span>{target}</span>
                        </div>
                        <div className="h-1 overflow-hidden rounded-full bg-[rgba(0,0,0,0.28)]">
                          <span className="block h-full rounded-full bg-[#efcf8f]" style={{ width: `${Math.min(100, (declarerTricks / target) * 100)}%` }} />
                        </div>
                      </div>
                      <span className="mt-1 text-[0.58rem] font-bold opacity-70">
                        {play.status !== 'playing'
                          ? board.status === 'scored'
                            ? t('Scored', 'Rozliczone')
                            : t('Play complete', 'Rozgrywka zakończona')
                          : showLastTrick && winningSeat
                            ? `${t('Won by', 'Lewa dla')} ${room.seats[winningSeat].name ?? winningSeat}`
                            : play.currentTrick.length === 0
                              ? `${play.currentPlayer} ${t('to lead', 'wychodzi')}`
                              : `${play.currentPlayer} ${t('to play', 'zagrywa')}`}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="contract-sub">{t('Auction', 'Licytacja')}</span>
                      <span className="contract-big">{bid ? callLabel(bid, lang) : '—'}</span>
                      <span className="text-[0.6rem] font-bold opacity-70">
                        {bidder ? `${bidder} · ${t('highest bid', 'najwyższa odzywka')}` : t('Waiting for the first bid', 'Czekamy na pierwszą odzywkę')}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="side-seat right">
              <SeatPod
                seat={rightSeat}
                config={room.seats[rightSeat]}
                active={activeSeat === rightSeat}
                role={roleFor(rightSeat)}
                handCount={play?.handCounts[rightSeat] ?? 13}
                dealer={board.dealer === rightSeat}
                vulnerable={isVulnerableFor(board.vulnerability, rightSeat)}
                align="right"
                won={winningSeat === rightSeat}
                lastCall={lastCallForSeat[rightSeat]}
              />
            </div>
          </div>

          <div className="table-hand-slot">
            <div className="table-hand-head">
              <div className="table-hand-owner">
                {!spectator && (
                  <Avatar
                    name={mainHandConfig.name || mainHandSeat}
                    seed={mainHandSeat}
                    size="sm"
                    bot={mainHandConfig.kind === 'bot'}
                  />
                )}
                <div className="min-w-0">
                  <p className="table-hand-title">
                    <span className="truncate">{handOwnerLabel}</span>
                    {!spectator && board.status !== 'scored' && (
                      <span className="table-hand-count">
                        {countLabel(mainHand.length, lang, 'card', 'cards', 'karta', 'karty', 'kart')}
                        {board.status === 'auction' ? ` · ${hcp(mainHand)} ${t('HCP', 'PC')}` : ''}
                      </span>
                    )}
                  </p>
                  <p className="table-hand-meta">
                    {!spectator && <span className="font-black text-[var(--accent)]">{mainHandSeat}</span>}
                    {!spectator && roleFor(mainHandSeat) && <span> · {roleFor(mainHandSeat)}</span>}
                    {!spectator && lastCallForSeat[mainHandSeat] && (
                      <span
                        className={cn(
                          'table-hand-call',
                          lastCallForSeat[mainHandSeat]!.type === 'pass' && 'pass'
                        )}
                      >
                        {callLabel(lastCallForSeat[mainHandSeat]!, lang)}
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <div className="table-hand-status">
                {spectator ? (
                  <span className="table-hand-note-inline">{t('Watching', 'Widz')}</span>
                ) : handTurn ? (
                  <span className="turn-indicator !py-1">
                    <span className="badge-dot online" />
                    {board.status === 'auction' ? t('Your turn to bid', 'Twoja kolej licytacji') : t('Your turn', 'Twoja kolej')}
                  </span>
                ) : board.status === 'play' && play?.status === 'playing' ? (
                  <span className="table-hand-note-inline">
                    {room.seats[play.currentPlayer].name ?? play.currentPlayer} {t('to play', 'zagrywa')}
                  </span>
                ) : null}
              </div>
            </div>

            {board.status === 'scored' ? (
              <p className="table-hand-message">{t('Board complete.', 'Rozdanie rozliczone.')}</p>
            ) : spectator ? (
              <p className="table-hand-message">
                {t('Spectators cannot see the concealed hands.', 'Widzowie nie widzą ukrytych rąk.')}
              </p>
            ) : viewerIsDummy && !playingDeclarerHand ? (
              <p className="table-hand-message">
                {t('Your cards are face up on the table. Your partner plays them.', 'Twoje karty są odkryte na stole. Gra nimi partner.')}
              </p>
            ) : (
              <div className="hand fan table-hand-fan">
                {mainHand.map((card, index) => {
                  const isLegal = Boolean(
                    play?.legal.some((entry) => entry.suit === card.suit && entry.rank === card.rank)
                  );
                  const interactive = board.status === 'play';
                  return (
                    <PlayingCard
                      key={cardKey(card)}
                      card={card}
                      index={index}
                      playable={interactive && isLegal && mainHandActive}
                      dimmed={interactive && mainHandActive && !isLegal}
                      inactive={interactive && !mainHandActive}
                      hinted={hintKeys.has(cardKey(card))}
                      onClick={interactive ? () => void attemptPlay(card, false) : undefined}
                    />
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-[rgba(244,255,249,0.1)] pt-2 text-[0.6rem] font-bold text-[rgba(243,251,246,0.62)]">
            {play ? (
              <>
                <span>{t('Tricks', 'Lewy')}: {sideLabel('NS', lang)} {play.tricksWon.NS} · {sideLabel('EW', lang)} {play.tricksWon.EW}</span>
                <span>{t('Trick', 'Lewa')} {Math.min(13, play.tricks.length + 1)}/13</span>
              </>
            ) : (
              <span>{t('Table', 'Stół')} {SEATS.join(' · ')}</span>
            )}
            {spectator && <span className="text-[#efcf8f]">{t('Spectators cannot see the concealed hands', 'Widzowie nie widzą ukrytych rąk')}</span>}
          </div>
        </div>
      </section>

      {undoRequest && board.status === 'play' && (
        <section className="panel mt-3 border-[color-mix(in_srgb,var(--gold)_38%,transparent)] p-3 md:p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[color-mix(in_srgb,var(--gold)_18%,transparent)] text-[var(--gold)]"><Undo2 size={15} /></span>
              <div className="min-w-0">
                <p className="text-[0.82rem] font-extrabold">{t('Takeback request', 'Wniosek o cofnięcie')}</p>
                <p className="mt-0.5 text-[0.7rem] muted">
                  {t(
                    `${room.seats[undoRequest.by].name ?? undoRequest.by} wants to take back their last card. The other players can accept or object; silence accepts when the clock runs out.`,
                    `${room.seats[undoRequest.by].name ?? undoRequest.by} chce cofnąć swoją ostatnią kartę. Pozostali gracze mogą się zgodzić lub sprzeciwić; brak odpowiedzi oznacza zgodę po upływie czasu.`
                  )}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {undoResponders.map((seat) => {
                const accepted = undoAcceptedBy.has(seat);
                return (
                  <span key={seat} className={cn('chip !py-1 !text-[0.62rem]', accepted && 'accent')}>
                    <span className="font-black">{seat}</span>
                    <span className="max-w-[6.5rem] truncate">{room.seats[seat].name ?? seat}</span>
                    {accepted ? <Check size={11} /> : <Loader2 size={11} className="animate-spin" />}
                  </span>
                );
              })}
            </div>
          </div>
          {viewerMustAnswerUndo ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={undoBusy}
                onClick={async () => {
                  setUndoBusy(true);
                  await respondUndo(true);
                  setUndoBusy(false);
                }}
              >
                <Check size={14} /> {t('Accept takeback', 'Przyjmij cofnięcie')}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={undoBusy}
                onClick={async () => {
                  setUndoBusy(true);
                  await respondUndo(false);
                  setUndoBusy(false);
                }}
              >
                <X size={14} /> {t('Object — card stands', 'Sprzeciw — karta zostaje')}
              </button>
            </div>
          ) : (
            <p className="mt-2 text-[0.66rem] font-bold text-[var(--faint)]">
              {viewerRequestedUndo
                ? t(
                    'Waiting for the other players. If nobody objects before the clock runs out, the takeback is accepted.',
                    'Czekamy na pozostałych graczy. Jeśli nikt nie zaprotestuje przed upływem czasu, cofnięcie zostanie przyjęte.'
                  )
                : spectator
                  ? t('The players are answering the takeback request.', 'Gracze odpowiadają na wniosek o cofnięcie.')
                  : undoAcceptedBy.has(viewerSeat)
                    ? t('You accepted. Waiting for the remaining players.', 'Przyjąłeś. Czekamy na pozostałych graczy.')
                    : t('Waiting for the players to answer.', 'Czekamy na odpowiedź graczy.')}
            </p>
          )}
        </section>
      )}

      {pendingClaim && board.status === 'play' && (
        <section className="panel mt-3 border-[color-mix(in_srgb,var(--gold)_38%,transparent)] p-3 md:p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[color-mix(in_srgb,var(--gold)_18%,transparent)] text-[var(--gold)]"><Hand size={15} /></span>
              <div className="min-w-0">
                <p className="text-[0.82rem] font-extrabold">{t('Claim on the table', 'Roszczenie na stole')}</p>
                <p className="mt-0.5 text-[0.7rem] muted">
                  {t(
                    `${room.seats[pendingClaim.by].name ?? pendingClaim.by} claims ${pendingClaim.tricks} of ${countLabel(remaining, lang, 'remaining trick', 'remaining tricks', 'pozostałej lewy', 'pozostałych lew', 'pozostałych lew')}. Every other player must accept.`,
                    `${room.seats[pendingClaim.by].name ?? pendingClaim.by} zgłasza ${pendingClaim.tricks} z ${countLabel(remaining, lang, 'remaining trick', 'remaining tricks', 'pozostałej lewy', 'pozostałych lew', 'pozostałych lew')}. Każdy inny gracz musi je przyjąć.`
                  )}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {claimResponders.map((seat) => {
                const accepted = claimAcceptedBy.has(seat);
                return (
                  <span key={seat} className={cn('chip !py-1 !text-[0.62rem]', accepted && 'accent')}>
                    <span className="font-black">{seat}</span>
                    <span className="max-w-[6.5rem] truncate">{room.seats[seat].name ?? seat}</span>
                    {accepted ? <Check size={11} /> : <Loader2 size={11} className="animate-spin" />}
                  </span>
                );
              })}
            </div>
          </div>
          {viewerMustAnswerClaim ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={claimBusy}
                onClick={async () => {
                  setClaimBusy(true);
                  await respondClaim(true);
                  setClaimBusy(false);
                }}
              >
                <Check size={14} /> {t('Accept claim', 'Przyjmij roszczenie')}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={claimBusy}
                onClick={async () => {
                  setClaimBusy(true);
                  await respondClaim(false);
                  setClaimBusy(false);
                }}
              >
                <X size={14} /> {t('Reject — play on', 'Odrzuć — graj dalej')}
              </button>
            </div>
          ) : (
            <p className="mt-2 text-[0.66rem] font-bold text-[var(--faint)]">
              {viewerClaimed
                ? t('Waiting for the other players to accept your claim.', 'Czekamy, aż pozostali gracze przyjmą Twoje roszczenie.')
                : spectator
                  ? t('The players must accept the claim before the deal is scored.', 'Gracze muszą przyjąć roszczenie, zanim rozdanie zostanie rozliczone.')
                  : claimAcceptedBy.has(viewerSeat)
                    ? t('You accepted. Waiting for the remaining players.', 'Przyjąłeś. Czekamy na pozostałych graczy.')
                    : t('Waiting for the players to answer.', 'Czekamy na odpowiedź graczy.')}
            </p>
          )}
        </section>
      )}

      {board.status === 'scored' && (
        <div className="scored-bar">
          <div className="scored-bar-row">
            <div className="scored-chips">
              {humanSeats.map((seat) => {
                const connected = room.seats[seat].connected !== false;
                const ready = readySeats.has(seat);
                return (
                  <span
                    key={seat}
                    className={cn('chip !py-1 !text-[0.62rem]', ready && 'accent', !connected && 'opacity-55')}
                    title={connected ? undefined : t('Away from the table', 'Nieobecny przy stole')}
                  >
                    <span className="font-black">{seat}</span>
                    <span className="max-w-[6.5rem] truncate">{room.seats[seat].name ?? seat}</span>
                    {ready ? <Check size={11} /> : <span className={cn('badge-dot', connected && 'online')} />}
                  </span>
                );
              })}
            </div>
            {game.status !== 'finished' && selfSeat && readyRequiredSeats.includes(selfSeat) ? (
              <button
                type="button"
                className={cn('btn btn-sm', selfReady ? 'btn-secondary' : 'btn-primary')}
                onClick={nextBoard}
                disabled={selfReady}
              >
                {selfReady ? <Check size={14} /> : <ChevronRight size={14} />}
                {selfReady
                  ? t('Ready', 'Gotowy')
                  : readyRequiredSeats.length <= 1
                    ? t('Next board', 'Następne rozdanie')
                    : t('Ready for next board', 'Gotowy do kolejnego rozdania')}
              </button>
            ) : game.status !== 'finished' ? (
              <span className="chip gold"><Loader2 size={12} className="animate-spin" /> {t('Waiting for players', 'Czekamy na graczy')}</span>
            ) : null}
          </div>
          <p className="scored-copy">
            {game.status === 'finished'
              ? t('The match is complete.', 'Mecz jest zakończony.')
              : readyRequiredSeats.length <= 1
                ? t('The next board waits for you.', 'Kolejne rozdanie czeka na Ciebie.')
                : t(
                    `${readyCount} of ${readyRequiredSeats.length} ready. The next board starts when everyone is ready.`,
                    `${readyCount} z ${readyRequiredSeats.length} gotowych. Kolejne rozdanie rozpocznie się, gdy wszyscy będą gotowi.`
                  )}
          </p>
        </div>
      )}

      {board.status !== 'auction' && (
        <div className="table-actions action-bar">
          {board.status === 'play' && play && !spectator && play.status === 'playing' && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void handleUndo()}
              disabled={!play.canUndo || undoBusy}
              aria-label={takebackNeedsConsent ? t('Take back', 'Cofnij') : t('Undo', 'Cofnij')}
              title={
                takebackNeedsConsent
                  ? t('Ask to take back your last card; the other players must agree', 'Poproś o cofnięcie ostatniej karty; pozostali gracze muszą się zgodzić')
                  : t('Take back your last card', 'Cofnij swoją ostatnią kartę')
              }
            >
              {undoBusy ? <Loader2 size={13} className="animate-spin" /> : <Undo2 size={13} />}
              <span className="action-label">{takebackNeedsConsent ? t('Take back', 'Cofnij') : t('Undo', 'Cofnij')}</span>
            </button>
          )}
          {board.status === 'play' && play && !spectator && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void requestHint()}
              disabled={!canAct || hintLoading}
              aria-label={t('Hint', 'Podpowiedź')}
              title={t('Hint', 'Podpowiedź')}
            >
              {hintLoading ? <Loader2 size={13} className="animate-spin" /> : <Lightbulb size={13} />}
              <span className="action-label">{t('Hint', 'Podpowiedź')}</span>
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChatOpen(true)} aria-label={t('Chat', 'Czat')} title={t('Chat', 'Czat')}>
            <MessageCircle size={13} /> <span className="action-label">{t('Chat', 'Czat')}</span>
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setScoreOpen(true)} aria-label={t('Scores', 'Wyniki')} title={t('Scores', 'Wyniki')}>
            <Trophy size={13} /> <span className="action-label">{t('Scores', 'Wyniki')}</span>
          </button>
          {board.status === 'play' && play && !spectator && play.status === 'playing' && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setClaimOpen(true)}
              disabled={!playTurn}
              aria-label={t('Claim', 'Roszczenie')}
              title={t('Claim', 'Roszczenie')}
            >
              <Hand size={13} /> <span className="action-label">{t('Claim', 'Roszczenie')}</span>
            </button>
          )}
        </div>
      )}

      {hint?.message && (
        <div role="status" className="panel mt-3 border-[color-mix(in_srgb,var(--gold)_30%,transparent)] p-3 text-[0.76rem] font-semibold muted">
          <Lightbulb size={14} className="mr-1.5 inline text-[var(--gold)]" />
          {localizeError(hint.message, lang)}
        </div>
      )}

      {(board.status === 'play' || board.status === 'scored') && (
        <section className="panel mt-3 p-3 md:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]"><ListOrdered size={15} /></span>
              <div>
                <p className="text-[0.82rem] font-extrabold">{t('Auction', 'Licytacja')}</p>
                <p className="text-[0.62rem] faint">
                  {t('Full bidding history', 'Pełna historia licytacji')} · {t('Dealer', 'Rozdający')} {board.dealer} · {vulnerabilityLabel(board.vulnerability, lang)}
                </p>
              </div>
            </div>
            {(play?.contract || board.result?.contract) && (
              <span className="chip !py-1 !text-[0.62rem]">{contractLabel(play?.contract ?? board.result?.contract ?? null, lang)}</span>
            )}
          </div>
          <AuctionHistory
            calls={currentCalls}
            dealer={board.dealer}
            seats={room.seats}
            selected={selectedCall}
            onSelect={setSelectedCall}
            lang={lang}
            t={t}
          />
        </section>
      )}

      {board.status === 'auction' && auctionState && (
        <section className="panel mt-3 p-3 md:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]"><Sparkles size={15} /></span>
              <div>
                <p className="text-[0.82rem] font-extrabold">{t('Auction', 'Licytacja')}</p>
                <p className="text-[0.62rem] faint">{t('Dealer', 'Rozdający')} {board.dealer} · {t('Vulnerability', 'Założenia')}: {vulnerabilityLabel(board.vulnerability, lang)}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {auctionTurn && <span className="turn-indicator"><span className="badge-dot online" /> {t('Your turn', 'Twoja kolej')}</span>}
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void requestHint()} disabled={!auctionTurn || hintLoading}>
                {hintLoading ? <Loader2 size={13} className="animate-spin" /> : <Lightbulb size={13} />}
                {t('Hint', 'Podpowiedź')}
              </button>
            </div>
          </div>

          <AuctionHistory
            calls={currentCalls}
            dealer={board.dealer}
            seats={room.seats}
            selected={selectedCall}
            onSelect={setSelectedCall}
            lang={lang}
            t={t}
          />

          {hint && hint.suggestions.length > 0 && (
            <div className="mt-2 rounded-xl border border-[color-mix(in_srgb,var(--gold)_35%,transparent)] bg-[color-mix(in_srgb,var(--gold)_6%,transparent)] p-2.5">
              <div className="mb-1.5 flex items-center gap-1.5">
                <Lightbulb size={13} className="text-[var(--gold)]" />
                <span className="text-[0.7rem] font-extrabold">{t('WJ coach suggests', 'Trener WJ proponuje')}</span>
              </div>
              <div className="space-y-1.5">
                {hint.suggestions.slice(0, 4).map((suggestion, index) => (
                  <button
                    key={`${callLabel(suggestion.call, lang)}-${index}`}
                    type="button"
                    className="flex w-full items-start gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-solid)] p-2 text-left transition hover:border-[var(--accent)]"
                    onClick={() => void chooseCall(suggestion.call)}
                  >
                    <span className="grid h-7 min-w-8 place-items-center rounded-md bg-[var(--accent-soft)] px-1 font-display text-[0.9rem] font-semibold text-[var(--accent)]">{callLabel(suggestion.call, lang)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1">
                        <span className="text-[0.73rem] font-extrabold">{lang === 'pl' ? suggestion.explanationPl : suggestion.explanation}</span>
                        {suggestion.alert && <span className="text-[var(--gold)]">!</span>}
                      </span>
                      <span className="mt-0.5 block text-[0.6rem] faint">{suggestion.rule} · {Math.round((suggestion.confidence ?? 0.7) * 100)}%</span>
                    </span>
                    <ChevronRight size={13} className="mt-1.5 shrink-0 text-[var(--faint)]" />
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[0.6rem] faint">{t('Tap a suggestion to bid it. You can always choose another allowed call.', 'Dotknij propozycji, aby ją zalicytować. Zawsze możesz wybrać inną dozwoloną odzywkę.')}</p>
            </div>
          )}

          {auctionTurn ? (
            <div className="mt-2 rounded-2xl bg-[linear-gradient(155deg,#0f5a49,#07362c)] p-2.5 shadow-inner">
              <div className="bid-grid">
                {[1, 2, 3, 4, 5, 6, 7].flatMap((level) =>
                  STRAINS.map((strain) => {
                    const choice: Call = { type: 'bid', level, strain };
                    const allowed = legalKeys.has(callKey(choice));
                    return (
                      <button
                        key={`${level}${strain}`}
                        type="button"
                        className={cn('bid-btn', (strain === 'H' || strain === 'D') && 'red')}
                        disabled={!allowed}
                        onClick={() => void chooseCall(choice)}
                      >
                        {level}<span className="suit-sym">{strainLabel(strain, lang)}</span>
                      </button>
                    );
                  })
                )}
              </div>
              <div className="bid-special mt-1.5">
                <button type="button" className="bid-btn pass-btn" onClick={() => void chooseCall({ type: 'pass' })}>{t('Pass', 'Pas')}</button>
                <button type="button" className="bid-btn x-btn" disabled={!legalKeys.has('X')} onClick={() => void chooseCall({ type: 'double' })}>X</button>
                <button type="button" className="bid-btn xx-btn" disabled={!legalKeys.has('XX')} onClick={() => void chooseCall({ type: 'redouble' })}>XX</button>
                <button type="button" className="bid-btn" onClick={() => void requestHint()} disabled={hintLoading}>
                  <Lightbulb size={12} /> {t('Hint', 'Podpowiedź')}
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-2 flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface-3)] px-3 py-2 text-[0.72rem] muted">
              <span className="spinner !h-3.5 !w-3.5" />
              {spectator
                ? t('You are watching the auction.', 'Oglądasz licytację.')
                : t(`Waiting for ${room.seats[activeSeat ?? viewerSeat].name ?? activeSeat ?? 'the table'} to call.`, `Czekamy na odzywkę: ${room.seats[activeSeat ?? viewerSeat].name ?? activeSeat ?? 'stół'}.`)}
            </div>
          )}
        </section>
      )}

      {board.status === 'play' && play && (
        <>
          {hint && hint.cards && hint.cards.length > 0 && (
            <section className="panel mt-2 p-3">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Lightbulb size={14} className="text-[var(--gold)]" />
                  <span className="text-[0.74rem] font-extrabold">{t('Coach’s cards', 'Karty trenera')}</span>
                  <span className="chip !py-0 !text-[0.54rem]">{hint.cards[0]?.rule}</span>
                </div>
                <button type="button" className="text-[var(--faint)]" onClick={() => setHint(null)} aria-label={t('Close', 'Zamknij')}><X size={14} /></button>
              </div>
              <div className="space-y-1.5">
                {hint.cards.map((entry, index) => (
                  <button
                    key={cardKey(entry.card)}
                    type="button"
                    className="flex w-full items-center gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--surface-3)] p-2 text-left hover:border-[var(--accent)]"
                    onClick={() => {
                      const isDummy = play?.currentPlayer === play?.dummy;
                      void attemptPlay(entry.card, Boolean(isDummy));
                    }}
                  >
                    <PlayingCard card={entry.card} static style={{ '--card-w': '1.9rem' } as CSSProperties} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.72rem] font-extrabold">{index === 0 ? `${t('Best', 'Najlepsza')}: ` : ''}{lang === 'pl' ? entry.explanationPl : entry.explanation}</p>
                      <p className="mt-0.5 text-[0.6rem] faint">{entry.rule} · {Math.round(entry.confidence * 100)}%</p>
                    </div>
                    {index === 0 && <span className="chip gold !py-0 !text-[0.52rem]">★</span>}
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {board.status === 'scored' && board.result && (
        <section className="panel mt-3 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="section-label">{t('Board result', 'Wynik rozdania')} · {board.boardNumber}</p>
              <h2 className="display-md mt-0.5">{contractLabel(board.result.contract, lang)}</h2>
              <p className="mt-1 text-[0.78rem] muted">
                {countLabel(board.result.tricksTaken, lang, 'trick', 'tricks', 'lewa', 'lewy', 'lew')} · {board.result.made ? t('contract made', 'kontrakt wygrany') : t('contract defeated', 'kontrakt obłożony')}
                {board.result.passedOut ? ` · ${t('passed out', 'odpasowane')}` : ''}
              </p>
            </div>
            <div className="text-right">
              <p className={cn('font-display text-[2.1rem] font-semibold leading-none', board.result.score >= 0 ? 'text-[var(--accent)]' : 'text-[var(--danger)]')}>
                {board.result.score > 0 ? '+' : ''}{board.result.score}
              </p>
              <p className="text-[0.6rem] font-extrabold uppercase tracking-wider faint">{t('declarer side', 'strona rozgrywającego')}</p>
            </div>
          </div>
          {board.result.breakdown.length > 0 && (
            <div className="mt-3 grid gap-x-4 sm:grid-cols-2">
              {board.result.breakdown.map((line, index) => (
                <div key={`${line.label}-${index}`} className="flex items-center justify-between border-b border-[var(--line)] py-1 text-[0.7rem] last:border-0">
                  <span className="muted">{lang === 'pl' ? line.labelPl : line.label}</span>
                  <span className="font-extrabold">{line.points > 0 ? '+' : ''}{line.points}</span>
                </div>
              ))}
            </div>
          )}
          {board.allHands && (
            <div className="mt-3">
              <p className="section-label">{t('The full deal', 'Całe rozdanie')}</p>
              <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                {SEATS.map((seat) => (
                  <div key={seat} className="rounded-xl border border-[var(--line)] bg-[var(--surface-3)] p-2">
                    <div className="mb-1 flex items-center gap-1.5">
                      <span className="text-[0.62rem] font-black text-[var(--accent)]">{seat}</span>
                      <span className="truncate text-[0.65rem] font-bold faint">{room.seats[seat].name ?? t('Open', 'Wolne')}</span>
                      {board.result?.contract?.declarer === seat && <span className="chip !py-0 !text-[0.5rem]">{t('declarer', 'rozgrywający')}</span>}
                    </div>
                    <div className="flex flex-wrap gap-0.5">
                      {sortCards(board.allHands![seat]).map((card) => (
                        <PlayingCard key={cardKey(card)} card={card} static style={{ '--card-w': '1.6rem' } as CSSProperties} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      <Drawer open={chatOpen} onClose={() => setChatOpen(false)} title={t('Table chat', 'Czat stołu')} side="right">
        <ChatPanel room={room} className="h-full min-h-[50dvh]" />
      </Drawer>

      <Drawer open={scoreOpen} onClose={() => setScoreOpen(false)} title={t('Scoreboard', 'Wyniki')} side="right">
        <ScoreBoard room={room} />
      </Drawer>

      <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} title={t('Table menu', 'Menu stołu')} side="right">
        <div className="space-y-3">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-3)] p-3">
            <p className="text-[0.68rem] font-extrabold faint">{t('Invite', 'Zaproś')}</p>
            <div className="mt-1.5 flex gap-1.5">
              <button type="button" className="btn btn-secondary btn-sm flex-1" onClick={copyLink}><Link2 size={13} /> {t('Copy link', 'Kopiuj link')}</button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={copyCode}><Copy size={13} /> {room.code}</button>
            </div>
            {profile && onlinePlayers.length > 0 && (
              <div className="mt-2">
                <p className="mb-1 text-[0.62rem] faint">{t('Invite an online player', 'Zaproś gracza online')}</p>
                <div className="flex flex-wrap gap-1">
                  {onlinePlayers.slice(0, 5).map((player) => (
                    <button key={player.id} type="button" className="chip hover:border-[var(--accent)]" onClick={() => void invitePlayer(player.id, room.code)}>
                      <Avatar name={player.displayName} seed={player.avatarSeed} size="sm" className="!h-5 !w-5 !text-[0.55rem]" />
                      {player.displayName}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1">
            <button type="button" className="btn btn-ghost w-full !justify-start" onClick={() => navigate('/tutorial')}><BookOpen size={15} /> {t('Tutorial', 'Samouczek')}</button>
            <button type="button" className="btn btn-ghost w-full !justify-start" onClick={() => navigate('/settings')}><Settings size={15} /> {t('Settings', 'Ustawienia')}</button>
            {!spectator && play?.status === 'playing' && (
              <>
                <button type="button" className="btn btn-ghost w-full !justify-start" onClick={() => { setMenuOpen(false); setClaimOpen(true); }} disabled={!playTurn}><Hand size={15} /> {t('Claim tricks', 'Zgłoś roszczenie')}</button>
                <button type="button" className="btn btn-ghost w-full !justify-start !text-[var(--danger)]" onClick={() => { setMenuOpen(false); setConcedeOpen(true); }} disabled={Boolean(undoRequest)}><Flag size={15} /> {t('Concede deal', 'Poddaj rozdanie')}</button>
              </>
            )}
          </div>

          <div className="border-t border-[var(--line)] pt-2">
            <button
              type="button"
              className="btn btn-danger w-full"
              onClick={() => {
                leaveRoom();
                navigate('/rooms');
              }}
            >
              <ArrowLeft size={15} /> {t('Leave the table', 'Opuść stół')}
            </button>
            <p className="mt-1.5 text-center text-[0.6rem] faint">{t('Your seat is held if you reconnect during a match.', 'Twoje miejsce zostanie zachowane, jeśli połączysz się ponownie w trakcie meczu.')}</p>
          </div>
        </div>
      </Drawer>

      <Modal
        open={claimOpen}
        onClose={() => setClaimOpen(false)}
        title={t('Claim the remaining tricks', 'Zgłoś pozostałe lewy')}
        subtitle={t('The claim is shown to every other player and starts only when they all accept. If anyone rejects it, play continues.', 'Roszczenie zobaczą wszyscy pozostali gracze i zacznie obowiązywać dopiero, gdy wszyscy je przyjmą. Jeśli ktoś je odrzuci, gra toczy się dalej.')}
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => setClaimOpen(false)}>{t('Cancel', 'Anuluj')}</button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={claimBusy}
              onClick={async () => {
                if (claimBusy) return;
                setClaimBusy(true);
                try {
                  await claim(claimTricks);
                  setClaimOpen(false);
                } finally {
                  setClaimBusy(false);
                }
              }}
            >
              <Hand size={15} /> {t('Claim', 'Zgłoś')} {claimTricks}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-[0.82rem] muted">
            {t(`There are ${countLabel(remaining, lang, 'trick', 'tricks', 'lewa', 'lewy', 'lew')} left. How many will your side take?`, `Pozostało ${countLabel(remaining, lang, 'trick', 'tricks', 'lewa', 'lewy', 'lew')}. Ile weźmie Twoja strona?`)}
          </p>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={remaining}
              value={claimTricks}
              onChange={(event) => setClaimTricks(Number(event.target.value))}
              className="w-full accent-[var(--accent)]"
            />
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] font-display text-[1.2rem] font-semibold text-[var(--accent)]">{claimTricks}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[remaining, Math.ceil(remaining / 2), Math.max(0, target - declarerTricks)].filter((value, index, array) => value >= 0 && value <= remaining && array.indexOf(value) === index).map((value) => (
              <button key={value} type="button" className="chip" onClick={() => setClaimTricks(value)}>{countLabel(value, lang, 'trick', 'tricks', 'lewa', 'lewy', 'lew')}</button>
            ))}
          </div>
        </div>
      </Modal>

      <Modal
        open={concedeOpen}
        onClose={() => setConcedeOpen(false)}
        title={t('Concede this deal?', 'Poddaj to rozdanie?')}
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => setConcedeOpen(false)}>{t('Keep playing', 'Graj dalej')}</button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={Boolean(undoRequest) || concedeBusy}
              onClick={async () => {
                if (concedeBusy) return;
                setConcedeBusy(true);
                try {
                  await concede();
                  setConcedeOpen(false);
                } finally {
                  setConcedeBusy(false);
                }
              }}
            >
              <Flag size={15} /> {t('Concede', 'Poddaj')}
            </button>
          </div>
        }
      >
        <p className="text-[0.84rem] leading-relaxed muted">
          {t('The remaining tricks go to the other side and the board is scored immediately. There is no undo.', 'Pozostałe lewy przechodzą na drugą stronę, a rozdanie jest natychmiast rozliczane. Nie ma cofnięcia.')}
        </p>
      </Modal>
    </div>
  );
}

function nextSeatBy(seat: Seat, offset: number): Seat {
  return SEATS[(SEATS.indexOf(seat) + offset + 4) % 4]!;
}

type TableDirection = 'top' | 'bottom' | 'left' | 'right';

function trickDirection(anchor: Seat, seat: Seat, dummy?: Seat | null): TableDirection {
  return dummy && seat === dummy ? 'top' : seatPosition(anchor, seat);
}

function trickFlyVars(kind: 'enter' | 'exit', direction: TableDirection): CSSProperties {
  const vertical = kind === 'enter' ? 3.6 : 5.2;
  const horizontal = kind === 'enter' ? 5.2 : 7.2;
  switch (direction) {
    case 'top':
      return { [`--${kind}-x`]: '0rem', [`--${kind}-y`]: `-${vertical}rem` } as CSSProperties;
    case 'bottom':
      return { [`--${kind}-x`]: '0rem', [`--${kind}-y`]: `${vertical}rem` } as CSSProperties;
    case 'left':
      return { [`--${kind}-x`]: `-${horizontal}rem`, [`--${kind}-y`]: '0rem' } as CSSProperties;
    case 'right':
      return { [`--${kind}-x`]: `${horizontal}rem`, [`--${kind}-y`]: '0rem' } as CSSProperties;
  }
}

function callKey(call: Call): string {
  if (call.type === 'bid') return `${call.level}${call.strain}`;
  if (call.type === 'pass') return 'P';
  if (call.type === 'double') return 'X';
  return 'XX';
}

function ScoreBoard({ room }: { room: RoomView }) {
  const { t, lang } = useLang();
  const game = room.game;
  if (!game) return null;
  const board = game.board;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        {(['NS', 'EW'] as const).map((side) => (
          <div key={side} className="rounded-xl border border-[var(--line)] bg-[var(--surface-3)] p-3">
            <p className="text-[0.62rem] font-black uppercase tracking-wider faint">{sideLabel(side, lang)}</p>
            <p className="font-display text-[1.9rem] font-semibold leading-none">{game.scores[side]}</p>
            <p className="mt-1 text-[0.6rem] faint">{t('games', 'gry')}: {game.games[side]} · {t('partscores', 'częściówki')}: {game.legs[side]}</p>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between text-[0.7rem]">
        <span className="muted">{scoringLabel(game.mode, lang)}</span>
        <span className="chip">{game.boardsPlayed}/{game.boards.length} {t('boards', 'rozdań')}</span>
      </div>
      <div className="overflow-hidden rounded-xl border border-[var(--line)]">
        {game.boards.map((entry) => {
          const result = entry.result;
          const current = board?.index === entry.index;
          return (
            <div key={entry.index} className={cn('flex items-center gap-2 border-b border-[var(--line)] px-3 py-2 last:border-0', current && 'bg-[var(--accent-soft)]')}>
              <span className="w-5 text-center text-[0.68rem] font-black faint">{entry.boardNumber}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[0.72rem] font-extrabold">{entry.contract ? contractLabel(entry.contract, lang) : entry.status === 'scored' ? t('Passed out', 'Odpasowane') : t('In progress', 'W trakcie')}</p>
                <p className="text-[0.58rem] faint">{entry.dealer} · {vulnerabilityLabel(entry.vulnerability, lang)}</p>
              </div>
              <span className={cn('text-[0.72rem] font-extrabold', result && result.score < 0 ? 'text-[var(--danger)]' : result ? 'text-[var(--accent)]' : 'text-[var(--faint)]')}>
                {result ? (result.score > 0 ? `+${result.score}` : result.score) : '—'}
              </span>
            </div>
          );
        })}
      </div>
      {board?.result && (
        <div>
          <p className="section-label">{t('Current board breakdown', 'Punkty bieżącego rozdania')}</p>
          <div className="mt-1">
            {board.result.breakdown.map((line, index) => (
              <div key={`${line.label}-${index}`} className="score-row">
                <span className="muted">{lang === 'pl' ? line.labelPl : line.label}</span>
                <span className="font-extrabold">{line.points > 0 ? '+' : ''}{line.points}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="wj-note">
        {t(
          'Chicago carries partscores between the four deals; rubber continues until one side wins two games. The scoreboard is authoritative — it comes from the server engine.',
          'Chicago przenosi częściówki między czterema rozdaniami; rober trwa do dwóch wygranych gier. Tablica wyników jest wiążąca — pochodzi z silnika serwera.'
        )}
      </div>
      <p className="text-center text-[0.62rem] faint">{t('Match ID', 'ID meczu')}: {game.matchId.slice(0, 12)}</p>
    </div>
  );
}
