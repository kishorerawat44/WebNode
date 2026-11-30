import { useEffect, useState } from 'react';
import { Dialog } from '../../ui/Dialog';
import { Button } from '../../ui/Button';

interface NewProjectDialogProps {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string) => Promise<boolean>;
}

/**
 * New Project dialog (§5.1, workflow step 1). Validates the name, calls
 * the real create action, and reports failures inline.
 */
export function NewProjectDialog({ open, onClose, onCreate }: NewProjectDialogProps) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (open) {
      setName('');
      setError(null);
      setCreating(false);
    }
  }, [open]);

  if (!open) return null;

  async function submit() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a project name.');
      return;
    }
    setCreating(true);
    setError(null);
    const ok = await onCreate(trimmed);
    setCreating(false);
    if (ok) {
      onClose();
    } else {
      setError('Could not create the project. Check the file dialog selection and try again.');
    }
  }

  return (
    <Dialog
      title="New Project"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={creating}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={creating}>
            {creating ? 'Creating…' : 'Create'}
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
          if (event.key === 'Enter') submit();
        }}
        placeholder="My 3D website"
        className="mt-2 w-full rounded-control border border-border-base bg-canvas px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent"
      />
      {error && (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  );
}
