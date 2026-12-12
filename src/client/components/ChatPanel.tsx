import { useEffect, useRef, useState } from 'react';
import { Send, SmilePlus } from 'lucide-react';
import type { RoomView } from '../../shared/protocol';
import { useApp } from '../store';
import { useLang } from '../i18n';
import { Avatar } from './Avatar';
import { cn } from '../lib';

const EMOTES: Array<{ en: string; pl: string }> = [
  { en: 'Nice bid!', pl: 'Dobra odzywka!' },
  { en: 'Well played!', pl: 'Dobra rozgrywka!' },
  { en: 'Good luck!', pl: 'Powodzenia!' },
  { en: 'Thank you!', pl: 'Dziękuję!' },
  { en: 'Oops!', pl: 'Ups!' },
  { en: 'Well defended!', pl: 'Dobra obrona!' }
];

export function ChatPanel({ room, className }: { room: RoomView; className?: string }) {
  const sendChat = useApp((state) => state.sendChat);
  const { t, lang } = useLang();
  const [text, setText] = useState('');
  const [showEmotes, setShowEmotes] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [room.chat.length]);

  const submit = () => {
    const clean = text.trim();
    if (!clean) return;
    sendChat(clean);
    setText('');
  };

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div className="chat-list min-h-0 flex-1 overflow-y-auto px-1 py-1">
        {room.chat.length === 0 && (
          <p className="px-2 py-6 text-center text-[0.73rem] faint">{t('Say hello to the table.', 'Przywitaj się ze stołem.')}</p>
        )}
        {room.chat.map((message) => {
          if (message.seat === 'system') {
            return (
              <div key={message.id} className="chat-bubble system text-center">
                {lang === 'pl' ? message.textPl ?? message.text : message.text}
              </div>
            );
          }
          const isSelf = room.yourSeat !== 'spectator' && room.yourSeat === message.seat;
          return (
            <div key={message.id} className={cn('chat-bubble', isSelf && 'self')}>
              <div className="chat-meta">
                <span>{message.name}</span>
                {message.seat !== 'spectator' && <span className="chip !px-1.5 !py-0 !text-[0.55rem]">{message.seat}</span>}
                {message.seat === 'spectator' && <span className="chip !px-1.5 !py-0 !text-[0.55rem]">{t('spectator', 'widz')}</span>}
                {message.emote && <span className="text-[var(--gold)]">✦</span>}
              </div>
              <p className={cn(message.emote && 'font-display text-[0.95rem] italic text-[var(--gold)]')}>{message.text}</p>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {showEmotes && (
        <div className="flex flex-wrap gap-1 border-t border-[var(--line)] px-2 py-2">
          {EMOTES.map((emote) => (
            <button
              key={emote.en}
              type="button"
              className="chip hover:border-[var(--accent)]"
              onClick={() => {
                sendChat(lang === 'pl' ? emote.pl : emote.en, true);
                setShowEmotes(false);
              }}
            >
              {lang === 'pl' ? emote.pl : emote.en}
            </button>
          ))}
        </div>
      )}

      <div className="chat-input-row">
        <button type="button" className={cn('icon-btn shrink-0', showEmotes && 'active')} onClick={() => setShowEmotes((value) => !value)} aria-label={t('Emotes', 'Emotikony')}>
          <SmilePlus size={16} />
        </button>
        <input
          className="input !py-2 text-[0.82rem]"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={t('Message the table…', 'Napisz do stołu…')}
          maxLength={220}
          onKeyDown={(event) => {
            if (event.key === 'Enter') submit();
          }}
        />
        <button type="button" className="btn btn-primary !px-3" onClick={submit} disabled={!text.trim()} aria-label={t('Send', 'Wyślij')}>
          <Send size={15} />
        </button>
      </div>
    </div>
  );
}

export function ChatPreview({ room }: { room: RoomView }) {
  const last = [...room.chat].reverse().find((message) => message.seat !== 'system');
  if (!last) return null;
  return (
    <div className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface-3)] px-2.5 py-1.5">
      <Avatar name={last.name} seed={last.name} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="text-[0.6rem] font-extrabold faint">{last.name}</p>
        <p className="truncate text-[0.72rem]">{last.emote ? `✦ ${last.text}` : last.text}</p>
      </div>
    </div>
  );
}
