import { useSessionStore } from '../core/store/sessionStore';
import { cn } from '../ui/cn';
import { IconButton } from '../ui/IconButton';
import { PanelLeftClose, PanelLeftOpen, Shapes } from 'lucide-react';
import { defaultPresetKind, PresetLibrary } from './PresetLibrary';

/**
 * Left rail (§4.1): the preset library (docs/PRESETS.md), opened on the
 * presets that fit the active workspace. Collapsible to icon-only; each
 * workspace's own tools stay in its toolbar.
 */
export function LeftRail() {
  const collapsed = useSessionStore((s) => s.leftRailCollapsed);
  const toggleLeftRail = useSessionStore((s) => s.toggleLeftRail);
  const workspace = useSessionStore((s) => s.workspace);

  return (
    <aside
      className={cn('flex min-h-0 shrink-0 flex-col border-r border-border-base bg-panel transition-[width]', collapsed ? 'w-12' : 'w-60')}
      aria-label="Presets"
    >
      <div className="flex h-9 items-center justify-between px-2">
        {!collapsed && <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-text-muted">Presets</span>}
        <IconButton label={collapsed ? 'Expand presets' : 'Collapse presets'} size={14} onClick={toggleLeftRail}>
          {collapsed ? <PanelLeftOpen size={14} /> : <PanelLeftClose size={14} />}
        </IconButton>
      </div>
      <div className="flex min-h-0 flex-1 flex-col p-2 pt-0">
        {collapsed ? (
          <button type="button" className="flex justify-center rounded-control py-1 text-text-muted hover:bg-hover hover:text-text-primary" title="Presets: drag-and-drop sections, 3D objects and interactions" aria-label="Open presets" onClick={toggleLeftRail}>
            <Shapes size={16} />
          </button>
        ) : (
          <PresetLibrary key={workspace} initialKind={defaultPresetKind(workspace)} />
        )}
      </div>
    </aside>
  );
}
