/** Asset UI commands: import with feedback, add a model to the scene, apply a texture. */
import { importFiles, replaceAsset } from '../../core/assets/assetLibrary';
import { createModel } from '../../core/document/factory';
import { findObject } from '../../core/document/queries';
import { useDocumentStore } from '../../core/store/documentStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { useToastStore } from '../../core/store/toastStore';
import { addObject } from '../../core/scene/sceneOps';
import { loadAssetUrls } from '../../runtime/assets/assetRuntime';

export async function importWithFeedback(files: readonly File[]): Promise<void> {
  if (!files.length) return;
  const results = await importFiles(files);
  const toast = useToastStore.getState().push;
  const added = results.filter((r) => r.status === 'added');
  for (const r of results) {
    if (r.status === 'error') toast('error', `${r.name}: ${r.message}`);
    if (r.status === 'duplicate') toast('info', `${r.name}: ${r.message}`);
  }
  if (added.length) {
    toast('success', added.length === 1 ? `Imported ${added[0].name}` : `Imported ${added.length} assets`);
    useSessionStore.getState().selectMany('asset', added.map((r) => r.assetId as string));
  }
  const doc = useDocumentStore.getState().document;
  if (doc) await loadAssetUrls(doc);
}

export async function replaceWithFeedback(assetId: string, file: File): Promise<void> {
  const r = await replaceAsset(assetId, file);
  useToastStore.getState().push(r.status === 'error' ? 'error' : 'success', r.status === 'error' ? `${file.name}: ${r.message}` : `Replaced with ${file.name}`);
  const doc = useDocumentStore.getState().document;
  if (doc) await loadAssetUrls(doc);
}

export function addModelToScene(assetId: string): string | null {
  const doc = useDocumentStore.getState().document;
  const asset = doc?.assets.find((a) => a.id === assetId && a.kind === 'model');
  if (!asset) return null;
  const obj = createModel(asset.id, asset.name.replace(/\.(glb|gltf)$/i, ''));
  if (asset.animations?.length) obj.model!.animation = asset.animations[0];
  useDocumentStore.getState().updateDocument((d) => void addObject(d, obj));
  useSessionStore.getState().select({ kind: 'object', id: obj.id });
  return obj.id;
}

/** Apply an image asset as the texture of the given (or selected) mesh objects. */
export function applyTexture(assetId: string, objectIds?: string[]): number {
  const doc = useDocumentStore.getState().document;
  const s = useSessionStore.getState();
  const ids = objectIds ?? (s.selection?.kind === 'object' ? s.selected : []);
  const targets = ids.filter((id) => doc && findObject(doc, id)?.material && findObject(doc, id)?.kind === 'mesh');
  if (!targets.length) {
    useToastStore.getState().push('info', 'Select a mesh in the 3D viewport first.');
    return 0;
  }
  useDocumentStore.getState().updateDocument((d) => {
    for (const id of targets) {
      const o = findObject(d, id);
      if (o?.material) o.material.map = assetId;
    }
  });
  return targets.length;
}
