/**
 * BrowserBackend — dev/test persistence (vite dev/preview, Playwright).
 *
 * Stores projects in IndexedDB. One database connection is opened lazily
 * and reused for the lifetime of the page (previously every call opened a
 * new, never-closed connection — Milestone 3.1R audit finding I). Writes
 * resolve only when their transaction commits, so a resolved save is
 * durable. If another tab upgrades the schema, the connection is closed
 * and transparently reopened on next use.
 *
 * Only where IndexedDB does not exist at all (jsdom component tests) does
 * the backend use an in-memory store with identical semantics. In a real
 * browser, an IndexedDB failure is reported as a PersistenceError rather
 * than silently degrading to memory (which would lose the user's work).
 *
 * "Open…" imports a user-chosen `.nodeweb.json` file (validated before it
 * is stored); "Save As…" creates a new stored entry under a new name.
 */
import { DOCUMENT_SCHEMA_VERSION, type ProjectDocument } from '../document/types';
import { deserializeDocument, serializeDocument } from '../document/serialize';
import { countElements } from '../document/queries';
import { createId } from '../document/ids';
import { PersistenceError, toPersistenceError } from './errors';
import { PROJECT_FILE_SUFFIX } from './paths';
import type { ProjectRef, ProjectSummary, StorageBackend } from './types';

export const DB_NAME = 'nodeweb';
export const STORE = 'projects';
const DB_VERSION = 1;

interface StoredProject {
  ref: ProjectRef;
  /** Serialized document text (versioned JSON). */
  json: string;
}

interface ProjectStore {
  list(): Promise<StoredProject[]>;
  get(id: string): Promise<StoredProject | undefined>;
  put(entry: StoredProject): Promise<void>;
  delete(id: string): Promise<void>;
}

/** In-memory store used only when IndexedDB does not exist (jsdom). */
class MemoryStore implements ProjectStore {
  private map = new Map<string, StoredProject>();

  async list() {
    return [...this.map.values()];
  }
  async get(id: string) {
    return this.map.get(id);
  }
  async put(entry: StoredProject) {
    this.map.set(entry.ref.id, entry);
  }
  async delete(id: string) {
    this.map.delete(id);
  }
}

function storageError(error: unknown): PersistenceError {
  const name = (error as DOMException | null)?.name;
  const message = (error as Error | null)?.message ?? 'Unknown storage error';
  if (name === 'QuotaExceededError') {
    return new PersistenceError('storage_unavailable', 'Browser storage is full. Free up space and try again.', {
      cause: error,
    });
  }
  return new PersistenceError('storage_unavailable', `Browser storage failed: ${message}`, { cause: error });
}

/** IndexedDB store sharing one lazily-opened connection. */
class IndexedDbStore implements ProjectStore {
  private connection: Promise<IDBDatabase> | null = null;

  constructor(private factory: IDBFactory) {}

  private open(): Promise<IDBDatabase> {
    if (!this.connection) {
      this.connection = new Promise<IDBDatabase>((resolve, reject) => {
        const req = this.factory.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(STORE)) {
            req.result.createObjectStore(STORE);
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          // Another tab upgrading the schema: release our connection so it
          // can proceed; the next operation reopens.
          db.onversionchange = () => {
            db.close();
            this.connection = null;
          };
          db.onclose = () => {
            this.connection = null;
          };
          resolve(db);
        };
        req.onerror = () => reject(storageError(req.error));
        req.onblocked = () =>
          reject(new PersistenceError('storage_unavailable', 'Project storage is blocked by another NODEWEB tab.'));
      }).catch((error: unknown) => {
        this.connection = null; // allow a retry
        throw error;
      });
    }
    return this.connection;
  }

  private async run<T>(mode: IDBTransactionMode, body: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.open();
    return new Promise<T>((resolve, reject) => {
      let tx: IDBTransaction;
      try {
        tx = db.transaction(STORE, mode);
      } catch (error) {
        reject(storageError(error));
        return;
      }
      const req = body(tx.objectStore(STORE));
      // Resolve on commit (durable), not on request success.
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(storageError(tx.error ?? req.error));
      tx.onabort = () => reject(storageError(tx.error ?? req.error));
    });
  }

  list() {
    return this.run('readonly', (s) => s.getAll() as IDBRequest<StoredProject[]>);
  }
  get(id: string) {
    return this.run('readonly', (s) => s.get(id) as IDBRequest<StoredProject | undefined>);
  }
  async put(entry: StoredProject) {
    await this.run('readwrite', (s) => s.put(entry, entry.ref.id));
  }
  async delete(id: string) {
    await this.run('readwrite', (s) => s.delete(id));
  }
}

let activeStore: ProjectStore | null = null;

function store(): ProjectStore {
  if (!activeStore) {
    activeStore =
      typeof indexedDB === 'undefined' || indexedDB === null ? new MemoryStore() : new IndexedDbStore(indexedDB);
  }
  return activeStore;
}

/** Test hook: reset the store (fresh memory store / connection). */
export function resetBrowserStoreForTests(): void {
  activeStore = null;
}

/** Test hook: store raw text as if storage had been modified externally. */
export async function putRawEntryForTests(ref: ProjectRef, json: string): Promise<void> {
  await store().put({ ref, json });
}

/**
 * Ask the user for a project file with a temporary `<input type="file">`.
 * Resolves with the chosen File, or null when the picker is cancelled.
 */
function chooseFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = `${PROJECT_FILE_SUFFIX},.json,application/json`;
    input.style.display = 'none';
    input.dataset.testid = 'project-file-input';
    let settled = false;
    const finish = (file: File | null) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(file);
    };
    input.addEventListener('change', () => finish(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => finish(null));
    // Fallback for engines without the input `cancel` event: when the window
    // regains focus and no file arrived shortly after, treat it as cancel so
    // a dismissed picker can never leave the app waiting forever.
    const onFocus = () => {
      window.setTimeout(() => {
        if (!input.files?.length) finish(null);
      }, 2000);
    };
    window.addEventListener('focus', onFocus, { once: true });
    document.body.appendChild(input);
    input.click();
  });
}

async function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

function parseStored(json: string, name: string): ProjectDocument {
  try {
    return deserializeDocument(json);
  } catch (error) {
    throw new PersistenceError('invalid_document', `“${name}” is not a valid NODEWEB project: ${(error as Error).message}`, {
      cause: error,
    });
  }
}

/** Id suffix of the automatic backup of an older-format project entry. */
export const V1_BACKUP_SUFFIX = '.v1-backup';

function storedSchemaVersion(json: string): number {
  try {
    const raw = JSON.parse(json) as { meta?: { schemaVersion?: unknown } };
    return typeof raw.meta?.schemaVersion === 'number' ? raw.meta.schemaVersion : 0;
  } catch {
    return DOCUMENT_SCHEMA_VERSION;
  }
}

/** Maximum accepted import size (matches the desktop limit). */
export const MAX_PROJECT_BYTES = 64 * 1024 * 1024;

export const browserBackend: StorageBackend = {
  kind: 'browser',
  removal: 'delete',

  storageNotice(): string | null {
    return store() instanceof MemoryStore
      ? 'Browser storage (IndexedDB) is unavailable — projects are kept only until this tab is closed.'
      : null;
  },

  async listProjects(): Promise<ProjectSummary[]> {
    const entries = await store().list();
    return entries
      .map((entry): ProjectSummary => {
        try {
          const doc = deserializeDocument(entry.json);
          return {
            id: entry.ref.id,
            // A v1 backup keeps its labelled name so it is distinguishable from the project.
            name: entry.ref.id.endsWith(V1_BACKUP_SUFFIX) ? entry.ref.name : doc.meta.name,
            modified: doc.meta.updatedAt,
            counts: {
              objects: doc.scene.objects.length,
              elements: countElements(doc),
              nodes: doc.nodeGraph.nodes.length,
            },
          };
        } catch (error) {
          return {
            id: entry.ref.id,
            name: entry.ref.name,
            modified: 0,
            counts: null,
            unavailableReason: `Stored project is damaged: ${(error as Error).message}`,
          };
        }
      })
      .sort((a, b) => b.modified - a.modified);
  },

  async createProject(name: string, doc: ProjectDocument): Promise<ProjectRef | null> {
    const ref: ProjectRef = { id: createId('proj'), name: name.trim() || doc.meta.name };
    await this.saveProject(ref, doc);
    return ref;
  },

  async openProject(ref: ProjectRef): Promise<ProjectDocument> {
    const entry = await store().get(ref.id);
    if (!entry) {
      throw new PersistenceError('not_found', `Project “${ref.name}” was not found in browser storage.`);
    }
    return parseStored(entry.json, ref.name);
  },

  async saveProject(ref: ProjectRef, doc: ProjectDocument): Promise<void> {
    try {
      // §8.3: before an older-format entry is overwritten with the current
      // format, keep a copy of the original as a separate project entry.
      const existing = await store().get(ref.id);
      const storedVersion = existing ? storedSchemaVersion(existing.json) : DOCUMENT_SCHEMA_VERSION;
      if (existing && storedVersion < DOCUMENT_SCHEMA_VERSION) {
        const backupId = `${ref.id}${V1_BACKUP_SUFFIX}`;
        if (!(await store().get(backupId))) {
          await store().put({ ref: { id: backupId, name: `${existing.ref.name} (v${Math.max(1, storedVersion)} backup)` }, json: existing.json });
        }
      }
      await store().put({ ref: { id: ref.id, name: doc.meta.name }, json: serializeDocument(doc) });
    } catch (error) {
      throw toPersistenceError(error);
    }
  },

  async removeProject(ref: ProjectRef): Promise<void> {
    await store().delete(ref.id);
  },

  async pickProjectFile(): Promise<ProjectRef | null> {
    const file = await chooseFile();
    if (!file) return null;
    if (file.size > MAX_PROJECT_BYTES) {
      throw new PersistenceError('too_large', `“${file.name}” is larger than the 64 MB project limit.`);
    }
    // Validate before storing: corrupt files never enter storage. The file
    // is stored as read (not re-serialized), so an older-format file keeps
    // its original bytes until the first save (which writes a v1 backup).
    const text = await readFileText(file);
    const doc = parseStored(text, file.name);
    const ref: ProjectRef = { id: createId('proj'), name: doc.meta.name };
    try {
      await store().put({ ref, json: text });
    } catch (error) {
      throw toPersistenceError(error);
    }
    return ref;
  },

  async pickSavePath(projectName: string): Promise<ProjectRef | null> {
    const name = projectName.trim();
    if (!name) return null;
    return { id: createId('proj'), name };
  },
};
