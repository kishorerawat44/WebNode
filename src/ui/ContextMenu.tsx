/**
 * Context menu (§8): positioned at the pointer, closes on outside click,
 * Escape, scroll or after an action. Disabled items explain why.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from './cn';

export interface MenuItem {
  id: string;
  label: string;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  onSelect: () => void;
}

export type MenuEntry = MenuItem | 'separator';

interface ContextMenuProps {
  x: number;
  y: number;
  items: MenuEntry[];
  onClose: () => void;
  children?: ReactNode;
  label?: string;
}

export function ContextMenu({ x, y, items, onClose, children, label = 'Context menu' }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);

  // Keep the menu inside the window.
  const left = Math.min(x, (typeof window !== 'undefined' ? window.innerWidth : 1e4) - 240);
  const top = Math.min(y, (typeof window !== 'undefined' ? window.innerHeight : 1e4) - (children ? 360 : items.length * 30 + 12));

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      className="fixed z-50 min-w-52 overflow-hidden rounded-panel border border-border-strong bg-elevated py-1 text-sm shadow-xl"
      style={{ left: Math.max(4, left), top: Math.max(4, top) }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
      {items.map((item, i) =>
        item === 'separator' ? (
          <div key={`sep-${i}`} className="my-1 border-t border-border-base" role="separator" />
        ) : (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            title={item.disabled ? item.disabledReason : undefined}
            className={cn(
              'flex w-full items-center justify-between gap-6 px-3 py-1 text-left hover:bg-hover disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent',
              item.danger ? 'text-danger' : 'text-text-primary',
            )}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
          >
            <span>{item.label}</span>
            {item.shortcut && <span className="text-xs text-text-muted">{item.shortcut}</span>}
          </button>
        ),
      )}
    </div>
  );
}
