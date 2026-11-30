/**
 * Document store — the single state source (docs/ARCHITECTURE.md §4).
 *
 * All project state lives in the document model. Every mutating action
 * goes through this store; UI components read it via selectors and never
 * mutate engine/document state directly. `dirty` is derived by comparing
 * the serialized document against the last persisted snapshot, so the
 * save status in the shell is always truthful.
 */
import { create } from 'zustand';
import { getBackend } from '../persistence/backend';
import type { ProjectRef } from '../persistence/types';
import { createEmptyProject } from '../document/factory';
import type { ProjectDocument } from '../document/types';
import { serializeDocument } from '../document/serialize';
import { DocumentHistory } from '../history/history';
import { createId } from '../document/ids';

const history = new DocumentHistory();

interface DocumentStoreState {
  document: ProjectDocument | null;
  /** Reference to the stored project file (null when unsaved/new). */
  projectRef: ProjectRef | null;
  /** True when the document differs from the last persisted state. */
  dirty: boolean;
  /** True while a save operation is in flight. */
  saving: boolean;
  /** Error from the last failed load/save (cleared by the next action). */
  loadError: string | null;
  /** Serialized document as last persisted (source of truth for `dirty`). */
  savedSnapshot: string | null;

  /** Create a new project, persist it, and open it. */
  createProject: (name: string) => Promise<boolean>;
  /** Open a stored project by reference. */
  openProject: (ref: ProjectRef) => Promise<boolean>;
  /** Save the current document to its stored location. */
  saveProject: () => Promise<boolean>;
  /** Save the current document to a new location/name. */
  saveProjectAs: (name: string) => Promise<boolean>;
  /** Close the current project (returns to the Dashboard). */
  closeProject: () => void;
  /** Apply a mutation to the document (undoable, marks dirty). */
  updateDocument: (mutator: (doc: ProjectDocument) => void) => void;
  /** Rename the current project (undoable, marks dirty). */
  setProjectName: (name: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  clearError: () => void;
}

function cloneDocument(doc: ProjectDocument): ProjectDocument {
  return JSON.parse(JSON.stringify(doc)) as ProjectDocument;
}

function isDirtyRelativeTo(snapshot: string, doc: ProjectDocument): boolean {
  return serializeDocument(doc) !== snapshot;
}

export const useDocumentStore = create<DocumentStoreState>((set, get) => ({
  document: null,
  projectRef: null,
  dirty: false,
  saving: false,
  loadError: null,
  savedSnapshot: null,

  async createProject(name) {
    try {
      const doc = createEmptyProject(name);
      const ref = await getBackend().createProject(doc.meta.name, doc);
      history.reset(doc);
      set({
        document: doc,
        projectRef: ref,
        dirty: false,
        loadError: null,
        saving: false,
        savedSnapshot: serializeDocument(doc),
      });
      return true;
    } catch (error) {
      set({ loadError: (error as Error).message });
      return false;
    }
  },

  async openProject(ref) {
    try {
      const doc = await getBackend().openProject(ref);
      history.reset(doc);
      set({
        document: doc,
        projectRef: ref,
        dirty: false,
        loadError: null,
        saving: false,
        savedSnapshot: serializeDocument(doc),
      });
      return true;
    } catch (error) {
      set({ loadError: (error as Error).message });
      return false;
    }
  },

  async saveProject() {
    const { document, projectRef } = get();
    if (!document || !projectRef) {
      set({ loadError: 'Nothing to save — no project is open' });
      return false;
    }
    try {
      set({ saving: true, loadError: null });
      const doc = cloneDocument(document);
      doc.meta.updatedAt = Date.now();
      await getBackend().saveProject(projectRef, doc);
      set({
        document: doc,
        dirty: false,
        saving: false,
        savedSnapshot: serializeDocument(doc),
      });
      return true;
    } catch (error) {
      set({ saving: false, loadError: (error as Error).message });
      return false;
    }
  },

  async saveProjectAs(name) {
    const { document } = get();
    if (!document) return false;
    try {
      const backend = getBackend();
      const newName = name.trim();
      if (!newName) {
        set({ loadError: 'Project name cannot be empty' });
        return false;
      }
      // Tauri: native save-as dialog. Browser: new stored reference.
      const ref: ProjectRef | null =
        backend.kind === 'tauri' && backend.pickSavePath
          ? (await backend.pickSavePath(`${newName}.json`))
          : { id: createId('proj'), name: newName };
      if (!ref) {
        // Cancelled — keep the original document untouched.
        return false;
      }
      const doc = cloneDocument(document);
      doc.meta.name = newName;
      doc.meta.updatedAt = Date.now();
      await backend.saveProject(ref, doc);
      history.push(document);
      set({
        document: doc,
        projectRef: ref,
        dirty: false,
        loadError: null,
        saving: false,
        savedSnapshot: serializeDocument(doc),
      });
      return true;
    } catch (error) {
      set({ loadError: (error as Error).message });
      return false;
    }
  },

  closeProject() {
    history.reset(get().document ?? createEmptyProject(''));
    set({
      document: null,
      projectRef: null,
      dirty: false,
      loadError: null,
      savedSnapshot: null,
    });
  },

  updateDocument(mutator) {
    const { document, savedSnapshot } = get();
    if (!document) return;
    history.push(document);
    const next = cloneDocument(document);
    mutator(next);
    next.meta.updatedAt = Date.now();
    set({ document: next, dirty: isDirtyRelativeTo(savedSnapshot ?? '', next) });
  },

  setProjectName(name) {
    get().updateDocument((doc) => {
      doc.meta.name = name;
    });
  },

  undo() {
    const { document, savedSnapshot } = get();
    if (!document) return;
    const previous = history.undo(document);
    if (previous) {
      set({ document: previous, dirty: isDirtyRelativeTo(savedSnapshot ?? '', previous) });
    }
  },

  redo() {
    const { document, savedSnapshot } = get();
    if (!document) return;
    const next = history.redo(document);
    if (next) {
      set({ document: next, dirty: isDirtyRelativeTo(savedSnapshot ?? '', next) });
    }
  },

  canUndo: () => history.state().canUndo,
  canRedo: () => history.state().canRedo,

  clearError() {
    set({ loadError: null });
  },
}));
