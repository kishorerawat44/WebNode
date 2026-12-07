import { useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { ValidationPanel } from '../workspaces/validation/ValidationPanel';
import { TimelineWorkspace } from '../workspaces/timeline/TimelineWorkspace';
import { useDocumentStore } from '../core/store/documentStore';
import { BOTTOM_DOCK_MAX, BOTTOM_DOCK_MIN, useSessionStore, type BottomPanel, type WorkspaceId } from '../core/store/sessionStore';
import { IconButton } from '../ui/IconButton';
import { cn } from '../ui/cn';

/** Editing workspaces that get the docked Timeline (the Timeline workspace already is one). */
export const TIMELINE_DOCK_WORKSPACES: readonly WorkspaceId[] = ['canvas', 'viewport3d', 'nodeEditor', 'assets'];

const LABELS: Record<BottomPanel, string> = { timeline: 'Timeline', validation: 'Validation' };

/**
 * Bottom dock (§4.1). In the editing workspaces it holds the Timeline
 * (the same component as the Timeline workspace, so scrubbing and Play
 * drive the scene you are looking at) and the Validation panel, as tabs.
 * Elsewhere it shows Validation only. It can be collapsed to its header
 * and resized by dragging its top edge; this is session UI state only.
 */
export function BottomDock() {
  const workspace = useSessionStore((s) => s.workspace);
  const panel = useSessionStore((s) => s.bottomPanel);
  const collapsed = useSessionStore((s) => s.bottomDockCollapsed);
  const height = useSessionStore((s) => s.bottomDockHeight);
  const setPanel = useSessionStore((s) => s.setBottomPanel);
  const toggle = useSessionStore((s) => s.toggleBottomDock);
  const setHeight = useSessionStore((s) => s.setBottomDockHeight);
  const hasDoc = useDocumentStore((s) => s.document !== null);
  const drag = useRef<{ y: number; h: number } | null>(null);

  const withTimeline = TIMELINE_DOCK_WORKSPACES.includes(workspace);
  if (!withTimeline) {
    return (
      <footer className="flex h-44 shrink-0 flex-col border-t border-border-base bg-panel" aria-label="Bottom dock" data-testid="bottom-dock">
        <div className="min-h-0 flex-1">
          <ValidationPanel />
        </div>
      </footer>
    );
  }

  const startResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (collapsed || e.button !== 0) return;
    e.preventDefault();
    drag.current = { y: e.clientY, h: height };
    const move = (ev: PointerEvent) => {
      if (drag.current) setHeight(drag.current.h + (drag.current.y - ev.clientY));
    };
    const up = () => {
      drag.current = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const resizeKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const stepPx = e.shiftKey ? 64 : 16;
    if (e.key === 'ArrowUp') setHeight(height + stepPx);
    else if (e.key === 'ArrowDown') setHeight(height - stepPx);
    else return;
    e.preventDefault();
  };

  return (
    <footer
      className="relative flex shrink-0 flex-col border-t border-border-base bg-panel"
      style={collapsed ? undefined : { height, maxHeight: '65vh' }}
      aria-label="Bottom dock"
      data-testid="bottom-dock"
      data-collapsed={collapsed}
    >
      {!collapsed && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize bottom panel"
          aria-valuemin={BOTTOM_DOCK_MIN}
          aria-valuemax={BOTTOM_DOCK_MAX}
          aria-valuenow={height}
          tabIndex={0}
          className="absolute inset-x-0 -top-1 z-10 h-2 cursor-ns-resize hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none"
          onPointerDown={startResize}
          onKeyDown={resizeKey}
          data-testid="bottom-dock-resize"
        />
      )}
      <div className="flex h-8 shrink-0 items-center gap-1 border-b border-border-base px-2">
        <div role="tablist" aria-label="Bottom panel" className="flex gap-0.5">
          {(Object.keys(LABELS) as BottomPanel[]).map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={panel === p}
              className={cn('rounded-control px-2 py-0.5 text-xs', panel === p && !collapsed ? 'bg-active font-medium text-accent' : 'text-text-secondary hover:bg-hover')}
              onClick={() => (panel === p && !collapsed ? toggle() : setPanel(p))}
            >
              {LABELS[p]}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <IconButton label={collapsed ? 'Show bottom panel' : 'Hide bottom panel'} size={14} onClick={toggle}>
          {collapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </IconButton>
      </div>
      {!collapsed && (
        <div className="min-h-0 flex-1" role="tabpanel" aria-label={LABELS[panel]}>
          {panel === 'validation' ? (
            <ValidationPanel />
          ) : hasDoc ? (
            <TimelineWorkspace />
          ) : (
            <p className="p-3 text-sm text-text-secondary">Open a project to animate it with keyframes.</p>
          )}
        </div>
      )}
    </footer>
  );
}
