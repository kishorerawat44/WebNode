/**
 * File actions — the single implementation of New / Open / Save / Save As /
 * Close used by the File menu, keyboard shortcuts, the Dashboard and the
 * window-close guard (UI_UX_DESIGN.md §9.2). Each action:
 *  - checks for unsaved changes first when it would replace the open
 *    project (Save / Discard / Cancel prompt),
 *  - treats a cancelled dialog as a silent no-op,
 *  - reports success and failure with a toast carrying the real reason.
 */
import { getBackend } from '../persistence/backend';
import type { ProjectRef } from '../persistence/types';
import { useDocumentStore, type FileOpResult } from '../store/documentStore';
import { usePromptStore } from '../store/promptStore';
import { useSessionStore } from '../store/sessionStore';
import { useToastStore } from '../store/toastStore';
import { toPersistenceError } from '../persistence/errors';
import { createId } from '../document/ids';
import { deserializeDocument } from '../document/serialize';
import type { ProjectDocument } from '../document/types';
import { clearRecovery, type RecoverySnapshot } from '../store/sync';

const toast = (kind: 'success' | 'error', message: string) => useToastStore.getState().push(kind, message);

function lastError(fallback: string): string {
  return useDocumentStore.getState().loadError ?? fallback;
}

/**
 * Resolve true when it is safe to replace/close the open project: there are
 * no unsaved changes, the user saved them, or chose to discard them.
 */
export async function confirmUnsavedChanges(action: string): Promise<boolean> {
  const { document, dirty } = useDocumentStore.getState();
  if (!document || !dirty) return true;
  const choice = await usePromptStore.getState().askUnsaved(document.meta.name, action);
  if (choice === 'cancel') return false;
  if (choice === 'discard') return true;
  return (await saveCurrentProject()) === 'ok';
}

/** File → New Project… (Ctrl+N): guard, then show the New Project dialog. */
export async function requestNewProject(): Promise<void> {
  if (useDocumentStore.getState().busy || useSessionStore.getState().fileDialog) return;
  if (!(await confirmUnsavedChanges('creating a new project'))) return;
  useSessionStore.getState().openFileDialog('newProject');
}

/** Starting point offered in the New Project dialog. */
export type ProjectTemplate = 'blank' | 'demo';

/** The demo builder is loaded on demand (it pulls in the agent tools and bundled images). */
const loadDemoTemplate = async (name: string) => (await import('../../presets/demo/demoProject')).createDemoDocument(name);

/**
 * Create the project named in the New Project dialog (blank, or the NOVA
 * Orb demo site with its bundled images, docs/PRESETS.md). 'cancelled' means the
 * user dismissed the desktop location dialog — the New dialog stays open.
 */
export async function createNamedProject(name: string, template: ProjectTemplate = 'blank'): Promise<FileOpResult> {
  const result = await useDocumentStore.getState().createProject(name, template === 'demo' ? loadDemoTemplate : undefined);
  if (result === 'ok') {
    const created = useDocumentStore.getState().document?.meta.name ?? name;
    toast('success', `Project “${created}” created`);
    useSessionStore.getState().setWorkspace('canvas');
  }
  return result;
}

/** File → Open… (Ctrl+O): guard, pick a project file, open it. */
export async function openProjectFromFile(): Promise<FileOpResult> {
  if (useDocumentStore.getState().busy) return 'unavailable';
  if (!(await confirmUnsavedChanges('opening another project'))) return 'cancelled';
  const result = await useDocumentStore.getState().openProjectFile();
  if (result === 'ok') {
    toast('success', `Opened “${useDocumentStore.getState().document?.meta.name ?? 'project'}”`);
    useSessionStore.getState().setWorkspace('canvas');
  } else if (result === 'failed') {
    toast('error', lastError('The project could not be opened.'));
  }
  return result;
}

/** Open a project listed on the Dashboard. */
export async function openStoredProject(ref: ProjectRef): Promise<FileOpResult> {
  const { document, busy } = useDocumentStore.getState();
  if (busy) return 'unavailable';
  // Re-opening the project that is already open just returns to it.
  if (document && useDocumentStore.getState().projectRef?.id === ref.id) {
    useSessionStore.getState().setWorkspace('canvas');
    return 'ok';
  }
  if (!(await confirmUnsavedChanges('opening another project'))) return 'cancelled';
  const result = await useDocumentStore.getState().openProject(ref);
  if (result === 'ok') {
    toast('success', `Opened “${useDocumentStore.getState().document?.meta.name ?? ref.name}”`);
    useSessionStore.getState().setWorkspace('canvas');
  } else if (result === 'failed') {
    toast('error', lastError(`Could not open “${ref.name}”.`));
  }
  return result;
}

/** File → Save (Ctrl+S). Does nothing when no project is open. */
export async function saveCurrentProject(): Promise<FileOpResult> {
  if (!useDocumentStore.getState().document) return 'unavailable';
  const result = await useDocumentStore.getState().saveProject();
  if (result === 'ok') toast('success', 'Project saved');
  else if (result === 'failed') toast('error', `Save failed: ${lastError('unknown error')}`);
  return result;
}

/**
 * File → Save As… (Ctrl+Shift+S). Desktop: native save dialog (folder and
 * file name). Browser: an in-app dialog asks for the new project name.
 */
export async function requestSaveAs(): Promise<FileOpResult> {
  const { document, busy } = useDocumentStore.getState();
  if (!document || busy) return 'unavailable';
  if (getBackend().kind === 'browser') {
    useSessionStore.getState().openFileDialog('saveAs');
    return 'ok';
  }
  return saveProjectAsNamed();
}

/** Perform Save As (browser: with the name from the Save As dialog). */
export async function saveProjectAsNamed(name?: string): Promise<FileOpResult> {
  const result = await useDocumentStore.getState().saveProjectAs(name);
  if (result === 'ok') {
    toast('success', `Saved as “${useDocumentStore.getState().document?.meta.name ?? name ?? ''}”`);
  } else if (result === 'failed') {
    toast('error', `Save As failed: ${lastError('unknown error')}`);
  }
  return result;
}

/** File → Close Project: guard, close, return to the Dashboard. */
export async function closeCurrentProject(): Promise<boolean> {
  if (!useDocumentStore.getState().document || useDocumentStore.getState().busy) return false;
  if (!(await confirmUnsavedChanges('closing the project'))) return false;
  useDocumentStore.getState().closeProject();
  useSessionStore.getState().setWorkspace('dashboard');
  return true;
}

/**
 * Dashboard → Duplicate: copy a stored project under a new identity and
 * name. Desktop: the save dialog asks where to write the copy.
 */
export async function duplicateStoredProject(ref: ProjectRef): Promise<FileOpResult> {
  try {
    const backend = getBackend();
    const source = await backend.openProject(ref);
    const { migratedFrom: _m, ...meta } = source.meta;
    const name = `${source.meta.name} copy`;
    const now = Date.now();
    const copy = { ...source, meta: { ...meta, id: createId('doc'), name, createdAt: now, updatedAt: now } };
    const created = await backend.createProject(name, copy);
    if (!created) return 'cancelled';
    toast('success', `Duplicated as “${name}”`);
    return 'ok';
  } catch (error) {
    toast('error', `Could not duplicate “${ref.name}”: ${toPersistenceError(error).message}`);
    return 'failed';
  }
}

/**
 * Restore an unsaved crash-recovery snapshot: open its project, then apply
 * the recovered content as one undoable edit (the project shows as unsaved).
 */
export async function recoverProject(snapshot: RecoverySnapshot): Promise<FileOpResult> {
  let recovered: ProjectDocument;
  try {
    recovered = deserializeDocument(snapshot.json);
  } catch (error) {
    clearRecovery();
    toast('error', `The recovery data is damaged and was discarded: ${(error as Error).message}`);
    return 'failed';
  }
  const result = await openStoredProject(snapshot.ref);
  if (result !== 'ok') return result;
  useDocumentStore.getState().replaceDocument(recovered);
  toast('success', 'Unsaved changes recovered — save to keep them');
  return 'ok';
}
