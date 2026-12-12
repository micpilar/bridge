import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Loader2, SearchX, Spade } from 'lucide-react';
import { useApp } from '../store';
import { useLang } from '../i18n';
import { LobbyRoom } from '../components/LobbyRoom';
import { GameTable } from '../components/GameTable';
import { MatchSummary } from '../components/MatchSummary';

export function RoomPage() {
  const { code = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const room = useApp((state) => state.room);
  const connection = useApp((state) => state.connection);
  const joinRoom = useApp((state) => state.joinRoom);
  const { t } = useLang();
  const clean = code.trim().toUpperCase();
  const spectate = params.get('spectate') === '1';
  const [state, setState] = useState<'joining' | 'joined' | 'failed'>('joining');
  const [failure, setFailure] = useState('');
  const attempted = useRef('');

  useEffect(() => {
    if (!clean) {
      setState('failed');
      setFailure(t('There is no room code in this link.', 'Ten link nie zawiera kodu stołu.'));
      return;
    }
    if (room?.code === clean) {
      setState('joined');
      return;
    }
    if (connection !== 'online') {
      attempted.current = '';
      setState('joining');
      return;
    }
    const key = `${clean}:${spectate ? 'watch' : 'play'}`;
    if (attempted.current === key) return;
    attempted.current = key;
    setState('joining');
    void joinRoom(clean, spectate).then((ok) => {
      if (ok) {
        setState('joined');
      } else {
        setState('failed');
        setFailure(
          t(
            'That table is no longer open. It may have finished, or the code may be wrong.',
            'Ten stół nie jest już otwarty. Mógł się zakończyć albo kod jest błędny.'
          )
        );
      }
    });
  }, [clean, room?.code, connection, spectate, joinRoom, t]);

  useEffect(() => {
    if (room?.code === clean && state !== 'joined') setState('joined');
  }, [room?.code, clean, state]);

  if (state === 'failed') {
    return (
      <div className="pt-6 md:pt-10">
        <div className="panel mx-auto max-w-xl p-8 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <SearchX size={22} />
          </span>
          <h1 className="display-md mt-4">{t('No table at that code.', 'Brak stołu o tym kodzie.')}</h1>
          <p className="mx-auto mt-2 max-w-sm text-[0.84rem] leading-relaxed muted">{failure}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button type="button" className="btn btn-primary" onClick={() => navigate('/rooms')}>
              <Spade size={15} /> {t('Browse open tables', 'Przeglądaj otwarte stoły')}
            </button>
            <Link to="/" className="btn btn-secondary">
              <ArrowLeft size={15} /> {t('Back home', 'Wróć do domu')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (state === 'joining' || !room || room.code !== clean) {
    return (
      <div className="grid min-h-[50dvh] place-items-center">
        <div className="flex flex-col items-center gap-2 text-center">
          <Loader2 size={26} className="animate-spin text-[var(--accent)]" />
          <p className="text-[0.82rem] font-extrabold">{t('Taking a seat…', 'Zajmujemy miejsce…')}</p>
          <p className="text-[0.72rem] faint">
            {connection === 'online'
              ? t('Joining the table.', 'Dołączamy do stołu.')
              : t('Waiting for the live connection.', 'Czekamy na połączenie z serwerem.')}
          </p>
          <button type="button" className="btn btn-ghost btn-sm mt-1" onClick={() => navigate('/rooms')}>
            {t('Back to the lobby', 'Wróć do poczekalni')}
          </button>
        </div>
      </div>
    );
  }

  if (room.status === 'finished' && room.game) {
    return <MatchSummary room={room} />;
  }

  if (room.status === 'playing') {
    return <GameTable room={room} />;
  }

  return (
    <div className="pt-4 md:pt-6">
      <LobbyRoom room={room} />
    </div>
  );
}
