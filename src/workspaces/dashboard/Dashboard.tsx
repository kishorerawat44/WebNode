import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Search, Sparkles } from 'lucide-react';
import { useDocumentStore } from '../../core/store/documentStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { useToastStore } from '../../core/store/toastStore';
import { getBackend } from '../../core/persistence/backend';
import type { ProjectSummary } from '../../core/persistence/types';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { ProjectCard } from './ProjectCard';
import { NewProjectDialog } from './NewProjectDialog';

/**
 * Project Dashboard (§5.1) — the app's welcome screen.
 *
 * Real functionality: lists stored projects from the active persistence
 * backend, opens them into the editor, creates new projects, and deletes
 * projects (with confirmation). Filtering is real search over the list.
 */
export function Dashboard() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);

  const createProject = useDocumentStore((s) => s.createProject);
  const openProject = useDocumentStore((s) => s.openProject);
  const setWorkspace = useSessionStore((s) => s.setWorkspace);
  const newProjectRequest = useSessionStore((s) => s.newProjectRequest);
  const pushToast = useToastStore((s) => s.push);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setProjects(await getBackend().listProjects());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Ctrl+N requests the New Project dialog from anywhere in the app.
  useEffect(() => {
    if (newProjectRequest > 0) {
      setDialogOpen(true);
    }
  }, [newProjectRequest]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((project) => project.name.toLowerCase().includes(q));
  }, [projects, query]);

  async function handleCreate(name: string): Promise<boolean> {
    const ok = await createProject(name);
    if (ok) {
      pushToast('success', `Project “${name}” created`);
      // A new project opens ready to build: go to the website canvas.
      setWorkspace('canvas');
    }
    return ok;
  }

  async function handleOpen(project: ProjectSummary) {
    const ok = await openProject({ id: project.id, name: project.name, path: project.path });
    if (ok) {
      pushToast('success', `Opened “${project.name}”`);
      setWorkspace('canvas');
    } else {
      pushToast('error', `Could not open “${project.name}”`);
    }
  }

  async function handleDelete(project: ProjectSummary) {
    try {
      await getBackend().deleteProject({ id: project.id, name: project.name, path: project.path });
      pushToast('success', `Deleted “${project.name}”`);
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      pushToast('error', `Could not delete “${project.name}”: ${(err as Error).message}`);
      setDeleteTarget(null);
    }
  }

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 border-b border-border-base px-6 py-4">
        <div>
          <h1 className="text-base font-semibold text-text-primary">Projects</h1>
          <p className="text-xs text-text-muted">Create, open, and manage NODEWEB projects</p>
        </div>
        <Button variant="primary" onClick={() => setDialogOpen(true)}>
          <Plus size={16} />
          New Project
        </Button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-6">
        {loading ? (
          <div className="flex h-full items-center justify-center text-sm text-text-muted">
            Loading projects…
          </div>
        ) : error ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
            <Button onClick={() => void refresh()}>Retry</Button>
          </div>
        ) : projects.length === 0 ? (
          <EmptyState
            icon={<Sparkles size={48} strokeWidth={1.5} />}
            title="Welcome to NODEWEB"
            description="Create your first project to start building an interactive, cinematic 3D website — visually, with nodes, and without writing code."
            action={
              <Button variant="primary" onClick={() => setDialogOpen(true)}>
                <Plus size={16} />
                Create your first project
              </Button>
            }
          />
        ) : (
          <>
            <div className="mb-4 flex items-center gap-2">
              <div className="relative flex-1 max-w-xs">
                <Search
                  size={14}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted"
                />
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
                    onOpen={handleOpen}
                    onDelete={setDeleteTarget}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <NewProjectDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onCreate={handleCreate} />

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDeleteTarget(null);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={`Delete ${deleteTarget.name}`}
            className="w-full max-w-sm rounded-overlay border border-border-base bg-panel p-5 shadow-2xl"
          >
            <h2 className="text-sm font-semibold text-text-primary">Delete project?</h2>
            <p className="mt-2 text-sm text-text-secondary">
              “{deleteTarget.name}” will be permanently removed. This cannot be undone.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={() => void handleDelete(deleteTarget)}
                data-testid="confirm-delete"
              >
                Delete
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
