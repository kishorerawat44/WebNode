import type { ReactNode } from 'react';
import { cn } from './cn';

export interface TabItem {
  id: string;
  label: string;
  icon?: ReactNode;
}

interface TabsProps {
  items: TabItem[];
  active: string;
  onChange: (id: string) => void;
  className?: string;
}

/** Tab list for dock panels (§12: default / active states). */
export function Tabs({ items, active, onChange, className }: TabsProps) {
  return (
    <div role="tablist" className={cn('flex items-center gap-0.5 border-b border-border-base', className)}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          onClick={() => onChange(item.id)}
          aria-selected={active === item.id}
          className={cn(
            'inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs transition-colors',
            active === item.id
              ? 'border-accent text-text-primary'
              : 'border-transparent text-text-secondary hover:text-text-primary',
          )}
        >
          {item.icon}
          {item.label}
        </button>
      ))}
    </div>
  );
}
