import { getBackend } from '../core/persistence/backend';
import { createNamedProject, saveProjectAsNamed } from '../core/files/fileActions';
import { useDocumentStore } from '../core/store/documentStore';
import { useSessionStore } from '../core/store/sessionStore';
import { NewProjectDialog } from '../workspaces/dashboard/NewProjectDialog';
import { SaveAsDialog } from './SaveAsDialog';
import { UnsavedChangesDialog } from './UnsavedChangesDialog';

const getError = () => useDocumentStore.getState().loadError;

/**
 * App-level host for file dialogs. Dialogs are session state (not a
 * counter), so a dialog opens at most once and never reopens on its own
 * when a workspace remounts (Milestone 3.1R, sticky Ctrl+N fix).
 */
export function FileDialogs() {
  const fileDialog = useSessionStore((s) => s.fileDialog);
  const closeFileDialog = useSessionStore((s) => s.closeFileDialog);
  const projectName = useDocumentStore((s) => s.document?.meta.name);

  return (
    <>
      {fileDialog === 'newProject' && (
        <NewProjectDialog
          backendKind={getBackend().kind}
          onClose={closeFileDialog}
          onCreate={createNamedProject}
          getError={getError}
        />
      )}
      {fileDialog === 'saveAs' && projectName !== undefined && (
        <SaveAsDialog
          currentName={projectName}
          onClose={closeFileDialog}
          onSave={(name) => saveProjectAsNamed(name)}
          getError={getError}
        />
      )}
      <UnsavedChangesDialog />
    </>
  );
}
