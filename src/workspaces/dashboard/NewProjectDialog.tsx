import { useState } from 'react';
import { Dialog } from '../../ui/Dialog';
import { Button } from '../../ui/Button';
import type { BackendKind } from '../../core/persistence/types';
import type { FileOpResult } from '../../core/store/documentStore';

interface NewProjectDialogProps {
  /** Active persistence backend — decides how the location is chosen. */
  backendKind: BackendKind;
  onClose: () => void;
  /** Create the project; resolves with the file-operation result. */
  onCreate: (name: string) => Promise<FileOpResult>;
  /** Message of the last failed operation, shown when creation fails. */
  getError: () => string | null;
}

/**
 * New Project dialog (§5.1, workflow step 1). Asks for the project name;
 * on desktop the file location is chosen next in the native save dialog
 * (cancelling it returns here without an error). Starter templates are not
 * offered: they do not exist yet, and the design forbids controls without
 * a purpose (§8).
 */
export function NewProjectDialog({ backendKind, onClose, onCreate, getError }: NewProjectDialogProps) {
  const [name, setName] = useState('');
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
    const result = await onCreate(trimmed);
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
