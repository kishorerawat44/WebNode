import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDocumentStore } from './documentStore';
import type { ProjectRef, StorageBackend } from '../persistence/types';
import type { ProjectDocument } from '../document/types';
import { createEmptyProject } from '../document/factory';
import { serializeDocument } from '../document/serialize';

/** In-memory backend double standing in for the persistence layer. */
function createFakeBackend(): StorageBackend & { store: Map<string, ProjectDocument> } {
  const store = new Map<string, ProjectDocument>();
  const backend: StorageBackend = {
    kind: 'browser',
    async listProjects() {
      return [...store.values()].map((doc) => ({
        id: doc.meta.id,
        name: doc.meta.name,
        modified: doc.meta.updatedAt,
        counts: {
          scenes: doc.scene.objects.length,
          sections: doc.website.sections.length,
          nodes: doc.nodeGraph.nodes.length,
        },
      }));
    },
    async createProject(name: string, doc: ProjectDocument) {
      const ref: ProjectRef = { id: `ref-${doc.meta.id}`, name };
      store.set(ref.id, JSON.parse(JSON.stringify(doc)) as ProjectDocument);
      return ref;
    },
    async openProject(ref: ProjectRef) {
      const doc = store.get(ref.id);
      if (!doc) throw new Error('not found');
      return JSON.parse(JSON.stringify(doc)) as ProjectDocument;
    },
    async saveProject(ref: ProjectRef, doc: ProjectDocument) {
      store.set(ref.id, JSON.parse(JSON.stringify(doc)) as ProjectDocument);
    },
    async deleteProject(ref: ProjectRef) {
      store.delete(ref.id);
    },
  };
  return Object.assign(backend, { store });
}

let backend: ReturnType<typeof createFakeBackend>;

vi.mock('../persistence/backend', () => ({
  getBackend: () => backend,
}));

describe('documentStore', () => {
  beforeEach(() => {
    backend = createFakeBackend();
    useDocumentStore.setState({
      document: null,
      projectRef: null,
      dirty: false,
      saving: false,
      loadError: null,
      savedSnapshot: null,
    });
  });

  it('creates a project and opens it', async () => {
    const ok = await useDocumentStore.getState().createProject('New Site');
    expect(ok).toBe(true);

    const state = useDocumentStore.getState();
    expect(state.document?.meta.name).toBe('New Site');
    expect(state.projectRef).not.toBeNull();
    expect(state.dirty).toBe(false);
    expect(backend.store.size).toBe(1);
  });

  it('reports an error when creation is cancelled', async () => {
    const cancelling: StorageBackend = {
      ...backend,
      async createProject() {
        throw new Error('Project creation cancelled');
      },
    };
    backend = cancelling as typeof backend;
    const ok = await useDocumentStore.getState().createProject('Cancelled');
    expect(ok).toBe(false);
    expect(useDocumentStore.getState().loadError).toBe('Project creation cancelled');
  });

  it('opens a stored project by reference', async () => {
    const doc = createEmptyProject('Stored');
    const ref: ProjectRef = { id: 'r1', name: 'Stored' };
    await backend.saveProject(ref, doc);

    const ok = await useDocumentStore.getState().openProject(ref);
    expect(ok).toBe(true);
    expect(useDocumentStore.getState().document).toEqual(doc);
  });

  it('updateDocument mutates the document, marks dirty, and is undoable', async () => {
    await useDocumentStore.getState().createProject('Editable');
    const store = useDocumentStore.getState();

    store.updateDocument((doc) => {
      doc.website.sections.push({
        id: 'sec1',
        type: 'container',
        children: [],
        content: {},
        layout: {
          mode: 'flow',
          direction: 'column',
          wrap: false,
          padding: { top: 0, right: 0, bottom: 0, left: 0 },
          margin: { top: 0, right: 0, bottom: 0, left: 0 },
          gap: 0,
          alignItems: 'stretch',
          justifyContent: 'start',
          width: 'full',
          height: 'auto',
          visible: true,
          locked: false,
        },
        responsive: { overrides: {} },
      });
    });

    const afterEdit = useDocumentStore.getState();
    expect(afterEdit.document?.website.sections).toHaveLength(1);
    expect(afterEdit.dirty).toBe(true);

    // Undo restores the previous document state.
    afterEdit.undo();
    expect(useDocumentStore.getState().document?.website.sections).toHaveLength(0);

    // Redo reapplies it.
    useDocumentStore.getState().redo();
    expect(useDocumentStore.getState().document?.website.sections).toHaveLength(1);
  });

  it('save clears the dirty flag and persists the latest document', async () => {
    await useDocumentStore.getState().createProject('Saveable');
    useDocumentStore.getState().setProjectName('Renamed');
    expect(useDocumentStore.getState().dirty).toBe(true);

    const ok = await useDocumentStore.getState().saveProject();
    expect(ok).toBe(true);

    const state = useDocumentStore.getState();
    expect(state.dirty).toBe(false);
    expect(backend.store.get(state.projectRef!.id)?.meta.name).toBe('Renamed');
  });

  it('saveProjectAs writes to a new reference', async () => {
    await useDocumentStore.getState().createProject('Original');
    const originalRef = useDocumentStore.getState().projectRef!;

    const ok = await useDocumentStore.getState().saveProjectAs('Copy');
    expect(ok).toBe(true);

    const state = useDocumentStore.getState();
    expect(state.projectRef).not.toBeNull();
    expect(state.projectRef?.id).not.toBe(originalRef.id);
    expect(state.document?.meta.name).toBe('Copy');
    expect(backend.store.has(originalRef.id)).toBe(true);
  });

  it('closeProject clears the document', async () => {
    await useDocumentStore.getState().createProject('Closable');
    useDocumentStore.getState().closeProject();
    expect(useDocumentStore.getState().document).toBeNull();
    expect(useDocumentStore.getState().projectRef).toBeNull();
  });

  it('savedSnapshot matches the persisted document after save', async () => {
    await useDocumentStore.getState().createProject('Snapshot');
    await useDocumentStore.getState().saveProject();
    const state = useDocumentStore.getState();
    expect(state.savedSnapshot).toBe(serializeDocument(state.document!));
  });
});
