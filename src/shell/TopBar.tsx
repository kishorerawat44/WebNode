import { Bot, Bug, Redo2, Save, Settings, Undo2, Hexagon } from 'lucide-react';
import { openBugReport, useErrorLog } from '../diagnostics/errorLog';
import { useDocumentStore } from '../core/store/documentStore';
import { useSessionStore } from '../core/store/sessionStore';
import { saveCurrentProject } from '../core/files/fileActions';
import { WORKSPACES } from '../workspaces/registry';
import { cn } from '../ui/cn';
import { IconButton } from '../ui/IconButton';
import { FileMenu } from './FileMenu';
import { ProjectNameField } from './ProjectNameField';

/**
 * Top bar (§4.1): brand, File menu, project name + save status, workspace
 * tabs, undo/redo, AI chat, settings, quick save. Every control is wired to the store.
 */
export function TopBar() {
  const document = useDocumentStore((s) => s.document);
  const dirty = useDocumentStore((s) => s.dirty);
  const saving = useDocumentStore((s) => s.busy === 'saving');
  const busy = useDocumentStore((s) => s.busy !== null);
  const undo = useDocumentStore((s) => s.undo);
  const redo = useDocumentStore((s) => s.redo);
  const canUndo = useDocumentStore((s) => s.canUndo);
  const canRedo = useDocumentStore((s) => s.canRedo);
  const workspace = useSessionStore((s) => s.workspace);
  const setWorkspace = useSessionStore((s) => s.setWorkspace);
  const setSettingsOpen = useSessionStore((s) => s.setSettingsOpen);
  const setRightDockTab = useSessionStore((s) => s.setRightDockTab);
  const unseenErrors = useErrorLog((s) => s.unseen);

  const saveStatus = saving
    ? { label: 'Saving…', className: 'text-text-secondary' }
    : dirty
      ? { label: 'Unsaved changes', className: 'text-warning' }
      : document
        ? { label: 'Saved', className: 'text-success' }
        : null;

  return (
    <header className="flex h-12 items-center gap-2 border-b border-border-base bg-panel px-3">
      {/* Brand */}
      <div className="flex items-center gap-2 pr-2">
        <Hexagon size={20} className="text-accent" aria-hidden="true" />
        <span className="text-sm font-semibold tracking-wide text-text-primary">NODEWEB</span>
      </div>

      <FileMenu />

      {/* Project name + save status */}
      <div className="flex min-w-0 items-center gap-2 border-l border-border-base pl-3">
        <ProjectNameField />
        {saveStatus && <span className={cn('shrink-0 text-xs', saveStatus.className)}>{saveStatus.label}</span>}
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
        <IconButton label="Undo (Ctrl+Z)" disabledReason="nothing to undo" size={16} onClick={undo} disabled={!canUndo}>
          <Undo2 size={16} />
        </IconButton>
        <IconButton label="Redo (Ctrl+Y)" disabledReason="nothing to redo" size={16} onClick={redo} disabled={!canRedo}>
          <Redo2 size={16} />
        </IconButton>
      </div>

      {/* AI chat (opens the Chat tab of the right dock) */}
      {document && (
        <IconButton label="AI Chat — edit the project by talking to an AI" size={16} onClick={() => setRightDockTab('chat')}>
          <Bot size={16} />
        </IconButton>
      )}

      {/* Bug report (badge = errors since the report was last opened) */}
      <span className="relative inline-flex">
        <IconButton label={unseenErrors ? `Report a problem — ${unseenErrors} new error${unseenErrors === 1 ? '' : 's'}` : 'Report a problem'} size={16} onClick={openBugReport}>
          <Bug size={16} className={unseenErrors ? 'text-danger' : undefined} />
        </IconButton>
        {unseenErrors > 0 && (
          <span aria-hidden="true" className="pointer-events-none absolute -right-0.5 -top-0.5 min-w-[14px] rounded-full bg-danger px-1 text-center font-numeric text-[9px] leading-[14px] text-white">
            {unseenErrors > 99 ? '99+' : unseenErrors}
          </span>
        )}
      </span>

      {/* Settings */}
      <IconButton label="Settings" size={16} onClick={() => setSettingsOpen(true)}>
        <Settings size={16} />
      </IconButton>

      {/* Quick save (the full action is also on Ctrl+S) */}
      {document && (
        <IconButton
          label="Save (Ctrl+S)"
          size={16}
          disabled={busy}
          disabledReason="a file operation is in progress"
          onClick={() => void saveCurrentProject()}
        >
          <Save size={16} />
        </IconButton>
      )}
    </header>
  );
}
