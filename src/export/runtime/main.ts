/**
 * Entry of the exported site's runtime.js (bundled by
 * build-tools/runtimeBundle.ts into one IIFE with three.js inlined).
 * Reads the embedded project data and mounts the player on `.nw-scene`.
 */
import type * as THREE from 'three';
import type { ProjectDocument } from '../../core/document/types';
import { mountPlayer } from '../../runtime/player/player';

interface RuntimeData {
  format: 'nodeweb-runtime';
  version: number;
  document: ProjectDocument;
  assets: Record<string, string>;
}

function start(): void {
  const el = document.getElementById('nodeweb-data');
  if (!el?.textContent) return;
  let data: RuntimeData;
  try {
    data = JSON.parse(el.textContent) as RuntimeData;
  } catch {
    console.error('NODEWEB: runtime data is corrupt.');
    return;
  }
  if (data.format !== 'nodeweb-runtime' || data.version !== 1) {
    console.error('NODEWEB: unsupported runtime data version.');
    return;
  }
  const models = new Map<string, Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] } | null>>();
  const loadModel = (id: string) => {
    const url = data.assets[id];
    if (!url) return Promise.resolve(null);
    let p = models.get(url);
    if (!p) {
      p = (async () => {
        try {
          const [{ GLTFLoader }, res] = await Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'), fetch(url)]);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const buf = await res.arrayBuffer();
          return await new Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] } | null>((resolve) =>
            new GLTFLoader().parse(buf, '', (g) => resolve({ scene: g.scene, animations: g.animations }), () => resolve(null)),
          );
        } catch (error) {
          console.error(`NODEWEB: could not load model ${url}`, error);
          return null;
        }
      })();
      models.set(url, p);
    }
    return p;
  };
  const player = mountPlayer({ doc: data.document, win: window, assetUrl: (id) => data.assets[id], loadModel });
  window.addEventListener('pagehide', () => player.dispose(), { once: true });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();
