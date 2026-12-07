import { useState } from 'react';
import { Dialog } from '../../ui/Dialog';
import { Button } from '../../ui/Button';
import type { BackendKind } from '../../core/persistence/types';
import type { FileOpResult } from '../../core/store/documentStore';
import type { ProjectTemplate } from '../../core/files/fileActions';
import { cn } from '../../ui/cn';

const TEMPLATES: { id: ProjectTemplate; label: string; description: string }[] = [
  { id: 'blank', label: 'Blank project', description: 'An empty page and an empty 3D scene.' },
  {
    id: 'demo',
    label: 'NOVA Orb demo site',
    description: 'A finished 10-page product launch with a live 3D hero, scroll motion, animation, interactions and 10 images. Explore it to learn how a site is built.',
  },
];

interface NewProjectDialogProps {
  /** Active persistence backend — decides how the location is chosen. */
  backendKind: BackendKind;
  onClose: () => void;
  /** Create the project; resolves with the file-operation result. */
  onCreate: (name: string, template: ProjectTemplate) => Promise<FileOpResult>;
  /** Message of the last failed operation, shown when creation fails. */
  getError: () => string | null;
}

/**
 * New Project dialog (§5.1, workflow step 1). Asks for the project name
 * and the starting point (blank, or the NOVA Orb demo site,
 * docs/PRESETS.md); on desktop the file location is chosen next in the
 * native save dialog (cancelling it returns here without an error).
 */
export function NewProjectDialog({ backendKind, onClose, onCreate, getError }: NewProjectDialogProps) {
  const [name, setName] = useState('');
  const [template, setTemplate] = useState<ProjectTemplate>('blank');
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  async function submit() {
    if (creating) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a project name.');
      return;
    }
    setCreating(true);
    setError(null);
    const result = await onCreate(trimmed, template);
    setCreating(false);
    if (result === 'ok') onClose();
    else if (result === 'failed') setError(getError() ?? 'Could not create the project.');
    // 'cancelled' (location dialog dismissed) and 'unavailable': stay open quietly.
  }

  return (
    <Dialog
      title="New Project"
      testId="new-project-dialog"
      onClose={() => {
        if (!creating) onClose();
      }}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={creating}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void submit()} disabled={creating}>
            {creating ? 'Creating…' : backendKind === 'tauri' ? 'Choose Location…' : 'Create'}
          </Button>
        </>
      }
    >
      <label className="block text-sm font-medium text-text-secondary" htmlFor="new-project-name">
        Project name
      </label>
      <input
        id="new-project-name"
        autoFocus
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') void submit();
        }}
        placeholder="My 3D website"
        maxLength={120}
        className="mt-2 w-full rounded-control border border-border-base bg-canvas px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent"
      />
      <fieldset className="mt-4">
        <legend className="text-sm font-medium text-text-secondary">Start from</legend>
        <div className="mt-2 grid gap-2" role="radiogroup" aria-label="Start from">
          {TEMPLATES.map((t) => (
            <label
              key={t.id}
              className={cn(
                'flex cursor-pointer items-start gap-2 rounded-control border px-3 py-2',
                template === t.id ? 'border-accent bg-accent-soft' : 'border-border-base hover:bg-hover',
              )}
            >
              <input type="radio" name="new-project-template" className="mt-1" checked={template === t.id} onChange={() => setTemplate(t.id)} disabled={creating} />
              <span>
                <span className="block text-sm font-medium text-text-primary">{t.label}</span>
                <span className="block text-xs text-text-muted">{t.description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="mt-2 text-xs text-text-muted">
        {backendKind === 'tauri'
          ? 'Next, choose the folder and file name for the project file.'
          : 'The project is stored in this browser’s project storage.'}
      </p>
      {error && (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  );
}
