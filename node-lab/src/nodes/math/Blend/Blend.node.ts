/**
 * Blend — linear interpolation between A and B (NODE_SYSTEM §2 Logic, §11.6 `logic.blend`).
 *
 * result = a + (b − a) · factor, componentwise. Colour vectors are blended in
 * linear space (the Color node already outputs linear RGBA).
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

const VALUE_TYPE = { param: 'valueType', map: { float: 'float', vec2: 'vec2', vec3: 'vec3', vec4: 'vec4' } } as const;

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export const BlendNode = defineNode({
  type: 'logic.blend',
  typeVersion: 1,
  category: 'logic',
  kind: 'value',
  label: 'Blend',
  description: 'Mixes A and B by a factor (0 = A, 1 = B). Works on numbers, vectors and colours.',
  icon: 'blend',
  keywords: ['lerp', 'mix', 'interpolate', 'crossfade'],
  inputs: [
    { id: 'a', label: 'A', type: VALUE_TYPE, default: 0 },
    { id: 'b', label: 'B', type: VALUE_TYPE, default: 1 },
    { id: 'factor', label: 'Factor', type: 'float', default: 0.5 },
  ],
  outputs: [{ id: 'result', label: 'Result', type: VALUE_TYPE }],
  params: [
    {
      id: 'valueType', label: 'Value type', control: 'select', default: 'float',
      options: [
        { value: 'float', label: 'Number' },
        { value: 'vec2', label: 'Vector 2' },
        { value: 'vec3', label: 'Vector 3' },
        { value: 'vec4', label: 'Vector 4 / Colour' },
      ],
    },
    { id: 'clampFactor', label: 'Clamp factor', control: 'toggle', default: true, description: 'Keep the factor between 0 and 1.' },
  ],
  docs: {
    whenToUse: 'Move between two values: camera start/end positions, two colours, two sizes.',
    example: 'Scroll Progress → Easing → Blend (Vector 3, A = start, B = end).factor → camera position.',
    performance: 'Pure; re-evaluated only when an input or setting changes.',
    troubleshooting: [
      'Changing “Value type” disconnects connections that no longer fit (reported by the editor in one undo step).',
      'With “Clamp factor” off, factors outside 0..1 extrapolate beyond A and B.',
    ],
    compatibleWith: ['logic.color', 'logic.vector', 'animation.easing', 'logic.mapRange'],
  },
  evaluate(_ctx, inputs, params) {
    let t = inputs.factor as number;
    if (params.clampFactor === true) t = Math.min(Math.max(t, 0), 1);
    const a = inputs.a;
    const b = inputs.b;
    if (typeof a === 'number' && typeof b === 'number') return { outputs: { result: lerp(a, b, t) } };
    const av = a as readonly number[];
    const bv = b as readonly number[];
    return { outputs: { result: av.map((c, i) => lerp(c, bv[i] ?? 0, t)) } };
  },
});
