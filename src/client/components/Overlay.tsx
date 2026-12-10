import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '../lib';
import { useLang } from '../i18n';

export function Overlay({ children }: { children: ReactNode }) {
  return createPortal(children, document.body);
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  wide = false
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const { t } = useLang();
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  return (
    <Overlay>
      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-[80] grid place-items-center p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div className="absolute inset-0 bg-[rgba(3,16,12,0.62)]" onClick={onClose} />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={title}
              className={cn('modal-card relative', wide && '!w-[min(40rem,calc(100vw-2rem))]')}
              initial={{ opacity: 0, y: 10, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.99 }}
              transition={{ duration: 0.16, ease: [0.2, 0.8, 0.2, 1] }}
            >
              {(title || subtitle) && (
                <div className="flex items-start justify-between gap-4 border-b border-[var(--line)] p-5 pb-4">
                  <div>
                    {title && <h2 className="display-md">{title}</h2>}
                    {subtitle && <p className="mt-1 text-[0.82rem] muted">{subtitle}</p>}
                  </div>
                  <button type="button" className="icon-btn shrink-0" onClick={onClose} aria-label={t('Close', 'Zamknij')}>
                    <X size={17} />
                  </button>
                </div>
              )}
              <div className={cn('p-5', !title && 'pt-4')}>{children}</div>
              {footer && <div className="border-t border-[var(--line)] px-5 py-4">{footer}</div>}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </Overlay>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  children,
  side = 'right',
  footer
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  side?: 'right' | 'bottom';
  footer?: ReactNode;
}) {
  const { t } = useLang();
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <Overlay>
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              className="drawer-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
            />
            <motion.aside
              className={cn('drawer', side === 'right' ? 'drawer-right' : 'drawer-bottom')}
              initial={side === 'right' ? { x: '100%' } : { y: '100%' }}
              animate={side === 'right' ? { x: 0 } : { y: 0 }}
              exit={side === 'right' ? { x: '100%' } : { y: '100%' }}
              transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
              role="dialog"
              aria-modal="true"
              aria-label={title}
            >
              {title && (
                <div className="drawer-head">
                  <h2 className="text-base font-extrabold tracking-tight">{title}</h2>
                  <button type="button" className="icon-btn" onClick={onClose} aria-label={t('Close', 'Zamknij')}>
                    <X size={17} />
                  </button>
                </div>
              )}
              <div className="drawer-body">{children}</div>
              {footer}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </Overlay>
  );
}
