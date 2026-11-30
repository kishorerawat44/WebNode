/**
 * Node palette: search across label, description, keywords and port names,
 * grouped by category. Used as the side palette and as the quick-add popup
 * (context menu / double-click / Shift+A).
 */
import { useMemo, useState, type KeyboardEvent } from 'react';
import { Search } from 'lucide-react';
import type { AnyNodeDefinition } from '../../engine/lab';
import { CATEGORY_COLORS, CATEGORY_LABELS, nodeRegistry } from '../../engine/registry';
import { cn } from '../../ui/cn';

const ORDER = ['input', 'd3', 'animation', 'effects', 'logic', 'output'];

export function groupNodes(defs: readonly AnyNodeDefinition[]): [string, AnyNodeDefinition[]][] {
  const groups = new Map<string, AnyNodeDefinition[]>();
  for (const d of defs) groups.set(d.category, [...(groups.get(d.category) ?? []), d]);
  for (const list of groups.values()) list.sort((a, b) => a.label.localeCompare(b.label));
  return ORDER.filter((c) => groups.has(c)).map((c) => [c, groups.get(c) ?? []]);
}

interface NodePaletteProps {
  onPick: (type: string) => void;
  autoFocus?: boolean;
  compact?: boolean;
  onClose?: () => void;
}

export function NodePalette({ onPick, autoFocus, compact, onClose }: NodePaletteProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const results = useMemo(() => nodeRegistry().search(query), [query]);
  const groups = useMemo(() => groupNodes(results), [results]);
  const flat = groups.flatMap(([, list]) => list);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(flat.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && flat[active]) {
      onPick(flat[active].type);
    } else if (e.key === 'Escape') {
      onClose?.();
    }
  };

  return (
    <div className={cn('flex min-h-0 flex-col', compact ? 'max-h-80' : 'h-full')} data-testid="node-palette">
      <div className="flex items-center gap-1.5 border-b border-border-base px-2 py-1.5">
        <Search size={14} className="text-text-muted" />
        <input
          autoFocus={autoFocus}
          aria-label="Search nodes"
          placeholder="Search nodes…"
          className="min-w-0 flex-1 bg-transparent text-sm text-text-primary placeholder:text-text-muted focus:outline-none"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto py-1" role="listbox" aria-label="Nodes">
        {flat.length === 0 && <p className="px-3 py-4 text-xs text-text-muted">No node matches “{query}”.</p>}
        {groups.map(([category, list]) => (
          <div key={category} className="mb-1">
            <div className="flex items-center gap-1.5 px-3 pt-1.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wide text-text-muted">
              <span className="size-2 rounded-full" style={{ background: CATEGORY_COLORS[category] }} />
              {CATEGORY_LABELS[category] ?? category}
            </div>
            {list.map((def) => {
              const index = flat.indexOf(def);
              return (
                <button
                  key={def.type}
                  type="button"
                  role="option"
                  aria-selected={index === active}
                  title={`${def.description}\n\nWhen to use: ${def.docs.whenToUse}`}
                  className={cn(
                    'flex w-full flex-col items-start px-3 py-1 text-left hover:bg-hover',
                    index === active && 'bg-hover',
                  )}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => onPick(def.type)}
                >
                  <span className="text-sm text-text-primary">{def.label}</span>
                  {!compact && <span className="line-clamp-1 text-[11px] text-text-muted">{def.description}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
