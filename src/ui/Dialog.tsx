import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from './cn';

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** Width preset. */
  width?: 'sm' | 'md';
}

/**
 * Modal dialog for focused flows (§12). Used for New Project, Settings,
 * and later multi-step flows (export). Esc and overlay click close it.
 */
export function Dialog({ title, onClose, children, footer, width = 'sm' }: DialogProps) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'w-full rounded-overlay border border-border-base bg-panel shadow-2xl',
          width === 'sm' ? 'max-w-sm' : 'max-w-md',
        )}
      >
        <div className="flex items-center justify-between border-b border-border-base px-4 py-3">
          <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
            className="rounded-control p-1 text-text-secondary hover:bg-hover hover:text-text-primary"
          >
            <X size={16} />
          </button>
        </div>
        <div className="px-4 py-4">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-border-base px-4 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
