/**
 * Scriptable in-memory StorageBackend for store/component tests.
 *
 * Stores serialized JSON (like the real backends) so a test can never
 * accidentally share object identity with the store, and parses through
 * the real `deserializeDocument` (validation included). Pickers, failures
 * and the removal mode are controlled per test.
 */
import { deserializeDocument, serializeDocument } from '../core/document/serialize';
import { countElements } from '../core/document/queries';
import type { ProjectDocument } from '../core/document/types';
import { PersistenceError } from '../core/persistence/errors';
import type {
  BackendKind,
  ProjectRef,
  ProjectRemoval,
  ProjectSummary,
  StorageBackend,
} from '../core/persistence/types';

type Op = 'list' | 'create' | 'open' | 'save' | 'remove' | 'pickFile' | 'pickSave';

export interface FakeBackend extends StorageBackend {
  entries: Map<string, { ref: ProjectRef; json: string }>;
  /** Every backend call, in order. */
  calls: Op[];
  /** Next result of pickProjectFile / pickSavePath (null = user cancelled). */
  nextPickFile: ProjectRef | null;
  nextPickSave: ProjectRef | null;
  /** Make the next call of an operation reject with this error. */
  failNext: Partial<Record<Op, Error>>;
  /** Hold `save` until the returned release function is called. */
  holdSave: () => () => void;
  /** Store a document (or raw text) directly. */
  put: (ref: ProjectRef, doc: ProjectDocument | string) => void;
  /** Read back a stored document. */
  read: (id: string) => ProjectDocument;
}

export function createFakeBackend(
  options: { kind?: BackendKind; removal?: ProjectRemoval } = {},
): FakeBackend {
  const entries = new Map<string, { ref: ProjectRef; json: string }>();
  const calls: Op[] = [];
  const failNext: Partial<Record<Op, Error>> = {};
  let saveGate: Promise<void> | null = null;
  let counter = 0;

  const enter = (op: Op) => {
    calls.push(op);
    const error = failNext[op];
    if (error) {
      delete failNext[op];
      throw error;
    }
  };

  const backend: FakeBackend = {
    kind: options.kind ?? 'browser',
    removal: options.removal ?? 'delete',
    entries,
    calls,
    nextPickFile: null,
    nextPickSave: null,
    failNext,

    holdSave() {
      let release!: () => void;
      saveGate = new Promise<void>((resolve) => {
        release = () => {
          saveGate = null;
          resolve();
        };
      });
      return release;
    },

    put(ref, doc) {
      entries.set(ref.id, { ref, json: typeof doc === 'string' ? doc : serializeDocument(doc) });
    },

    read(id) {
      const entry = entries.get(id);
      if (!entry) throw new Error(`no entry ${id}`);
      return deserializeDocument(entry.json);
    },

    async listProjects(): Promise<ProjectSummary[]> {
      enter('list');
      return [...entries.values()].map(({ ref, json }) => {
        try {
          const doc = deserializeDocument(json);
          return {
            id: ref.id,
            name: doc.meta.name,
            path: ref.path,
            modified: doc.meta.updatedAt,
            counts: {
              objects: doc.scene.objects.length,
              elements: countElements(doc),
              nodes: doc.nodeGraph.nodes.length,
            },
          };
        } catch (error) {
          return {
            id: ref.id,
            name: ref.name,
            path: ref.path,
            modified: 0,
            counts: null,
            unavailableReason: (error as Error).message,
          };
        }
      });
    },

    async createProject(name, doc) {
      enter('create');
      if (backend.kind === 'tauri') {
        const ref = await backend.pickSavePath(name);
        if (!ref) return null;
        await backend.saveProject(ref, doc);
        return ref;
      }
      counter += 1;
      const ref: ProjectRef = { id: `ref-${counter}`, name };
      backend.put(ref, doc);
      return ref;
    },

    async openProject(ref) {
      enter('open');
      const entry = entries.get(ref.id);
      if (!entry) throw new PersistenceError('not_found', `Project “${ref.name}” was not found.`);
      try {
        return deserializeDocument(entry.json);
      } catch (error) {
        throw new PersistenceError('invalid_document', `“${ref.name}” is not a valid NODEWEB project: ${(error as Error).message}`);
      }
    },

    async saveProject(ref, doc) {
      enter('save');
      if (saveGate) await saveGate;
      backend.put({ ...ref, name: doc.meta.name }, doc);
    },

    async removeProject(ref) {
      enter('remove');
      entries.delete(ref.id);
    },

    async pickProjectFile() {
      enter('pickFile');
      const ref = backend.nextPickFile;
      backend.nextPickFile = null;
      return ref;
    },

    async pickSavePath() {
      enter('pickSave');
      const ref = backend.nextPickSave;
      backend.nextPickSave = null;
      return ref;
    },
  };
  return backend;
}
