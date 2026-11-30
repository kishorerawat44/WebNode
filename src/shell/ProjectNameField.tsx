import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { useDocumentStore } from '../core/store/documentStore';

/**
 * Project name in the top bar (§4.1) with inline rename. Renaming is a
 * document edit: committing creates exactly one undo entry and marks the
 * project unsaved; an unchanged or empty name is not an edit. Enter or
 * leaving the field commits, Esc cancels. While typing, text-editing keys
 * (Ctrl+Z, Ctrl+A, …) act on the field, never on the document (§9.1).
 */
export function ProjectNameField() {
  const name = useDocumentStore((s) => s.document?.meta.name ?? null);
  const setProjectName = useDocumentStore((s) => s.setProjectName);
  const [draft, setDraft] = useState<string | null>(null);

  if (name === null) {
    return <span className="truncate text-sm text-text-muted">No project open</span>;
  }

  function commit() {
    if (draft === null) return;
    const next = draft.trim();
    setDraft(null);
    if (next && next !== name) setProjectName(next);
  }

  if (draft !== null) {
    return (
      <input
        aria-label="Project name"
        autoFocus
        value={draft}
        maxLength={120}
        onChange={(event) => setDraft(event.target.value)}
        onFocus={(event) => event.currentTarget.select()}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            setDraft(null);
          }
        }}
        className="w-48 rounded-control border border-accent bg-canvas px-2 py-0.5 text-sm text-text-primary"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => setDraft(name)}
      title="Rename project"
      aria-label={`Project name: ${name}. Rename project`}
      className="group inline-flex min-w-0 items-center gap-1.5 rounded-control px-1 py-0.5 text-sm text-text-primary hover:bg-hover"
    >
      <span className="truncate">{name}</span>
      <Pencil size={12} className="shrink-0 text-text-muted opacity-0 group-hover:opacity-100" aria-hidden="true" />
    </button>
  );
}
