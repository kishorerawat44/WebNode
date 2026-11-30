import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  children: ReactNode;
}

/**
 * Primary/secondary button (UI_UX_DESIGN.md §12). Implements the
 * universal states: default · hover · active · focus · disabled.
 */
export function Button({ variant = 'secondary', className, children, ...rest }: ButtonProps) {
  const variants: Record<ButtonVariant, string> = {
    primary: 'bg-accent text-canvas hover:bg-accent-press active:bg-accent-press font-medium',
    secondary:
      'bg-elevated text-text-primary border border-border-base hover:bg-hover active:bg-active',
    danger: 'bg-danger/90 text-white hover:bg-danger active:bg-danger',
    ghost: 'bg-transparent text-text-secondary hover:bg-hover active:bg-active',
  };
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-control px-3 py-1.5 text-sm transition-colors',
        'focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
