/**
 * Document store — the single state source (docs/ARCHITECTURE.md §4).
 *
 * All project state lives in the document model. Every mutating action
 * goes through this store; UI components read it via selectors and never
 * mutate document state directly. UI/session state (selection, workspace,
 * dialogs, density) lives in sessionStore and never enters history.
 *
 * History rules (Milestone 3.1R, finding G):
 *  - Only real document edits create undo entries; an edit that changes
 *    nothing (same content) is ignored.
 *  - Save / Save As / Open / New never create undo entries. Save As renames
 *    the project to its new identity across the whole history (rebase), so
 *    undo can never resurrect the old name or corrupt the saved state.
 *  - `dirty` compares document *content* with the last persisted content.
 *    The volatile `meta.updatedAt` timestamp is excluded, so undoing back to
 *    the saved state (or redoing to it) is reported as clean.
 *
 * File operations return a FileOpResult instead of throwing; a user
 * cancelling a dialog is 'cancelled', never an error. While one file
 * operation is in flight, others return 'unavailable' (no duplicate
 * dialogs, no interleaved writes).
 */
import { create } from 'zustand';
import { getBackend } from '../persistence/backend';
import { describePersistenceError, toPersistenceError } from '../persistence/errors';
import type { ProjectRef } from '../persistence/types';
import { createEmptyProject } from '../document/factory';
import { DOCUMENT_SCHEMA_VERSION, type ProjectDocument } from '../document/types';
import { DocumentHistory } from '../history/history';
import { useToastStore } from './toastStore';

/** Shown once when a project written by an older NODEWEB is opened (§8.3). */
export const UPGRADE_NOTICE =
  `This project was upgraded to format v${DOCUMENT_SCHEMA_VERSION}. Saving writes format v${DOCUMENT_SCHEMA_VERSION}; older NODEWEB versions cannot open it.`;

/** Outcome of a file operation. */
export type FileOpResult = 'ok' | 'cancelled' | 'failed' | 'unavailable';

/** The file operation currently in flight, if any. */
export type BusyState = 'creating' | 'opening' | 'saving' | null;

const history = new DocumentHistory();

/**
 * Content identity of a document for dirty tracking and no-op detection:
 * the serialized document without the volatile `meta.updatedAt`.
 */
export function documentContentKey(doc: ProjectDocument): string {
  const { migratedFrom: _migrated, ...meta } = doc.meta;
  return JSON.stringify({ ...doc, meta: { ...meta, updatedAt: 0 } });
}

/** The document as written to disk: the transient migration marker is dropped. */
function forDisk(doc: ProjectDocument, updatedAt: number): ProjectDocument {
  const { migratedFrom: _migrated, ...meta } = doc.meta;
  return { ...doc, meta: { ...meta, updatedAt } };
}

/** An in-progress gesture edit (drag, scrub, slider): one undo step on commit. */
interface Gesture {
  base: ProjectDocument;
  label: string;
}
let gesture: Gesture | null = null;

function cloneDocument(doc: ProjectDocument): ProjectDocument {
  return JSON.parse(JSON.stringify(doc)) as ProjectDocument;
}

function withName(doc: ProjectDocument, name: string): ProjectDocument {
  return doc.meta.name === name ? doc : { ...doc, meta: { ...doc.meta, name } };
}

function errorMessage(error: unknown): string {
  return toPersistenceError(error).message || describePersistenceError('io');
}

interface DocumentStoreState {
  document: ProjectDocument | null;
  /** Where the open project is stored (null when no project is open). */
  projectRef: ProjectRef | null;
  /** True when the document content differs from the last persisted content. */
  dirty: boolean;
  /** The file operation in flight (drives disabled states and "Saving…"). */
  busy: BusyState;
  /** Message of the last failed file operation (cleared by the next one). */
  loadError: string | null;
  /** Content key of the last persisted document (source of truth for `dirty`). */
  savedKey: string | null;
  canUndo: boolean;
  canRedo: boolean;

  /**
   * Create a new project, persist it (desktop: asks where), and open it.
   * `build` makes the starting document from the name (default: an empty
   * project; the demo template passes its builder, docs/PRESETS.md).
   */
  createProject: (name: string, build?: (name: string) => ProjectDocument | Promise<ProjectDocument>) => Promise<FileOpResult>;
  /** Open a stored project by reference (Dashboard). */
  openProject: (ref: ProjectRef) => Promise<FileOpResult>;
  /** "Open…": let the user pick a project file, then open it. */
  openProjectFile: () => Promise<FileOpResult>;
  /** Save the current document to its current location. */
  saveProject: () => Promise<FileOpResult>;
  /**
   * "Save As…": write the document to a new location. Desktop: native save
   * dialog (the project takes the chosen file name). Browser: `name` is
   * the new project name (required).
   */
  saveProjectAs: (name?: string) => Promise<FileOpResult>;
  /** Close the current project (callers guard unsaved changes first). */
  closeProject: () => void;
  /** Apply an undoable edit. No-op edits create no history entry. */
  updateDocument: (mutator: (doc: ProjectDocument) => void) => void;
  /**
   * Gesture edits (TD-021 rule 2): `beginEdit` → any number of
   * `previewEdit` (live, no history) → `commitEdit` (exactly one undo
   * step, none if nothing changed) or `cancelEdit` (restores the start).
   */
  beginEdit: (label: string) => void;
  previewEdit: (mutator: (doc: ProjectDocument) => void) => void;
  commitEdit: () => void;
  cancelEdit: () => void;
  /** Replace the whole document as one undoable edit (recovery, AI apply). */
  replaceDocument: (doc: ProjectDocument) => void;
  /** Rename the current project (an undoable edit). */
  setProjectName: (name: string) => void;
  undo: () => void;
  redo: () => void;
  clearError: () => void;
}

export const useDocumentStore = create<DocumentStoreState>((set, get) => {
  const historyFlags = () => {
    const state = history.state();
    return { canUndo: state.canUndo, canRedo: state.canRedo };
  };

  const isDirty = (doc: ProjectDocument | null, savedKey: string | null) =>
    doc !== null && savedKey !== null && documentContentKey(doc) !== savedKey;

  /** Install a freshly loaded/created document with clean history. */
  const loadDocument = (doc: ProjectDocument, ref: ProjectRef) => {
    gesture = null;
    history.reset(doc);
    set({
      document: doc,
      projectRef: ref,
      dirty: false,
      busy: null,
      loadError: null,
      savedKey: documentContentKey(doc),
      ...historyFlags(),
    });
    if (doc.meta.migratedFrom !== undefined) useToastStore.getState().push('info', UPGRADE_NOTICE);
  };

  /** Commit a gesture left open (e.g. a save during a drag). */
  const finishGesture = () => {
    if (gesture) get().commitEdit();
  };

  const fail = (error: unknown): FileOpResult => {
    set({ busy: null, loadError: errorMessage(error) });
    return 'failed';
  };

  return {
    document: null,
    projectRef: null,
    dirty: false,
    busy: null,
    loadError: null,
    savedKey: null,
    canUndo: false,
    canRedo: false,

    async createProject(name, build) {
      if (get().busy) return 'unavailable';
      set({ busy: 'creating', loadError: null });
      try {
        const doc = build ? await build(name) : createEmptyProject(name);
        const ref = await getBackend().createProject(doc.meta.name, doc);
        if (!ref) {
          set({ busy: null });
          return 'cancelled';
        }
        loadDocument(doc, { ...ref, name: doc.meta.name });
        return 'ok';
      } catch (error) {
        return fail(error);
      }
    },

    async openProject(ref) {
      if (get().busy) return 'unavailable';
      set({ busy: 'opening', loadError: null });
      try {
        const doc = await getBackend().openProject(ref);
        loadDocument(doc, { ...ref, name: doc.meta.name });
        return 'ok';
      } catch (error) {
        return fail(error);
      }
    },

    async openProjectFile() {
      if (get().busy) return 'unavailable';
      set({ busy: 'opening', loadError: null });
      try {
        const backend = getBackend();
        const ref = await backend.pickProjectFile();
        if (!ref) {
          set({ busy: null });
          return 'cancelled';
        }
        const doc = await backend.openProject(ref);
        loadDocument(doc, { ...ref, name: doc.meta.name });
        return 'ok';
      } catch (error) {
        return fail(error);
      }
    },

    async saveProject() {
      const { document, projectRef, busy } = get();
      if (!document || !projectRef || busy) return 'unavailable';
      set({ busy: 'saving', loadError: null });
      try {
        finishGesture();
        const saved = forDisk(document, Date.now());
        await getBackend().saveProject(projectRef, saved);
        const savedKey = documentContentKey(saved);
        const current = get().document;
        if (current === document) {
          set({ document: saved, savedKey, dirty: false, busy: null });
        } else {
          // Edited while the save was in flight: keep the newer edits.
          set({ savedKey, dirty: isDirty(current, savedKey), busy: null });
        }
        return 'ok';
      } catch (error) {
        return fail(error);
      }
    },

    async saveProjectAs(name) {
      const { document, busy } = get();
      if (!document || busy) return 'unavailable';
      set({ busy: 'saving', loadError: null });
      try {
        const backend = getBackend();
        const ref = await backend.pickSavePath(name ?? document.meta.name);
        if (!ref) {
          set({ busy: null });
          return 'cancelled';
        }
        const newName = ref.name.trim() || document.meta.name;
        finishGesture();
        const saved = forDisk(withName(document, newName), Date.now());
        await backend.saveProject(ref, saved);

        // The new identity applies to the whole history; no entry is added,
        // and steps that only differed by the old name are dropped.
        history.rebase((doc) => withName(doc, newName));
        const savedKey = documentContentKey(saved);
        const current = get().document;
        const nextDocument = current === document || !current ? saved : withName(current, newName);
        history.compact(documentContentKey, nextDocument);
        set({
          document: nextDocument,
          projectRef: { ...ref, name: newName },
          savedKey,
          dirty: isDirty(nextDocument, savedKey),
          busy: null,
          ...historyFlags(),
        });
        return 'ok';
      } catch (error) {
        return fail(error);
      }
    },

    closeProject() {
      gesture = null;
      const doc = get().document;
      if (doc) history.reset(doc);
      set({
        document: null,
        projectRef: null,
        dirty: false,
        loadError: null,
        savedKey: null,
        canUndo: false,
        canRedo: false,
      });
    },

    updateDocument(mutator) {
      finishGesture();
      const { document, savedKey } = get();
      if (!document) return;
      const next = cloneDocument(document);
      mutator(next);
      if (documentContentKey(next) === documentContentKey(document)) return; // no-op edit
      next.meta.updatedAt = Date.now();
      history.push(document);
      set({ document: next, dirty: isDirty(next, savedKey), ...historyFlags() });
    },

    beginEdit(label) {
      const { document } = get();
      if (!document) return;
      finishGesture();
      gesture = { base: document, label };
    },

    previewEdit(mutator) {
      const { document, savedKey } = get();
      if (!document) return;
      if (!gesture) {
        get().updateDocument(mutator);
        return;
      }
      const next = cloneDocument(document);
      mutator(next);
      set({ document: next, dirty: isDirty(next, savedKey) });
    },

    commitEdit() {
      const current = gesture;
      gesture = null;
      const { document, savedKey } = get();
      if (!current || !document) return;
      if (documentContentKey(document) === documentContentKey(current.base)) {
        set({ document: current.base, dirty: isDirty(current.base, savedKey) });
        return;
      }
      const next = { ...document, meta: { ...document.meta, updatedAt: Date.now() } };
      history.push(current.base);
      set({ document: next, dirty: isDirty(next, savedKey), ...historyFlags() });
    },

    cancelEdit() {
      const current = gesture;
      gesture = null;
      if (current) set({ document: current.base, dirty: isDirty(current.base, get().savedKey) });
    },

    replaceDocument(doc) {
      get().updateDocument((draft) => {
        const id = draft.meta.id;
        const replacement = cloneDocument(doc);
        for (const key of Object.keys(draft) as (keyof ProjectDocument)[]) {
          (draft as unknown as Record<string, unknown>)[key] = replacement[key];
        }
        // Identity (id) is kept: replacing content never re-identifies a project.
        draft.meta.id = id;
      });
    },

    setProjectName(name) {
      get().updateDocument((doc) => {
        doc.meta.name = name;
      });
    },

    undo() {
      finishGesture();
      const { document, savedKey } = get();
      if (!document) return;
      const previous = history.undo(document);
      if (previous) set({ document: previous, dirty: isDirty(previous, savedKey), ...historyFlags() });
    },

    redo() {
      finishGesture();
      const { document, savedKey } = get();
      if (!document) return;
      const next = history.redo(document);
      if (next) set({ document: next, dirty: isDirty(next, savedKey), ...historyFlags() });
    },

    clearError() {
      set({ loadError: null });
    },
  };
});

/** Test hook: reset the store and its history to the initial state. */
export function resetDocumentStoreForTests(): void {
  gesture = null;
  history.reset(createEmptyProject('reset'));
  useDocumentStore.setState({
    document: null,
    projectRef: null,
    dirty: false,
    busy: null,
    loadError: null,
    savedKey: null,
    canUndo: false,
    canRedo: false,
  });
}
