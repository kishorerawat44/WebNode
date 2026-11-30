/**
 * Combine Vector — components → vector (§11.6 `logic.combineVector`).
 * Unconnected components use their inline values (default 0).
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

const SIZE_TYPE = { param: 'size', map: { '2': 'vec2', '3': 'vec3', '4': 'vec4' } } as const;

export const CombineVectorNode = defineNode({
  type: 'logic.combineVector',
  typeVersion: 1,
  category: 'logic',
  kind: 'value',
  label: 'Combine Vector',
  description: 'Builds a vector from X, Y, Z and W numbers.',
  icon: 'group',
  keywords: ['compose', 'make', 'xyz', 'rgba', 'join'],
  inputs: [
    { id: 'x', label: 'X', type: 'float', default: 0 },
    { id: 'y', label: 'Y', type: 'float', default: 0 },
    { id: 'z', label: 'Z', type: 'float', default: 0, visibleWhen: { param: 'size', in: [3, 4] } },
    { id: 'w', label: 'W', type: 'float', default: 0, visibleWhen: { param: 'size', in: [4] } },
  ],
  outputs: [{ id: 'vector', label: 'Vector', type: SIZE_TYPE }],
  params: [
    {
      id: 'size', label: 'Size', control: 'select', default: 3,
      options: [
        { value: 2, label: 'Vector 2' },
        { value: 3, label: 'Vector 3' },
        { value: 4, label: 'Vector 4 / Colour' },
      ],
    },
  ],
  docs: {
    whenToUse: 'Drive one axis from a number and keep the others fixed, e.g. rotate only around Y.',
    example: 'Smooth.value → Combine Vector.y (x = 0, z = 0) → object rotation.',
    performance: 'Pure; re-evaluated only when a component changes.',
    compatibleWith: ['logic.smooth', 'logic.mapRange', 'logic.blend', 'logic.distance'],
  },
  evaluate(_ctx, inputs, params) {
    const size = params.size as number;
    const all = [inputs.x as number, inputs.y as number, (inputs.z as number | undefined) ?? 0, (inputs.w as number | undefined) ?? 0];
    return { outputs: { vector: all.slice(0, size) } };
  },
});
