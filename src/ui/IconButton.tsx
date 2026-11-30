import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Tooltip label — every icon button carries its full name (§3.4, §14). */
  label: string;
  /** Icon size: 16 default, 20 for toolbars, 24 for empty states. */
  size?: number;
  /** Why the action is unavailable, shown in the tooltip when disabled (§8). */
  disabledReason?: string;
  children: ReactNode;
}

/**
 * Icon button with tooltip, disabled explanation, and the universal
 * states (§12). Icon-only actions always have a text equivalent.
 */
export function IconButton({
  label,
  size = 16,
  className,
  children,
  disabled,
  disabledReason,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={disabled ? `${label} — ${disabledReason ?? 'unavailable'}` : label}
      className={cn(
        'inline-flex items-center justify-center rounded-control text-text-secondary',
        'hover:bg-hover hover:text-text-primary active:bg-active',
        'focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40',
        className,
      )}
      style={{ width: size + 12, height: size + 12 }}
      disabled={disabled}
      {...rest}
    >
      <span style={{ width: size, height: size, display: 'inline-flex' }}>{children}</span>
    </button>
  );
}
