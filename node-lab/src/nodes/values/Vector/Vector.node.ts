/**
 * Vector — a constant 3D vector (NODE_SYSTEM §11.6 `logic.vector`).
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export const VectorNode = defineNode({
  type: 'logic.vector',
  typeVersion: 1,
  category: 'logic',
  kind: 'source',
  label: 'Vector',
  description: 'Outputs a constant 3D vector (x, y, z).',
  icon: 'move-3d',
  keywords: ['constant', 'vec3', 'position', 'direction'],
  inputs: [],
  outputs: [{ id: 'value', label: 'Vector', type: 'vec3' }],
  params: [
    { id: 'x', label: 'X', control: 'number', default: 0 },
    { id: 'y', label: 'Y', control: 'number', default: 0 },
    { id: 'z', label: 'Z', control: 'number', default: 0 },
  ],
  docs: {
    whenToUse: 'A fixed position, direction or offset, e.g. the start and end points of a camera move.',
    example: 'Vector (0, 2, 5) → Blend.a and Vector (0, 1, 2) → Blend.b, driven by Scroll Progress.',
    performance: 'Evaluated once.',
    compatibleWith: ['logic.blend', 'logic.distance', 'logic.splitVector'],
  },
  evaluate: (_ctx, _inputs, params) => ({
    outputs: { value: [params.x as number, params.y as number, params.z as number] },
  }),
});
