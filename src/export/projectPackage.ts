/**
 * Project package import (`<name>.nodeweb.zip`, written by
 * exportProjectPackage): `project.nodeweb.json` plus `assets/<sha256>`.
 *
 * - The document goes through the normal deserializer (validation and
 *   migrations), so a package from an older version opens like a file.
 * - Asset bytes are accepted only when their SHA-256 matches the entry
 *   name, and are written to the binary asset store (deduplicated).
 * - Only the two known path shapes are read; any other entry is ignored,
 *   and nothing is ever written to the filesystem by path.
 * - The project gets a new identity so it never collides with an existing one.
 */
import { deserializeDocument } from '../core/document/serialize';
import { createId } from '../core/document/ids';
import type { ProjectDocument } from '../core/document/types';
import { sha256Hex } from '../core/assets/formats';
import { blobStore } from '../core/assets/assetStore';
import { readZip } from './zip';
import { getBackend } from '../core/persistence/backend';
import { toPersistenceError } from '../core/persistence/errors';
import { useDocumentStore, type FileOpResult } from '../core/store/documentStore';
import { useSessionStore } from '../core/store/sessionStore';
import { useToastStore } from '../core/store/toastStore';
import { confirmUnsavedChanges } from '../core/files/fileActions';

export const MAX_PACKAGE_BYTES = 512 * 1024 * 1024;

export interface ImportedPackage {
  doc: ProjectDocument;
  /** Assets whose bytes were restored. */
  restored: number;
  /** Names of assets whose bytes were absent or corrupt in the package. */
  missing: string[];
}

export async function importProjectPackage(bytes: Uint8Array): Promise<ImportedPackage> {
  if (bytes.byteLength > MAX_PACKAGE_BYTES) throw new Error('The package is larger than 512 MB.');
  let entries: Map<string, Uint8Array>;
  try {
    entries = await readZip(bytes);
  } catch (error) {
    throw new Error(`Not a valid project package: ${(error as Error).message}`, { cause: error });
  }
  const json = entries.get('project.nodeweb.json');
  if (!json) throw new Error('Not a project package: project.nodeweb.json is missing.');
  const doc = deserializeDocument(new TextDecoder().decode(json));

  const verified = new Map<string, Uint8Array>();
  for (const [path, data] of entries) {
    const m = /^assets\/([0-9a-f]{64})$/.exec(path);
    if (m && (await sha256Hex(data)) === m[1]) verified.set(m[1], data);
  }
  const store = blobStore();
  const missing: string[] = [];
  let restored = 0;
  for (const asset of doc.assets) {
    const data = verified.get(asset.hash);
    if (!data) {
      missing.push(asset.name);
      continue;
    }
    if (!(await store.has(asset.hash))) await store.put(asset.hash, new Blob([data as BlobPart], { type: asset.mime }));
    restored++;
  }
  const now = Date.now();
  const { migratedFrom: _m, ...meta } = doc.meta;
  void _m;
  return { doc: { ...doc, meta: { ...meta, id: createId('doc'), createdAt: now, updatedAt: now } }, restored, missing };
}

/**
 * File → Import Project Package…: guard unsaved changes, import, store the
 * project through the active backend (desktop: asks where to save it), open it.
 */
export async function importProjectPackageFile(file: File): Promise<FileOpResult> {
  const toast = useToastStore.getState().push;
  if (useDocumentStore.getState().busy) return 'unavailable';
  if (!(await confirmUnsavedChanges('importing a project'))) return 'cancelled';
  let imported: ImportedPackage;
  try {
    imported = await importProjectPackage(new Uint8Array(await file.arrayBuffer()));
  } catch (error) {
    toast('error', `Could not import “${file.name}”: ${(error as Error).message}`);
    return 'failed';
  }
  let ref;
  try {
    ref = await getBackend().createProject(imported.doc.meta.name, imported.doc);
  } catch (error) {
    toast('error', `Could not store the imported project: ${toPersistenceError(error).message}`);
    return 'failed';
  }
  if (!ref) return 'cancelled';
  const result = await useDocumentStore.getState().openProject(ref);
  if (result !== 'ok') {
    toast('error', useDocumentStore.getState().loadError ?? 'The imported project could not be opened.');
    return result;
  }
  useSessionStore.getState().setWorkspace('canvas');
  const n = imported.doc.assets.length;
  if (imported.missing.length) toast('error', `Imported “${imported.doc.meta.name}”, but ${imported.missing.length} of ${n} asset files were missing: ${imported.missing.slice(0, 3).join(', ')}`);
  else toast('success', `Imported “${imported.doc.meta.name}” with ${imported.restored} asset file${imported.restored === 1 ? '' : 's'}`);
  return 'ok';
}
