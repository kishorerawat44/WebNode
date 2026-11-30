import { describe, expect, it } from 'vitest';
import { boundsSize, gltfBounds } from './modelBounds';
import { glbMeta } from './formats';
import { glb } from '../../test/assetFixtures';

const cube = (min: number[], max: number[]) => ({ meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], accessors: [{ min, max }] });

describe('gltfBounds', () => {
  it('reads accessor min/max of a mesh node', () => {
    const b = gltfBounds({ ...cube([-1, 0, -1], [1, 2, 1]), scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }] });
    expect(b).toEqual({ min: [-1, 0, -1], max: [1, 2, 1] });
    expect(boundsSize(b!)).toEqual([2, 2, 2]);
  });

  it('applies translation, scale and rotation through the hierarchy', () => {
    const b = gltfBounds({
      ...cube([-1, -1, -1], [1, 1, 1]),
      scenes: [{ nodes: [0] }],
      nodes: [{ translation: [10, 0, 0], scale: [2, 2, 2], children: [1] }, { mesh: 0, translation: [0, 1, 0] }],
    })!;
    expect(b.min.map((v) => Math.round(v * 1000) / 1000)).toEqual([8, 0, -2]);
    expect(b.max.map((v) => Math.round(v * 1000) / 1000)).toEqual([12, 4, 2]);
    // 90° about Y swaps x and z extents.
    const r = gltfBounds({ ...cube([-2, 0, -1], [2, 1, 1]), scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] }] })!;
    expect(boundsSize(r).map((v) => Math.round(v * 1000) / 1000)).toEqual([2, 1, 4]);
  });

  it('uses a node matrix when present', () => {
    const m = [3, 0, 0, 0, 0, 3, 0, 0, 0, 0, 3, 0, 1, 2, 3, 1];
    expect(gltfBounds({ ...cube([0, 0, 0], [1, 1, 1]), scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, matrix: m }] })).toEqual({ min: [1, 2, 3], max: [4, 5, 6] });
  });

  it('returns null without usable geometry and is stored by glbMeta', () => {
    expect(gltfBounds({ nodes: [{}] })).toBeNull();
    expect(gltfBounds({ ...cube([0, 0], [1, 1]), nodes: [{ mesh: 0 }] })).toBeNull();
    const meta = glbMeta(glb({ asset: { version: '2.0' }, ...cube([-0.5, 0, -0.5], [0.5, 1.8, 0.5]), scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }] }));
    expect(meta.bounds).toEqual({ min: [-0.5, 0, -0.5], max: [0.5, 1.8, 0.5] });
  });
});

describe('Asset.bounds in saved projects', () => {
  it('accepts well-formed bounds and rejects malformed ones', async () => {
    const { createEmptyProject } = await import('../document/factory');
    const { assertValidStructure } = await import('../document/validate');
    const doc = createEmptyProject('B', 1);
    doc.assets.push({ id: 'a1', name: 'm.glb', kind: 'model', mime: 'model/gltf-binary', size: 1, hash: 'h', createdAt: 1, bounds: { min: [0, 0, 0], max: [1, 1, 1] } });
    expect(() => assertValidStructure(structuredClone(doc))).not.toThrow();
    (doc.assets[0] as unknown as { bounds: unknown }).bounds = { min: [0, 0], max: 'x' };
    expect(() => assertValidStructure(structuredClone(doc))).toThrow(/assets\[0\]\.bounds/);
  });
});
