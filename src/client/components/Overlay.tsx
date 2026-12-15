import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '../lib';
import { useLang } from '../i18n';

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

let openDialogs = 0;
let previousOverflow = '';

function lockPage(): void {
  if (openDialogs === 0) {
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.getElementById('root')?.setAttribute('inert', '');
  }
  openDialogs += 1;
}

function unlockPage(): void {
  openDialogs = Math.max(0, openDialogs - 1);
  if (openDialogs !== 0) return;
  document.body.style.overflow = previousOverflow;
  document.getElementById('root')?.removeAttribute('inert');
}

function useDialogFocus<T extends HTMLElement>(open: boolean, onClose: () => void, container: RefObject<T | null>): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    lockPage();
    const focusFirst = () => {
      const node = container.current;
      if (!node) return;
      const target = node.querySelector<HTMLElement>(FOCUSABLE) ?? node;
      target.focus();
    };
    const timer = window.setTimeout(focusFirst, 30);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const node = container.current;
      if (!node) return;
      const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)]
        .filter((item) => item.offsetParent !== null || item === document.activeElement);
      if (items.length === 0) {
        event.preventDefault();
        node.focus();
        return;
      }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !node.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !node.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      unlockPage();
      previous?.focus();
    };
  }, [open, container]);
}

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
  const cardRef = useRef<HTMLDivElement>(null);
  useDialogFocus(open, onClose, cardRef);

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
              ref={cardRef}
              role="dialog"
              aria-modal="true"
              aria-label={title}
              tabIndex={-1}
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
  const panelRef = useRef<HTMLElement>(null);
  useDialogFocus(open, onClose, panelRef);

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
              ref={panelRef}
              className={cn('drawer', side === 'right' ? 'drawer-right' : 'drawer-bottom')}
              initial={side === 'right' ? { x: '100%' } : { y: '100%' }}
              animate={side === 'right' ? { x: 0 } : { y: 0 }}
              exit={side === 'right' ? { x: '100%' } : { y: '100%' }}
              transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
              role="dialog"
              aria-modal="true"
              aria-label={title}
              tabIndex={-1}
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
