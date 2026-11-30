import { useSessionStore } from '../core/store/sessionStore';
import { cn } from '../ui/cn';
import { IconButton } from '../ui/IconButton';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { WORKSPACES } from '../workspaces/registry';

/**
 * Left rail (§4.1) — context-sensitive tool area for the active
 * workspace, collapsible to icon-only. Each workspace's tools live in
 * its own toolbar; the rail says so rather than showing fake tools.
 */
export function LeftRail() {
  const collapsed = useSessionStore((s) => s.leftRailCollapsed);
  const toggleLeftRail = useSessionStore((s) => s.toggleLeftRail);
  const workspace = useSessionStore((s) => s.workspace);
  const entry = WORKSPACES.find((item) => item.id === workspace);
  const label = entry?.tooltip ?? 'current';

  return (
    <aside
      className={cn(
        'flex shrink-0 flex-col border-r border-border-base bg-panel transition-[width]',
        collapsed ? 'w-12' : 'w-52',
      )}
    >
      <div className="flex h-9 items-center justify-between px-2">
        <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-text-muted">
          Tools
        </span>
        <IconButton
          label={collapsed ? 'Expand tool rail' : 'Collapse tool rail'}
          size={14}
          onClick={toggleLeftRail}
        >
          {collapsed ? <PanelLeftOpen size={14} /> : <PanelLeftClose size={14} />}
        </IconButton>
      </div>
      <div className="flex-1 p-2">
        {collapsed ? (
          entry && (
            <span className="flex justify-center text-text-muted" title={`${label} — tools are in the workspace toolbar`}>
              <entry.icon size={16} aria-label={label} />
            </span>
          )
        ) : (
          <p className="px-1 text-xs leading-relaxed text-text-muted">
            No extra tools here yet — the {label.toLowerCase()} tools are in the toolbar at the top of the workspace.
          </p>
        )}
      </div>
    </aside>
  );
}
