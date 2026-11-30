/**
 * End-to-end workflows through the real stores, file actions, persistence
 * backend (fake storage), asset library and runtime — no UI shortcuts:
 *   1. add a cube → save → close → reopen → cube intact
 *   3. import a GLB and a PNG → add the model → texture the cube → save →
 *      reopen → references and bytes intact, the scene graph builds
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { useDocumentStore } from '../core/store/documentStore';
import { closeCurrentProject, openStoredProject, saveCurrentProject } from '../core/files/fileActions';
import { addSceneObject, setObjectProp } from '../workspaces/viewport/sceneActions';
import { importFiles, assetBlob } from '../core/assets/assetLibrary';
import { resetBlobStoreForTests } from '../core/assets/assetStore';
import { createModel } from '../core/document/factory';
import { SceneGraph } from '../runtime/three/sceneGraph';
import { createFakeBackend, type FakeBackend } from './fakeBackend';
import { resetStores } from './resetStores';
import { glb, png } from './assetFixtures';

let backend: FakeBackend;
vi.mock('../core/persistence/backend', () => ({ getBackend: () => backend }));

const store = () => useDocumentStore.getState();
const file = (name: string, bytes: Uint8Array) => new File([bytes as BlobPart], name);

async function reopen(): Promise<void> {
  const ref = store().projectRef!;
  expect(await closeCurrentProject()).toBe(true);
  expect(store().document).toBeNull();
  expect(await openStoredProject(ref)).toBe('ok');
}

beforeEach(async () => {
  backend = createFakeBackend();
  resetStores();
  resetBlobStoreForTests();
  await store().createProject('Workflows');
});

describe('workflow 1: cube save/reload', () => {
  it('a cube with edited transform and material survives save → close → reopen', async () => {
    const id = addSceneObject({ kind: 'mesh', geometry: 'box' })!;
    setObjectProp(id, 'position', { x: 1, y: 2, z: 3 });
    setObjectProp(id, 'material.color', '#ff8800');
    setObjectProp(id, 'name', 'Hero cube');
    expect(store().dirty).toBe(true);
    expect(await saveCurrentProject()).toBe('ok');
    expect(store().dirty).toBe(false);
    await reopen();
    const cube = store().document!.scene.objects.find((o) => o.id === id)!;
    expect(cube).toMatchObject({ name: 'Hero cube', kind: 'mesh', position: { x: 1, y: 2, z: 3 } });
    expect(cube.geometry?.type).toBe('box');
    expect(cube.material!.color).toBe('#ff8800');
  });
});

describe('workflow 3: GLB + material texture', () => {
  it('imports assets, uses them in the scene, and keeps everything across reopen', async () => {
    const results = await importFiles([file('robot.glb', glb({ asset: { version: '2.0' }, scenes: [{ nodes: [] }], scene: 0, animations: [] })), file('wood.png', png(4, 4))]);
    expect(results.map((r) => r.status)).toEqual(['added', 'added']);
    const [model, texture] = store().document!.assets;
    const cubeId = addSceneObject({ kind: 'mesh', geometry: 'box' })!;
    setObjectProp(cubeId, 'material.map', texture.id);
    store().updateDocument((d) => void d.scene.objects.push(createModel(model.id, 'Robot', 'robot')));
    expect(await saveCurrentProject()).toBe('ok');
    await reopen();

    const doc = store().document!;
    expect(doc.assets.map((a) => a.name)).toEqual(['robot.glb', 'wood.png']);
    expect(doc.scene.objects.find((o) => o.id === cubeId)!.material!.map).toBe(texture.id);
    expect(doc.scene.objects.find((o) => o.id === 'robot')!.model!.assetId).toBe(model.id);
    expect(await assetBlob(texture)).not.toBeNull();
    expect(await assetBlob(model)).not.toBeNull();

    const graph = new SceneGraph();
    graph.sync(doc.scene);
    expect(graph.get(cubeId)).toBeInstanceOf(THREE.Object3D);
    expect(graph.get('robot')).toBeInstanceOf(THREE.Object3D);
    graph.dispose();
  });
});
