import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from './cn';

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** Width preset: sm = 24rem, md = 28rem (both clamp to the window). */
  width?: 'sm' | 'md';
  /** ARIA role: 'alertdialog' for destructive confirmations. */
  role?: 'dialog' | 'alertdialog';
  /** Optional test id on the dialog panel. */
  testId?: string;
}

/**
 * Modal dialog for focused flows (§8, §12): New Project, Save As, Settings,
 * confirmations. Esc and overlay click close it.
 *
 * Sizing (Milestone 3.1R, finding A): the panel is `max-w-sm`/`max-w-md`
 * (24rem / 28rem container tokens) but never wider than the window minus a
 * 1rem margin, and never taller than the window — the body scrolls instead.
 * Focus moves into the dialog on open and returns to the previously
 * focused element on close.
 */
export function Dialog({ title, onClose, children, footer, width = 'sm', role = 'dialog', testId }: DialogProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  // Captured during the first render: `autoFocus` inside the dialog moves
  // focus before effects run, so an effect would see the dialog's field.
  const [opener] = useState(() =>
    typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    // Respect an autoFocus field inside; otherwise focus the panel itself.
    if (!panelRef.current?.contains(document.activeElement)) panelRef.current?.focus();
    return () => {
      if (opener && opener.isConnected) opener.focus();
    };
  }, [opener]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-testid={testId}
        className={cn(
          'flex max-h-full w-full flex-col rounded-overlay border border-border-base bg-panel shadow-2xl outline-none',
          width === 'sm' ? 'max-w-sm' : 'max-w-md',
        )}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border-base px-4 py-3">
          <h2 id={titleId} className="text-sm font-semibold text-text-primary">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
            className="rounded-control p-1 text-text-secondary hover:bg-hover hover:text-text-primary"
          >
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto px-4 py-4">{children}</div>
        {footer && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border-base px-4 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
