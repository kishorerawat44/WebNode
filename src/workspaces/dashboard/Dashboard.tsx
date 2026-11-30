import { useCallback, useEffect, useMemo, useState } from 'react';
import { FolderOpen, Plus, Search, Sparkles } from 'lucide-react';
import { useDocumentStore } from '../../core/store/documentStore';
import { useToastStore } from '../../core/store/toastStore';
import { getBackend } from '../../core/persistence/backend';
import { toPersistenceError } from '../../core/persistence/errors';
import type { ProjectSummary } from '../../core/persistence/types';
import {
  duplicateStoredProject,
  openProjectFromFile,
  openStoredProject,
  recoverProject,
  requestNewProject,
} from '../../core/files/fileActions';
import { clearRecovery, readRecovery, type RecoverySnapshot } from '../../core/store/sync';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { EmptyState } from '../../ui/EmptyState';
import { ProjectCard } from './ProjectCard';

/**
 * Project Dashboard (§5.1) — the app's welcome screen.
 *
 * Lists stored projects (browser storage) or recent project files
 * (desktop) from the active backend, opens them, creates new projects,
 * opens project files ("Open…"), and removes entries with confirmation:
 * browser storage deletes the project; on desktop the file stays on disk
 * and only the recent-projects entry is removed. States per §11: loading
 * skeleton, error with Retry, empty state, no search results.
 */
export function Dashboard() {
  const backend = getBackend();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [removeTarget, setRemoveTarget] = useState<ProjectSummary | null>(null);
  const [recovery, setRecovery] = useState<RecoverySnapshot | null>(() => readRecovery());

  const openRef = useDocumentStore((s) => s.projectRef);
  const busy = useDocumentStore((s) => s.busy !== null);
  const pushToast = useToastStore((s) => s.push);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setProjects(await getBackend().listProjects());
    } catch (err) {
      setError(toPersistenceError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((project) => project.name.toLowerCase().includes(q));
  }, [projects, query]);

  async function handleOpenFile() {
    const result = await openProjectFromFile();
    if (result === 'failed') await refresh();
  }

  async function handleRemove(project: ProjectSummary) {
    const ref = { id: project.id, name: project.name, path: project.path };
    setRemoveTarget(null);
    try {
      await backend.removeProject(ref);
      pushToast(
        'success',
        backend.removal === 'delete' ? `Deleted “${project.name}”` : `Removed “${project.name}” from recent projects`,
      );
    } catch (err) {
      pushToast('error', `Could not remove “${project.name}”: ${toPersistenceError(err).message}`);
    }
    await refresh();
  }

  async function handleDuplicate(project: ProjectSummary) {
    const result = await duplicateStoredProject({ id: project.id, name: project.name, path: project.path });
    if (result === 'ok') await refresh();
  }

  async function handleRecover(snapshot: RecoverySnapshot) {
    const result = await recoverProject(snapshot);
    if (result === 'ok' || result === 'failed') setRecovery(readRecovery());
  }

  // Recovery is only offered for a project that is not the one open right now.
  const showRecovery = recovery !== null && openRef?.id !== recovery.ref.id;
  const isForget = backend.removal === 'forget';
  const storageNotice = backend.storageNotice?.() ?? null;

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-base px-6 py-4">
        <div>
          <h1 className="text-base font-semibold text-text-primary">Projects</h1>
          <p className="text-xs text-text-muted">
            {isForget ? 'Recent project files on this computer' : 'Projects stored in this browser'}
          </p>
          {storageNotice && (
            <p role="status" data-testid="storage-notice" className="mt-1 max-w-xl text-xs text-warning">
              {storageNotice}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <Button onClick={() => void handleOpenFile()} disabled={busy}>
            <FolderOpen size={16} />
            Open…
          </Button>
          <Button variant="primary" onClick={() => void requestNewProject()} disabled={busy}>
            <Plus size={16} />
            New Project
          </Button>
        </div>
      </div>

      {showRecovery && recovery && (
        <div
          role="alert"
          data-testid="recovery-banner"
          className="flex flex-wrap items-center gap-3 border-b border-border-base bg-accent-soft px-6 py-2 text-sm"
        >
          <span className="text-text-primary">
            Unsaved changes to “{recovery.ref.name}” from {new Date(recovery.savedAt).toLocaleString()} can be recovered.
          </span>
          <div className="ml-auto flex gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                clearRecovery();
                setRecovery(null);
              }}
            >
              Discard
            </Button>
            <Button variant="primary" onClick={() => void handleRecover(recovery)} disabled={busy}>
              Recover
            </Button>
          </div>
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-6">
        {loading ? (
          <div aria-busy="true" aria-live="polite" data-testid="dashboard-loading">
            <span className="sr-only">Loading projects…</span>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-hidden="true">
              {[0, 1, 2].map((key) => (
                <div key={key} className="h-44 animate-pulse rounded-panel border border-border-base bg-panel" />
              ))}
            </div>
          </div>
        ) : error ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <p className="max-w-md text-sm text-danger" role="alert">
              Could not load projects: {error}
            </p>
            <Button onClick={() => void refresh()}>Retry</Button>
          </div>
        ) : projects.length === 0 ? (
          <EmptyState
            icon={<Sparkles size={48} strokeWidth={1.5} />}
            title="No projects yet — create your first project."
            description="Build an interactive, cinematic 3D website visually, with nodes, and without writing code. You can also open an existing NODEWEB project file."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => void handleOpenFile()} disabled={busy}>
                  <FolderOpen size={16} />
                  Open…
                </Button>
                <Button variant="primary" onClick={() => void requestNewProject()} disabled={busy}>
                  <Plus size={16} />
                  Create your first project
                </Button>
              </div>
            }
          />
        ) : (
          <>
            <div className="mb-4 flex items-center gap-2">
              <div className="relative max-w-xs flex-1">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search projects…"
                  aria-label="Search projects"
                  className="w-full rounded-control border border-border-base bg-elevated py-1.5 pl-8 pr-3 text-sm text-text-primary placeholder:text-text-muted focus:border-accent"
                />
              </div>
              <span className="font-numeric text-xs text-text-muted">
                {filtered.length} of {projects.length}
              </span>
            </div>
            {filtered.length === 0 ? (
              <p className="text-sm text-text-secondary">No projects match “{query}”.</p>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {filtered.map((project) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    removal={backend.removal}
                    isOpen={openRef?.id === project.id}
                    onOpen={(p) => void openStoredProject({ id: p.id, name: p.name, path: p.path })}
                    onRemove={setRemoveTarget}
                    onDuplicate={(p) => void handleDuplicate(p)}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {removeTarget && (
        <Dialog
          title={isForget ? 'Remove from recent projects?' : 'Delete project?'}
          role="alertdialog"
          testId="remove-project-dialog"
          onClose={() => setRemoveTarget(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setRemoveTarget(null)}>
                Cancel
              </Button>
              <Button variant="danger" onClick={() => void handleRemove(removeTarget)} data-testid="confirm-delete">
                {isForget ? 'Remove' : 'Delete'}
              </Button>
            </>
          }
        >
          <p className="text-sm text-text-secondary">
            {isForget ? (
              <>
                “{removeTarget.name}” will be removed from this list. The project file stays on disk
                {removeTarget.path ? ` at ${removeTarget.path}` : ''}.
              </>
            ) : (
              <>“{removeTarget.name}” will be permanently deleted from browser storage. This cannot be undone.</>
            )}
          </p>
        </Dialog>
      )}
    </div>
  );
}
