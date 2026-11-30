/**
 * BrowserBackend — dev/test persistence.
 *
 * Stores projects in IndexedDB (real, persistent storage in a browser).
 * When IndexedDB is unavailable (e.g. jsdom component tests), it
 * transparently degrades to an in-memory store with the same semantics,
 * so the same UI and store logic can be tested without faking behavior.
 *
 * The TauriFsBackend remains the production desktop path; this backend
 * exists so the app and its tests run identically outside the desktop
 * shell during development.
 */
import {
  PROJECT_FILE_EXTENSION,
  type ProjectDocument,
} from '../document/types';
import { deserializeDocument, serializeDocument } from '../document/serialize';
import { createId } from '../document/ids';
import type { ProjectRef, ProjectSummary, StorageBackend } from './types';

const DB_NAME = 'nodeweb';
const STORE = 'projects';
const DB_VERSION = 1;

interface StoredProject {
  ref: ProjectRef;
  /** Serialized document text (versioned JSON). */
  json: string;
}

/** In-memory fallback used when IndexedDB is unavailable. */
class MemoryStore {
  private map = new Map<string, StoredProject>();

  async list(): Promise<StoredProject[]> {
    return [...this.map.values()];
  }
  async get(id: string): Promise<StoredProject | undefined> {
    return this.map.get(id);
  }
  async put(entry: StoredProject): Promise<void> {
    this.map.set(entry.ref.id, entry);
  }
  async delete(id: string): Promise<void> {
    this.map.delete(id);
  }
}

class IndexedDbStore {
  constructor(private db: IDBDatabase) {}

  private tx(mode: IDBTransactionMode): IDBObjectStore {
    return this.db.transaction(STORE, mode).objectStore(STORE);
  }

  list(): Promise<StoredProject[]> {
    return new Promise((resolve, reject) => {
      const req = this.tx('readonly').getAll();
      req.onsuccess = () => resolve(req.result as StoredProject[]);
      req.onerror = () => reject(req.error);
    });
  }

  get(id: string): Promise<StoredProject | undefined> {
    return new Promise((resolve, reject) => {
      const req = this.tx('readonly').get(id);
      req.onsuccess = () => resolve(req.result as StoredProject | undefined);
      req.onerror = () => reject(req.error);
    });
  }

  put(entry: StoredProject): Promise<void> {
    return new Promise((resolve, reject) => {
      const req = this.tx('readwrite').put(entry, entry.ref.id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  delete(id: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const req = this.tx('readwrite').delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }
}

async function openDatabase(): Promise<IndexedDbStore | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(STORE)) {
          database.createObjectStore(STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return new IndexedDbStore(db);
  } catch {
    return null;
  }
}

export const browserBackend: StorageBackend = {
  kind: 'browser',

  async listProjects(): Promise<ProjectSummary[]> {
    const store = await openDatabase() ?? fallback;
    const entries = await store.list();
    return entries
      .map((entry) => {
        let counts = { scenes: 0, sections: 0, nodes: 0 };
        try {
          const doc = deserializeDocument(entry.json);
          counts = {
            scenes: doc.scene.objects.length,
            sections: doc.website.sections.length,
            nodes: doc.nodeGraph.nodes.length,
          };
        } catch {
          // Corrupt entries keep their row; counts fall back to zero.
        }
        return {
          id: entry.ref.id,
          name: entry.ref.name,
          path: entry.ref.path,
          modified: JSON.parse(entry.json).meta?.updatedAt ?? 0,
          counts,
        };
      })
      .sort((a, b) => b.modified - a.modified);
  },

  async createProject(name: string, doc: ProjectDocument): Promise<ProjectRef> {
    const ref: ProjectRef = { id: createId('proj'), name: name.trim() || doc.meta.name };
    await this.saveProject(ref, doc);
    return ref;
  },

  async openProject(ref: ProjectRef): Promise<ProjectDocument> {
    const store = await openDatabase() ?? fallback;
    const entry = await store.get(ref.id);
    if (!entry) throw new Error(`Project "${ref.name}" was not found`);
    return deserializeDocument(entry.json);
  },

  async saveProject(ref: ProjectRef, doc: ProjectDocument): Promise<void> {
    const store = await openDatabase() ?? fallback;
    await store.put({ ref, json: serializeDocument(doc) });
  },

  async deleteProject(ref: ProjectRef): Promise<void> {
    const store = await openDatabase() ?? fallback;
    await store.delete(ref.id);
  },

  // Native pickers do not exist in the browser; the UI lists stored
  // projects / derives references from names instead.
};

const fallback = new MemoryStore();

/** Extension used for browser-created project references (documentation). */
export const BROWSER_PROJECT_EXTENSION = PROJECT_FILE_EXTENSION;
