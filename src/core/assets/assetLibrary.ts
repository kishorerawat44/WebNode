/**
 * Asset library operations: import (validate → hash → dedupe → store
 * bytes → add metadata), replace, rename, delete with usage cleanup.
 */
import type { Asset, ProjectDocument } from '../document/types';
import { createId } from '../document/ids';
import { useDocumentStore } from '../store/documentStore';
import { blobStore } from './assetStore';
import { AssetFormatError, inspectAsset, sha256Hex } from './formats';

export interface ImportResult {
  name: string;
  status: 'added' | 'duplicate' | 'error';
  assetId?: string;
  message?: string;
}

export interface AssetUsage {
  kind: 'texture' | 'normalMap' | 'model' | 'element';
  ownerId: string;
  ownerName: string;
}

export function assetUsages(doc: ProjectDocument, assetId: string): AssetUsage[] {
  const out: AssetUsage[] = [];
  for (const o of doc.scene.objects) {
    if (o.material?.map === assetId) out.push({ kind: 'texture', ownerId: o.id, ownerName: o.name });
    if (o.material?.normalMap === assetId) out.push({ kind: 'normalMap', ownerId: o.id, ownerName: o.name });
    if (o.model?.assetId === assetId) out.push({ kind: 'model', ownerId: o.id, ownerName: o.name });
  }
  for (const page of doc.website.pages) {
    for (const el of page.elements) {
      if (el.props.assetId === assetId) out.push({ kind: 'element', ownerId: el.id, ownerName: el.name });
    }
  }
  return out;
}

async function readBytes(file: Blob): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer());
}

/** Build asset metadata for a file (validates; throws AssetFormatError). */
export async function describeFile(file: File, id = createId('asset')): Promise<{ asset: Asset; blob: Blob }> {
  const bytes = await readBytes(file);
  const info = inspectAsset(file.name, bytes);
  const hash = await sha256Hex(bytes);
  const asset: Asset = {
    id,
    name: file.name,
    kind: info.kind,
    mime: info.mime,
    size: bytes.length,
    hash,
    createdAt: Date.now(),
    ...(info.width !== undefined ? { width: info.width } : {}),
    ...(info.height !== undefined ? { height: info.height } : {}),
    ...(info.animations ? { animations: info.animations } : {}),
    ...(info.nodeCount !== undefined ? { nodeCount: info.nodeCount } : {}),
  };
  return { asset, blob: new Blob([bytes as unknown as BlobPart], { type: info.mime }) };
}

/** Import files into the open project (one undo step for the whole batch). */
export async function importFiles(files: readonly File[]): Promise<ImportResult[]> {
  const store = useDocumentStore.getState();
  if (!store.document) return files.map((f) => ({ name: f.name, status: 'error', message: 'No project is open.' }));
  const results: ImportResult[] = [];
  const added: Asset[] = [];
  const known = new Map(store.document.assets.map((a) => [a.hash, a]));
  for (const file of files) {
    try {
      const { asset, blob } = await describeFile(file);
      const dup = known.get(asset.hash);
      if (dup) {
        results.push({ name: file.name, status: 'duplicate', assetId: dup.id, message: `Already in the library as “${dup.name}”.` });
        continue;
      }
      await blobStore().put(asset.hash, blob);
      known.set(asset.hash, asset);
      added.push(asset);
      results.push({ name: file.name, status: 'added', assetId: asset.id });
    } catch (error) {
      results.push({
        name: file.name,
        status: 'error',
        message: error instanceof AssetFormatError ? error.message : `Could not import: ${(error as Error).message}`,
      });
    }
  }
  if (added.length) {
    useDocumentStore.getState().updateDocument((doc) => {
      doc.assets.push(...added);
    });
  }
  return results;
}

/** Replace an asset's file, keeping its id (all usages update). Kind must match. */
export async function replaceAsset(assetId: string, file: File): Promise<ImportResult> {
  const doc = useDocumentStore.getState().document;
  const current = doc?.assets.find((a) => a.id === assetId);
  if (!doc || !current) return { name: file.name, status: 'error', message: 'Asset not found.' };
  try {
    const { asset, blob } = await describeFile(file, assetId);
    if (asset.kind !== current.kind) {
      return { name: file.name, status: 'error', message: `Replace a ${current.kind} with another ${current.kind}.` };
    }
    await blobStore().put(asset.hash, blob);
    useDocumentStore.getState().updateDocument((d) => {
      const i = d.assets.findIndex((a) => a.id === assetId);
      if (i >= 0) d.assets[i] = { ...asset, createdAt: current.createdAt };
      // A model's selected clip may not exist in the new file.
      for (const o of d.scene.objects) {
        if (o.model?.assetId === assetId && o.model.animation && !(asset.animations ?? []).includes(o.model.animation)) {
          o.model.animation = null;
        }
      }
    });
    return { name: file.name, status: 'added', assetId };
  } catch (error) {
    return { name: file.name, status: 'error', message: error instanceof AssetFormatError ? error.message : (error as Error).message };
  }
}

export function renameAsset(assetId: string, name: string): void {
  const n = name.trim();
  if (!n) return;
  useDocumentStore.getState().updateDocument((doc) => {
    const a = doc.assets.find((x) => x.id === assetId);
    if (a) a.name = n;
  });
}

/**
 * Remove assets and every reference: textures are cleared, model objects
 * using them are removed, image elements lose their source. The bytes stay
 * in the shared store (other projects may use the same file).
 */
export function removeAssetsFromDocument(doc: ProjectDocument, ids: Iterable<string>): void {
  const set = new Set(ids);
  doc.assets = doc.assets.filter((a) => !set.has(a.id));
  const removedModels = new Set(doc.scene.objects.filter((o) => o.model && set.has(o.model.assetId)).map((o) => o.id));
  for (const o of doc.scene.objects) {
    if (o.material?.map && set.has(o.material.map)) o.material.map = null;
    if (o.material?.normalMap && set.has(o.material.normalMap)) o.material.normalMap = null;
    if (o.parent && removedModels.has(o.parent)) o.parent = null;
  }
  doc.scene.objects = doc.scene.objects.filter((o) => !removedModels.has(o.id));
  doc.animations.tracks = doc.animations.tracks.filter((t) => !removedModels.has(t.targetId));
  for (const page of doc.website.pages) {
    for (const el of page.elements) if (typeof el.props.assetId === 'string' && set.has(el.props.assetId)) delete el.props.assetId;
  }
}

export function deleteAssets(ids: readonly string[]): void {
  useDocumentStore.getState().updateDocument((doc) => removeAssetsFromDocument(doc, ids));
}

export async function assetBlob(asset: Pick<Asset, 'hash'>): Promise<Blob | null> {
  return blobStore().get(asset.hash);
}
