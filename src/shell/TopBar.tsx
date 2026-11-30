import { Redo2, Save, Settings, Undo2, Hexagon } from 'lucide-react';
import { useDocumentStore } from '../core/store/documentStore';
import { useSessionStore } from '../core/store/sessionStore';
import { useToastStore } from '../core/store/toastStore';
import { WORKSPACES } from '../workspaces/registry';
import { cn } from '../ui/cn';
import { IconButton } from '../ui/IconButton';

/**
 * Top bar (§4.1): brand, project name + save status, workspace tabs,
 * undo/redo, settings. Every control is wired to the store.
 */
export function TopBar() {
  const document = useDocumentStore((s) => s.document);
  const dirty = useDocumentStore((s) => s.dirty);
  const saving = useDocumentStore((s) => s.saving);
  const undo = useDocumentStore((s) => s.undo);
  const redo = useDocumentStore((s) => s.redo);
  const canUndo = useDocumentStore((s) => s.canUndo());
  const canRedo = useDocumentStore((s) => s.canRedo());
  const workspace = useSessionStore((s) => s.workspace);
  const setWorkspace = useSessionStore((s) => s.setWorkspace);
  const setSettingsOpen = useSessionStore((s) => s.setSettingsOpen);
  const pushToast = useToastStore((s) => s.push);

  const saveStatus = saving
    ? { label: 'Saving…', className: 'text-text-secondary' }
    : dirty
      ? { label: 'Unsaved changes', className: 'text-warning' }
      : document
        ? { label: 'Saved', className: 'text-success' }
        : { label: 'No project', className: 'text-text-muted' };

  return (
    <header className="flex h-12 items-center gap-2 border-b border-border-base bg-panel px-3">
      {/* Brand */}
      <div className="flex items-center gap-2 pr-2">
        <Hexagon size={20} className="text-accent" aria-hidden="true" />
        <span className="text-sm font-semibold tracking-wide text-text-primary">NODEWEB</span>
      </div>

      {/* Project name + save status */}
      <div className="flex min-w-0 items-center gap-2 border-l border-border-base pl-3">
        <span className="truncate text-sm text-text-primary" title={document?.meta.name ?? 'No project open'}>
          {document?.meta.name ?? 'No project open'}
        </span>
        <span className={cn('shrink-0 text-xs', saveStatus.className)}>{saveStatus.label}</span>
      </div>

      {/* Workspace tabs */}
      <nav className="ml-auto flex items-center gap-0.5" aria-label="Workspaces">
        {WORKSPACES.map((entry) => {
          const Icon = entry.icon;
          const active = workspace === entry.id;
          return (
            <button
              key={entry.id}
              type="button"
              title={entry.tooltip}
              aria-current={active ? 'page' : undefined}
              onClick={() => setWorkspace(entry.id)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-control px-2.5 py-1.5 text-xs transition-colors',
                active
                  ? 'bg-active text-text-primary'
                  : 'text-text-secondary hover:bg-hover hover:text-text-primary',
              )}
            >
              <Icon size={14} />
              {entry.label}
            </button>
          );
        })}
      </nav>

      {/* Undo / redo */}
      <div className="flex items-center gap-0.5 border-l border-border-base pl-2">
        <IconButton label="Undo (Ctrl+Z)" size={16} onClick={undo} disabled={!canUndo}>
          <Undo2 size={16} />
        </IconButton>
        <IconButton label="Redo (Ctrl+Y)" size={16} onClick={redo} disabled={!canRedo}>
          <Redo2 size={16} />
        </IconButton>
      </div>

      {/* Settings */}
      <IconButton label="Settings" size={16} onClick={() => setSettingsOpen(true)}>
        <Settings size={16} />
      </IconButton>

      {/* Quick save (the full action is also on Ctrl+S) */}
      {document && (
        <IconButton
          label="Save (Ctrl+S)"
          size={16}
          onClick={() => {
            void (async () => {
              const ok = await useDocumentStore.getState().saveProject();
              pushToast(ok ? 'success' : 'error', ok ? 'Project saved' : 'Save failed');
            })();
          }}
        >
          <Save size={16} />
        </IconButton>
      )}
    </header>
  );
}
