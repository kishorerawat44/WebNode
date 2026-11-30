import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createCamera, createEmptyProject, createGroup, createLight, createMesh, createModel, createText } from '../document/factory';
import { addObject, deleteObjects, duplicateObjects, groupObjects, reparent, setObjectValue, topLevel, ungroup, withDescendants } from './sceneOps';
import { SceneGraph } from '../../runtime/three/sceneGraph';
import type { ProjectDocument } from '../document/types';
import { serializeDocument, deserializeDocument } from '../document/serialize';

function doc(): ProjectDocument {
  const d = createEmptyProject('Scene');
  addObject(d, createGroup('G', 'g'));
  addObject(d, createMesh('box', 'Cube', 'cube'), 'g');
  addObject(d, createMesh('sphere', 'Ball', 'ball'));
  addObject(d, createCamera('Cam', 'cam'));
  return d;
}

describe('scene operations', () => {
  it('adds a camera as the active camera when none is set', () => {
    expect(doc().scene.activeCameraId).toBe('cam');
  });

  it('deletes with descendants, drops their tracks and repairs the active camera', () => {
    const d = doc();
    d.animations.tracks.push({ id: 't', targetId: 'cube', property: 'position.x', visible: true, locked: false, keyframes: [] });
    expect(deleteObjects(d, ['g', 'cam']).sort()).toEqual(['cam', 'cube', 'g']);
    expect(d.scene.objects.map((o) => o.id)).toEqual(['ball']);
    expect(d.animations.tracks).toEqual([]);
    expect(d.scene.activeCameraId).toBeNull();
  });

  it('duplicates a hierarchy with fresh ids and offset', () => {
    const d = doc();
    const [copy] = duplicateObjects(d, ['g', 'cube']);
    const c = d.scene.objects.find((o) => o.id === copy)!;
    expect(c.name).toBe('G copy');
    expect(c.position.x).toBe(0.5);
    const child = d.scene.objects.find((o) => o.parent === copy)!;
    expect(child.name).toBe('Cube');
    expect(child.id).not.toBe('cube');
    expect(d.scene.objects).toHaveLength(6);
  });

  it('refuses cyclic and unknown parents', () => {
    const d = doc();
    expect(reparent(d, 'g', 'cube')).toBe(false);
    expect(reparent(d, 'g', 'g')).toBe(false);
    expect(reparent(d, 'ball', 'nope')).toBe(false);
    expect(reparent(d, 'ball', 'g')).toBe(true);
    expect(withDescendants(d, ['g']).sort()).toEqual(['ball', 'cube', 'g']);
    expect(topLevel(d, ['cube', 'g'])).toEqual(['g']);
  });

  it('groups around the average position and ungroups preserving positions', () => {
    const d = doc();
    d.scene.objects.find((o) => o.id === 'ball')!.position = { x: 2, y: 0, z: 0 };
    d.scene.objects.find((o) => o.id === 'cam')!.position = { x: 4, y: 0, z: 0 };
    const gid = groupObjects(d, ['ball', 'cam'])!;
    const group = d.scene.objects.find((o) => o.id === gid)!;
    expect(group.position.x).toBe(3);
    expect(d.scene.objects.find((o) => o.id === 'ball')!.position.x).toBe(-1);
    expect(ungroup(d, gid).sort()).toEqual(['ball', 'cam']);
    expect(d.scene.objects.find((o) => o.id === 'ball')!.position.x).toBe(2);
    expect(d.scene.objects.some((o) => o.id === gid)).toBe(false);
  });

  it('sets nested values by path', () => {
    const d = doc();
    expect(setObjectValue(d, 'cube', 'material.roughness', 0.9)).toBe(true);
    expect(d.scene.objects.find((o) => o.id === 'cube')!.material!.roughness).toBe(0.9);
    expect(setObjectValue(d, 'cam', 'material.roughness', 1)).toBe(false);
  });
});

describe('workflow 1 — a cube survives save and reload', () => {
  it('serializes and deserializes the scene unchanged', () => {
    const d = doc();
    const cube = d.scene.objects.find((o) => o.id === 'cube')!;
    cube.position = { x: 1, y: 2, z: 3 };
    cube.material!.color = '#ff8800';
    const back = deserializeDocument(serializeDocument(d));
    expect(back.scene).toEqual(d.scene);
  });
});

describe('SceneGraph (three.js sync)', () => {
  it('builds objects, parents them and applies properties', () => {
    const d = doc();
    addObject(d, createLight('spot', 'Spot', 'spot'));
    addObject(d, createLight('hemisphere', 'Hemi', 'hemi'));
    addObject(d, createText('Hi', 'txt'));
    const g = new SceneGraph();
    g.sync(d.scene);
    const cube = g.get('cube') as THREE.Mesh;
    expect(cube).toBeInstanceOf(THREE.Mesh);
    expect(cube.geometry).toBeInstanceOf(THREE.BoxGeometry);
    expect(cube.parent).toBe(g.get('g'));
    expect(g.get('ball')?.parent).toBe(g.root);
    expect(g.get('spot')).toBeInstanceOf(THREE.SpotLight);
    expect(g.get('hemi')).toBeInstanceOf(THREE.HemisphereLight);
    expect(g.get('cam')).toBeInstanceOf(THREE.PerspectiveCamera);
    expect(g.activeCamera(d.scene)).toBe(g.get('cam'));
    expect((cube.material as THREE.MeshStandardMaterial).color.getHexString()).toBe('8fa3ff');
  });

  it('updates in place, rebuilds on geometry change and disposes removed objects', () => {
    const d = doc();
    const g = new SceneGraph();
    g.sync(d.scene);
    const before = g.get('cube') as THREE.Mesh;
    const cube = d.scene.objects.find((o) => o.id === 'cube')!;
    cube.position.x = 5;
    cube.material!.roughness = 0.2;
    g.sync(structuredClone(d.scene));
    expect(g.get('cube')).toBe(before);
    expect(before.position.x).toBe(5);
    expect((before.material as THREE.MeshStandardMaterial).roughness).toBe(0.2);

    cube.geometry = { type: 'torus', params: { radius: 1, tube: 0.2, radialSegments: 8, tubularSegments: 16 } };
    g.sync(structuredClone(d.scene));
    expect(g.get('cube')).not.toBe(before);
    expect((g.get('cube') as THREE.Mesh).geometry).toBeInstanceOf(THREE.TorusGeometry);

    let disposed = false;
    (g.get('ball') as THREE.Mesh).geometry.addEventListener('dispose', () => (disposed = true));
    d.scene.objects = d.scene.objects.filter((o) => o.id !== 'ball');
    g.sync(structuredClone(d.scene));
    expect(g.get('ball')).toBeUndefined();
    expect(disposed).toBe(true);
  });

  it('applies runtime overrides and restores document values afterwards', () => {
    const d = doc();
    const g = new SceneGraph();
    g.sync(d.scene);
    g.applyOverrides(new Map([['cube', new Map<string, number | string>([['rotation.y', 1.5], ['material.color', '#ff0000']])]]));
    const cube = g.get('cube') as THREE.Mesh;
    expect(cube.rotation.y).toBe(1.5);
    expect((cube.material as THREE.MeshStandardMaterial).color.getHexString()).toBe('ff0000');
    g.applyOverrides(new Map());
    expect(cube.rotation.y).toBe(0);
    expect((cube.material as THREE.MeshStandardMaterial).color.getHexString()).toBe('8fa3ff');
  });

  it('animates visibility and opacity through overrides (timeline values)', () => {
    const d = doc();
    const g = new SceneGraph();
    g.sync(d.scene);
    const cube = g.get('cube') as THREE.Mesh;
    const mat = cube.material as THREE.MeshStandardMaterial;
    g.applyOverrides(new Map([['cube', new Map<string, number | string>([['visible', 0.2], ['material.opacity', 0.25]])]]));
    expect(cube.visible).toBe(false);
    expect(mat.opacity).toBe(0.25);
    expect(mat.transparent).toBe(true);
    g.applyOverrides(new Map([['cube', new Map<string, number | string>([['visible', 0.8]])]]));
    expect(cube.visible).toBe(true);
    expect(mat.opacity).toBe(1);
    g.applyOverrides(new Map());
    expect(cube.visible).toBe(true);
  });

  it('picks the owning object id from any descendant mesh', () => {
    const d = doc();
    const g = new SceneGraph({ helpers: true });
    g.sync(d.scene);
    expect(g.pick(g.get('cube')!)).toBe('cube');
    expect(g.pick(g.get('cam')!.children[0])).toBe('cam');
    expect(g.pick(null)).toBeNull();
  });

  it('marks a model with a missing asset instead of failing', async () => {
    const d = doc();
    addObject(d, createModel('asset-x', 'Robot', 'robot'));
    const g = new SceneGraph({ loadModel: async () => null });
    g.sync(d.scene);
    await Promise.resolve();
    await Promise.resolve();
    const holder = g.get('robot')!;
    expect(holder.children.some((c) => c.userData.missing)).toBe(true);
  });

  it('loads a model, clones it and plays a selected clip', async () => {
    const d = doc();
    const model = createModel('asset-y', 'Bot', 'bot');
    model.model!.animation = 'Spin';
    addObject(d, model);
    const source = new THREE.Group();
    source.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
    const clip = new THREE.AnimationClip('Spin', 1, [new THREE.NumberKeyframeTrack('.rotation[y]', [0, 1], [0, Math.PI])]);
    const g = new SceneGraph({ loadModel: async () => ({ scene: source, animations: [clip] }) });
    g.sync(d.scene);
    await new Promise((r) => setTimeout(r, 0));
    expect(g.clipsOf('bot')).toEqual(['Spin']);
    expect(g.get('bot')!.children[0]).not.toBe(source);
    g.update(0.5);
    expect(g.get('bot')!.children[0].rotation.y).toBeCloseTo(Math.PI / 2, 3);
  });

  it('dispose releases everything', () => {
    const g = new SceneGraph();
    g.sync(doc().scene);
    g.dispose();
    expect(g.ids()).toEqual([]);
    expect(g.root.children).toHaveLength(0);
  });
});
