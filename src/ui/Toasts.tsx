import { CheckCircle2, Info, XCircle } from 'lucide-react';
import { useToastStore } from '../core/store/toastStore';
import { cn } from './cn';

/** Toast container — transient feedback (§8). Bottom-right stack. */
export function Toasts() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  return (
    <div className="pointer-events-none fixed bottom-10 right-4 z-60 flex w-72 flex-col gap-2">
      {toasts.map((toast) => {
        const icon =
          toast.kind === 'success' ? (
            <CheckCircle2 size={16} className="text-success" />
          ) : toast.kind === 'error' ? (
            <XCircle size={16} className="text-danger" />
          ) : (
            <Info size={16} className="text-accent" />
          );
        return (
          <div
            key={toast.id}
            role={toast.kind === 'error' ? 'alert' : 'status'}
            className={cn(
              'pointer-events-auto flex items-center gap-2 rounded-panel border border-border-base bg-elevated px-3 py-2 text-sm shadow-lg',
              toast.kind === 'error' && 'border-danger/40',
            )}
          >
            {icon}
            <span className="flex-1 text-text-primary">{toast.message}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(toast.id)}
              className="text-text-muted hover:text-text-primary"
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
