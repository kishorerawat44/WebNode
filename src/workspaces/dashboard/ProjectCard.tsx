import { Folder, Trash2 } from 'lucide-react';
import type { ProjectSummary } from '../../core/persistence/types';
import { cn } from '../../ui/cn';

interface ProjectCardProps {
  project: ProjectSummary;
  onOpen: (project: ProjectSummary) => void;
  onDelete: (project: ProjectSummary) => void;
}

/** Project card (§5.1): name, modified date, counts; hover reveals actions. */
export function ProjectCard({ project, onOpen, onDelete }: ProjectCardProps) {
  const modified = new Date(project.modified).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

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
          <Folder size={24} />
        </div>
        <h3 className="text-sm font-semibold text-text-primary">{project.name}</h3>
        <p className="mt-0.5 text-xs text-text-muted">{modified}</p>
        <p className="mt-1 font-numeric text-xs text-text-secondary">
          {project.counts.scenes} scenes · {project.counts.sections} sections ·{' '}
          {project.counts.nodes} nodes
        </p>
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
        <button
          type="button"
          onClick={() => onDelete(project)}
          aria-label={`Delete project ${project.name}`}
          title={`Delete ${project.name}`}
          className="ml-auto rounded-control p-1 text-text-muted hover:bg-hover hover:text-danger"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}
