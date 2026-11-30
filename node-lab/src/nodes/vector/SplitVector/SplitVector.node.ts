/**
 * Split Vector — vector → components (§11.6 `logic.splitVector`). This is the
 * explicit Channel node NODE_SYSTEM §5 requires for vec → float.
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

const SIZE_TYPE = { param: 'size', map: { '2': 'vec2', '3': 'vec3', '4': 'vec4' } } as const;

export const SplitVectorNode = defineNode({
  type: 'logic.splitVector',
  typeVersion: 1,
  category: 'logic',
  kind: 'value',
  label: 'Split Vector',
  description: 'Splits a vector into its X, Y, Z and W numbers.',
  icon: 'ungroup',
  keywords: ['separate', 'channel', 'components', 'xyz', 'rgba', 'reduce'],
  inputs: [{ id: 'vector', label: 'Vector', type: SIZE_TYPE, required: true }],
  outputs: [
    { id: 'x', label: 'X', type: 'float' },
    { id: 'y', label: 'Y', type: 'float' },
    { id: 'z', label: 'Z', type: 'float', visibleWhen: { param: 'size', in: [3, 4] } },
    { id: 'w', label: 'W', type: 'float', visibleWhen: { param: 'size', in: [4] } },
  ],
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
    whenToUse: 'Use one axis of a vector, e.g. only the horizontal mouse position.',
    example: 'Mouse Position.position → Split Vector (size 2).x → Map Range.',
    performance: 'Pure; re-evaluated only when the vector changes.',
    compatibleWith: ['input.mousePosition', 'logic.vector', 'logic.color', 'logic.mapRange'],
  },
  evaluate(_ctx, inputs, params) {
    const v = inputs.vector as readonly number[];
    const size = Number(params.size);
    const outputs: Record<string, number> = { x: v[0] ?? 0, y: v[1] ?? 0 };
    if (size >= 3) outputs.z = v[2] ?? 0;
    if (size >= 4) outputs.w = v[3] ?? 0;
    return { outputs };
  },
});
