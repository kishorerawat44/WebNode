import { usePromptStore } from '../core/store/promptStore';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';

/**
 * Unsaved-changes guard (§8: modals only for destructive flows). Shown
 * before New, Open, Close Project and closing the window when the open
 * project has unsaved changes. Esc / overlay click = Cancel.
 */
export function UnsavedChangesDialog() {
  const prompt = usePromptStore((s) => s.unsaved);
  const answer = usePromptStore((s) => s.answerUnsaved);
  if (!prompt) return null;

  return (
    <Dialog
      title="Unsaved changes"
      role="alertdialog"
      testId="unsaved-changes-dialog"
      onClose={() => answer('cancel')}
      footer={
        <>
          <Button variant="ghost" onClick={() => answer('cancel')}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => answer('discard')}>
            Don’t Save
          </Button>
          <Button variant="primary" autoFocus onClick={() => answer('save')}>
            Save
          </Button>
        </>
      }
    >
      <p className="text-sm text-text-secondary">
        “{prompt.projectName}” has unsaved changes. Save them before {prompt.action}?
      </p>
    </Dialog>
  );
}
