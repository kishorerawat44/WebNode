import type { ReactNode } from 'react';
import { cn } from './cn';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  /** Optional action row (real actions only — never decorative buttons). */
  action?: ReactNode;
  className?: string;
}

/**
 * Empty state (§11): a helpful call-to-action, never a blank void.
 * Used by every workspace that has no data yet.
 */
export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex h-full flex-col items-center justify-center gap-3 p-8 text-center',
        className,
      )}
    >
      <div className="text-text-muted" aria-hidden="true">
        {icon}
      </div>
      <div>
        <h3 className="text-base font-semibold text-text-primary">{title}</h3>
        <p className="mx-auto mt-1 max-w-md text-sm text-text-secondary">{description}</p>
      </div>
      {action}
    </div>
  );
}
