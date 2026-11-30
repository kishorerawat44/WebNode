/**
 * Binary asset store — asset bytes keyed by SHA-256, in their own
 * IndexedDB database (`nodeweb-assets`), separate from project documents
 * (documents hold metadata only). Identical files are stored once.
 * Falls back to memory where IndexedDB is unavailable (tests, private mode).
 */
export const ASSET_DB = 'nodeweb-assets';
const STORE = 'blobs';

export interface BlobStore {
  put(hash: string, blob: Blob): Promise<void>;
  get(hash: string): Promise<Blob | null>;
  has(hash: string): Promise<boolean>;
  delete(hash: string): Promise<void>;
}

class MemoryBlobStore implements BlobStore {
  private map = new Map<string, Blob>();
  async put(hash: string, blob: Blob) {
    this.map.set(hash, blob);
  }
  async get(hash: string) {
    return this.map.get(hash) ?? null;
  }
  async has(hash: string) {
    return this.map.has(hash);
  }
  async delete(hash: string) {
    this.map.delete(hash);
  }
}

class IdbBlobStore implements BlobStore {
  private db: Promise<IDBDatabase>;
  constructor(factory: IDBFactory) {
    this.db = new Promise((resolve, reject) => {
      const req = factory.open(ASSET_DB, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Could not open the asset store'));
    });
  }
  private async run<T>(mode: IDBTransactionMode, body: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = body(tx.objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Asset store error'));
    });
  }
  async put(hash: string, blob: Blob) {
    await this.run('readwrite', (s) => s.put(blob, hash));
  }
  async get(hash: string) {
    const v = await this.run<unknown>('readonly', (s) => s.get(hash));
    return v instanceof Blob ? v : null;
  }
  async has(hash: string) {
    return (await this.run<number>('readonly', (s) => s.count(hash))) > 0;
  }
  async delete(hash: string) {
    await this.run('readwrite', (s) => s.delete(hash));
  }
}

let store: BlobStore | null = null;

export function blobStore(): BlobStore {
  if (!store) {
    store = typeof indexedDB === 'undefined' || indexedDB === null ? new MemoryBlobStore() : new IdbBlobStore(indexedDB);
  }
  return store;
}

export function resetBlobStoreForTests(): void {
  store = new MemoryBlobStore();
}
