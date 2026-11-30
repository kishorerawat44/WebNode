import { useState } from 'react';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import type { FileOpResult } from '../core/store/documentStore';

interface SaveAsDialogProps {
  currentName: string;
  onClose: () => void;
  onSave: (name: string) => Promise<FileOpResult>;
  getError: () => string | null;
}

/**
 * Save As dialog for browser storage (dev/preview). Browser storage has no
 * folders, so "location" is the stored entry and the user chooses its
 * name. On desktop, Save As uses the native save dialog instead.
 */
export function SaveAsDialog({ currentName, onClose, onSave, getError }: SaveAsDialogProps) {
  const [name, setName] = useState(`${currentName} copy`);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (saving) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a project name.');
      return;
    }
    setSaving(true);
    setError(null);
    const result = await onSave(trimmed);
    setSaving(false);
    if (result === 'ok') onClose();
    else if (result === 'failed') setError(getError() ?? 'Could not save the project.');
  }

  return (
    <Dialog
      title="Save Project As"
      testId="save-as-dialog"
      onClose={() => {
        if (!saving) onClose();
      }}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void submit()} disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <label className="block text-sm font-medium text-text-secondary" htmlFor="save-as-name">
        New project name
      </label>
      <input
        id="save-as-name"
        autoFocus
        value={name}
        onChange={(event) => setName(event.target.value)}
        onFocus={(event) => event.currentTarget.select()}
        onKeyDown={(event) => {
          if (event.key === 'Enter') void submit();
        }}
        maxLength={120}
        className="mt-2 w-full rounded-control border border-border-base bg-canvas px-3 py-2 text-sm text-text-primary focus:border-accent"
      />
      <p className="mt-2 text-xs text-text-muted">
        A copy is saved under the new name and becomes the open project. “{currentName}” keeps its
        last saved state.
      </p>
      {error && (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  );
}
