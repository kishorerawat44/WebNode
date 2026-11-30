import { AlertTriangle, Copy, Folder, Trash2, X } from 'lucide-react';
import type { ProjectRemoval, ProjectSummary } from '../../core/persistence/types';
import { cn } from '../../ui/cn';

interface ProjectCardProps {
  project: ProjectSummary;
  /** How removal works for the active backend (delete vs forget). */
  removal: ProjectRemoval;
  /** True when this project is the one currently open. */
  isOpen: boolean;
  onOpen: (project: ProjectSummary) => void;
  onRemove: (project: ProjectSummary) => void;
  onDuplicate?: (project: ProjectSummary) => void;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/**
 * Project card (§5.1): name, modified date, content counts (scene objects,
 * website elements, graph nodes — the real document collections), and the
 * file location on desktop. Unreadable projects stay listed with the
 * reason, so the user can see what happened and remove the entry.
 */
export function ProjectCard({ project, removal, isOpen, onOpen, onRemove, onDuplicate }: ProjectCardProps) {
  const modified =
    project.modified > 0
      ? new Date(project.modified).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
      : 'Unknown date';
  const removeLabel = removal === 'delete' ? `Delete project ${project.name}` : `Remove ${project.name} from recent projects`;
  const removeBlocked = removal === 'delete' && isOpen;

  return (
    <div
      className="group relative flex flex-col rounded-panel border border-border-base bg-panel p-4 transition-colors hover:border-border-strong"
      data-testid="project-card"
    >
      <button
        type="button"
        onClick={() => onOpen(project)}
        className="flex flex-1 flex-col items-start text-left"
        aria-label={`Open project ${project.name}`}
      >
        <div className="mb-3 flex h-16 w-full items-center justify-center rounded-panel border border-dashed border-border-base bg-canvas text-text-muted">
          {project.counts ? <Folder size={24} /> : <AlertTriangle size={24} className="text-warning" />}
        </div>
        <h3 className="flex w-full items-center gap-2 text-sm font-semibold text-text-primary">
          <span className="truncate">{project.name}</span>
          {isOpen && (
            <span className="shrink-0 rounded-control bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-accent">
              Open
            </span>
          )}
        </h3>
        <p className="mt-0.5 text-xs text-text-muted">Modified {modified}</p>
        {project.counts ? (
          <p className="mt-1 font-numeric text-xs text-text-secondary" data-testid="project-counts">
            {plural(project.counts.objects, 'object')} · {plural(project.counts.elements, 'element')} ·{' '}
            {plural(project.counts.nodes, 'node')}
          </p>
        ) : (
          <p className="mt-1 text-xs text-warning" role="note">
            Can’t be read: {project.unavailableReason ?? 'unknown problem'}
          </p>
        )}
        {project.path && (
          <p className="mt-1 w-full truncate text-[11px] text-text-muted" title={project.path}>
            {project.path}
          </p>
        )}
      </button>
      <div
        className={cn(
          'mt-3 flex gap-1 border-t border-border-base pt-3',
          'opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100',
        )}
      >
        <button
          type="button"
          onClick={() => onOpen(project)}
          className="rounded-control px-2 py-1 text-xs text-text-secondary hover:bg-hover hover:text-text-primary"
        >
          Open
        </button>
        {onDuplicate && project.counts && (
          <button
            type="button"
            onClick={() => onDuplicate(project)}
            aria-label={`Duplicate project ${project.name}`}
            title="Duplicate"
            className="rounded-control p-1 text-text-muted hover:bg-hover hover:text-text-primary"
          >
            <Copy size={14} />
          </button>
        )}
        <button
          type="button"
          onClick={() => onRemove(project)}
          disabled={removeBlocked}
          aria-label={removeLabel}
          title={removeBlocked ? 'Close this project before deleting it' : removeLabel}
          className="ml-auto rounded-control p-1 text-text-muted hover:bg-hover hover:text-danger disabled:cursor-not-allowed disabled:opacity-40"
        >
          {removal === 'delete' ? <Trash2 size={14} /> : <X size={14} />}
        </button>
      </div>
    </div>
  );
}
