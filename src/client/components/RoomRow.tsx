import { useNavigate } from 'react-router-dom';
import { Eye, Globe2, Lock, UserRound, Users } from 'lucide-react';
import type { RoomSummary } from '../../shared/protocol';
import { useApp } from '../store';
import { useLang } from '../i18n';
import { cn, scoringLabel } from '../lib';

export function RoomRow({ room }: { room: RoomSummary }) {
  const navigate = useNavigate();
  const joinRoom = useApp((state) => state.joinRoom);
  const { t, lang } = useLang();
  const full = room.players > 0 && room.humans > 0 && room.status !== 'lobby';

  return (
    <div className="room-row">
      <div
        className={cn(
          'grid h-10 w-10 shrink-0 place-items-center rounded-xl border',
          room.visibility === 'private'
            ? 'border-[var(--line)] bg-[var(--surface-3)] text-[var(--faint)]'
            : 'border-[color-mix(in_srgb,var(--accent)_25%,transparent)] bg-[var(--accent-soft)] text-[var(--accent)]'
        )}
      >
        {room.visibility === 'private' ? <Lock size={17} /> : <Globe2 size={17} />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-[0.86rem] font-extrabold">{room.name}</p>
          {room.status === 'playing' && <span className="chip accent !py-0.5 text-[0.58rem]">{t('Live', 'W grze')}</span>}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[0.66rem] faint">
          <span className="inline-flex items-center gap-1"><UserRound size={11} /> {room.hostName}</span>
          <span className="inline-flex items-center gap-1"><Users size={11} /> {room.humans}</span>
          {room.spectators > 0 && <span className="inline-flex items-center gap-1"><Eye size={11} /> {room.spectators}</span>}
          <span>{scoringLabel(room.scoringMode, lang)}</span>
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className="font-mono text-[0.7rem] font-bold tracking-[0.16em] text-[var(--faint)]">{room.code}</span>
        <button
          type="button"
          className={cn('btn btn-sm', room.status === 'playing' ? 'btn-secondary' : 'btn-primary')}
          onClick={async () => {
            const ok = await joinRoom(room.code, room.status === 'playing' || room.humans >= 4);
            if (ok) navigate(`/room/${room.code}`);
          }}
        >
          {room.status === 'playing' || room.humans >= 4 ? t('Watch', 'Oglądaj') : t('Join', 'Dołącz')}
        </button>
      </div>
    </div>
  );
}
