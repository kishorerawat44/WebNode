/**
 * Asset runtime for the editor: object URLs for stored asset bytes and a
 * cached GLB/glTF loader, wired into the editor SceneGraph. URLs are
 * created when a project's assets are loaded and revoked when they are no
 * longer referenced (no leaks across projects).
 */
import type * as THREE from 'three';
import { create } from 'zustand';
import type { ProjectDocument } from '../../core/document/types';
import { blobStore } from '../../core/assets/assetStore';
import { useDocumentStore } from '../../core/store/documentStore';
import { configureEditorScene, editorSceneGraph } from '../three/editorScene';

const urls = new Map<string, string>(); // hash → object URL
const models = new Map<string, Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] } | null>>(); // hash → parsed
let doc: ProjectDocument | null = null;

/** Bumped whenever new object URLs become available (thumbnails re-render). */
export const useAssetUrls = create<{ version: number }>(() => ({ version: 0 }));

function hashOf(assetId: string): string | undefined {
  return doc?.assets.find((a) => a.id === assetId)?.hash;
}

/** Synchronous URL for an asset whose bytes are loaded (undefined otherwise). */
export function assetUrl(assetId: string): string | undefined {
  const h = hashOf(assetId);
  return h ? urls.get(h) : undefined;
}

/** Ensure object URLs exist for every asset of the document; revoke unused ones. */
export async function loadAssetUrls(next: ProjectDocument): Promise<number> {
  doc = next;
  const wanted = new Set(next.assets.map((a) => a.hash));
  for (const [hash, url] of urls) {
    if (!wanted.has(hash)) {
      URL.revokeObjectURL?.(url);
      urls.delete(hash);
      models.delete(hash);
    }
  }
  let created = 0;
  for (const a of next.assets) {
    if (urls.has(a.hash)) continue;
    const blob = await blobStore().get(a.hash);
    if (!blob || typeof URL.createObjectURL !== 'function') continue;
    urls.set(a.hash, URL.createObjectURL(blob));
    created++;
  }
  if (created) useAssetUrls.setState((s) => ({ version: s.version + 1 }));
  return created;
}

async function parseModel(hash: string): Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] } | null> {
  const blob = await blobStore().get(hash);
  if (!blob) return null;
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const buffer = await blob.arrayBuffer();
  const loader = new GLTFLoader();
  return new Promise((resolve) => {
    loader.parse(
      buffer,
      '',
      (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations }),
      () => resolve(null),
    );
  });
}

export function loadModelAsset(assetId: string) {
  const h = hashOf(assetId);
  if (!h) return Promise.resolve(null);
  let p = models.get(h);
  if (!p) {
    p = parseModel(h);
    models.set(h, p);
  }
  return p;
}

/** Wire the asset runtime into the editor scene and follow the document. */
export function installAssetRuntime(): () => void {
  doc = useDocumentStore.getState().document;
  configureEditorScene({ assetUrl, loadModel: loadModelAsset });
  const refresh = (d: ProjectDocument | null) => {
    if (!d) {
      doc = null;
      return;
    }
    void loadAssetUrls(d).then((created) => {
      // Textures that were unavailable at first sync can now load.
      if (created > 0 && useDocumentStore.getState().document === d) editorSceneGraph();
    });
  };
  refresh(useDocumentStore.getState().document);
  return useDocumentStore.subscribe((s, prev) => {
    if (s.document?.assets !== prev.document?.assets || s.document?.meta.id !== prev.document?.meta.id) refresh(s.document);
    else doc = s.document;
  });
}
