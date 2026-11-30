import { describe, expect, it } from 'vitest';
import { createEmptyProject, createMesh } from '../core/document/factory';
import type { Asset, ProjectDocument } from '../core/document/types';
import { findReferenceIssues } from '../core/document/validate';
import { runTool } from './tools';

const robot: Asset = { id: 'asset_robot', name: 'robot.glb', kind: 'model', mime: 'model/gltf-binary', size: 2048, hash: 'h1', createdAt: 1, animations: ['Idle', 'Wave'], nodeCount: 3, bounds: { min: [-0.5, -1, -0.25], max: [0.5, 3, 0.25] } };
const old: Asset = { id: 'asset_old', name: 'old.glb', kind: 'model', mime: 'model/gltf-binary', size: 10, hash: 'h2', createdAt: 1 };
const photo: Asset = { id: 'asset_photo', name: 'cafe.jpg', kind: 'image', mime: 'image/jpeg', size: 4096, hash: 'h3', createdAt: 1, width: 1600, height: 900 };

function project(): ProjectDocument {
  const doc = createEmptyProject('Assets', 1);
  doc.assets.push(robot, old, photo);
  doc.scene.objects.push(createMesh('box', 'Card', 'card'));
  return doc;
}

describe('asset tools', () => {
  it('list_assets describes images and models with usage', () => {
    const doc = project();
    doc.scene.objects[0].material!.map = 'asset_photo';
    const r = runTool(doc, 'list_assets', {});
    expect(r.ok).toBe(true);
    const assets = (r.result as { assets: Record<string, unknown>[] }).assets;
    expect(assets).toHaveLength(3);
    expect(assets[0]).toMatchObject({ id: 'asset_robot', kind: 'model', animations: ['Idle', 'Wave'], modelSizeMetres: { x: 1, y: 4, z: 0.5 }, usedBy: [] });
    expect(assets[2]).toMatchObject({ id: 'asset_photo', pixels: '1600×900', usedBy: ['texture on Card (card)'] });
    expect((runTool(doc, 'list_assets', { kind: 'image' }).result as { assets: unknown[] }).assets).toHaveLength(1);
  });

  it('adds a model, fits its size, rests it on the ground and plays a clip', () => {
    const r = runTool(project(), 'add_scene_object', { kind: 'model', assetId: 'asset_robot', fitSize: 2, position: { x: 3, y: 0, z: 0 }, animation: 'Wave' });
    expect(r.ok).toBe(true);
    const obj = r.doc.scene.objects.find((o) => o.kind === 'model')!;
    expect(obj.name).toBe('robot');
    expect(obj.model).toEqual({ assetId: 'asset_robot', animation: 'Wave' });
    expect(obj.scale).toEqual({ x: 0.5, y: 0.5, z: 0.5 }); // largest side 4 m → 2 m
    expect(obj.position).toEqual({ x: 3, y: 0.5, z: 0 }); // min y −1 × 0.5 lifted to the ground
    expect(findReferenceIssues(r.doc)).toEqual([]);
  });

  it('rejects wrong ids, unknown clips and fitSize without size data', () => {
    expect(runTool(project(), 'add_scene_object', { kind: 'model', assetId: 'asset_photo' }).summary).toMatch(/not a 3D model/);
    expect(runTool(project(), 'add_scene_object', { kind: 'model', assetId: 'nope' }).summary).toMatch(/list_assets/);
    expect(runTool(project(), 'add_scene_object', { kind: 'model', assetId: 'asset_robot', animation: 'Dance' }).summary).toMatch(/Idle, Wave/);
    expect(runTool(project(), 'add_scene_object', { kind: 'model', assetId: 'asset_old', fitSize: 1 }).summary).toMatch(/re-import/);
    expect(runTool(project(), 'add_scene_object', { kind: 'model', assetId: 'asset_old' }).ok).toBe(true);
    expect(runTool(project(), 'add_scene_object', { kind: 'mesh', geometry: 'box', fitSize: 1 }).summary).toMatch(/only for kind "model"/);
  });

  it('update_scene_object sets textures, model clips and size', () => {
    const doc = project();
    const tex = runTool(doc, 'update_scene_object', { id: 'card', material: { textureAssetId: 'asset_photo' } });
    expect(tex.ok).toBe(true);
    expect(tex.doc.scene.objects[0].material!.map).toBe('asset_photo');
    expect(runTool(tex.doc, 'update_scene_object', { id: 'card', material: { textureAssetId: '' } }).doc.scene.objects[0].material!.map).toBeNull();
    expect(runTool(doc, 'update_scene_object', { id: 'card', material: { textureAssetId: 'asset_robot' } }).summary).toMatch(/not an image/);
    expect(runTool(doc, 'update_scene_object', { id: 'card', modelAnimation: 'Idle' }).summary).toMatch(/not an imported 3D model/);

    const added = runTool(doc, 'add_scene_object', { kind: 'model', assetId: 'asset_robot' });
    const id = added.doc.scene.objects.find((o) => o.kind === 'model')!.id;
    const upd = runTool(added.doc, 'update_scene_object', { id, modelAnimation: 'Idle', fitSize: 8 });
    expect(upd.ok).toBe(true);
    const m = upd.doc.scene.objects.find((o) => o.id === id)!;
    expect(m.model!.animation).toBe('Idle');
    expect(m.scale.x).toBe(2);
    expect(runTool(upd.doc, 'update_scene_object', { id, modelAnimation: '' }).doc.scene.objects.find((o) => o.id === id)!.model!.animation).toBeNull();
  });
});
