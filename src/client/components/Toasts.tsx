import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../store';
import { useLang } from '../i18n';

export function Toasts() {
  const toast = useApp((state) => state.toast);
  const invite = useApp((state) => state.invite);
  const dismissToast = useApp((state) => state.dismissToast);
  const dismissInvite = useApp((state) => state.dismissInvite);
  const joinRoom = useApp((state) => state.joinRoom);
  const navigate = useNavigate();
  const { t } = useLang();

  const icon =
    toast?.kind === 'error' ? <XCircle size={17} className="text-[var(--danger)]" /> :
    toast?.kind === 'success' ? <CheckCircle2 size={17} className="text-[var(--accent)]" /> :
    <Info size={17} className="text-[var(--gold)]" />;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[90]">
      <div className="mx-auto flex w-full max-w-md flex-col gap-2 px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-6">
        <AnimatePresence>
          {invite && (
            <motion.div
              key="invite"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              className="pointer-events-auto panel-solid flex items-center gap-3 p-3"
            >
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">✦</div>
              <div className="min-w-0 flex-1">
                <p className="text-[0.8rem] font-extrabold">
                  {t(`${invite.fromName} invites you to play`, `${invite.fromName} zaprasza do gry`)}
                </p>
                <p className="truncate text-[0.7rem] muted">{invite.roomName} · {invite.code}</p>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={async () => {
                  const ok = await joinRoom(invite.code);
                  dismissInvite();
                  if (ok) navigate(`/room/${invite.code}`);
                }}
              >
                {t('Join', 'Dołącz')}
              </button>
              <button type="button" className="icon-btn !h-8 !w-8" onClick={dismissInvite} aria-label={t('Dismiss', 'Zamknij')}>
                <X size={14} />
              </button>
            </motion.div>
          )}
          {toast && (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              className={`toast pointer-events-auto ${toast.kind}`}
            >
              {icon}
              <span className="flex-1">{toast.text}</span>
              {toast.action && toast.actionLabel && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    toast.action?.();
                    dismissToast();
                  }}
                >
                  {toast.actionLabel}
                </button>
              )}
              <button type="button" className="icon-btn !h-7 !w-7 !border-0" onClick={dismissToast} aria-label={t('Dismiss', 'Zamknij')}>
                <X size={14} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
