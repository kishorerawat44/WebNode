/**
 * Distance — Euclidean distance between two points (§11.6 `logic.distance`, G2).
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

const SIZE_TYPE = { param: 'size', map: { '2': 'vec2', '3': 'vec3' } } as const;

export function distance(a: readonly number[], b: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    sum += d * d;
  }
  return Math.sqrt(sum);
}

export const DistanceNode = defineNode({
  type: 'logic.distance',
  typeVersion: 1,
  category: 'logic',
  kind: 'value',
  label: 'Distance',
  description: 'Measures how far point A is from point B.',
  icon: 'ruler',
  keywords: ['length', 'proximity', 'near', 'radius', 'magnitude'],
  inputs: [
    { id: 'a', label: 'A', type: SIZE_TYPE, required: true },
    { id: 'b', label: 'B', type: SIZE_TYPE, default: 0, description: 'Defaults to the origin.' },
  ],
  outputs: [{ id: 'distance', label: 'Distance', type: 'float' }],
  params: [
    {
      id: 'size', label: 'Size', control: 'select', default: 2,
      options: [
        { value: 2, label: 'Vector 2' },
        { value: 3, label: 'Vector 3' },
      ],
    },
  ],
  docs: {
    whenToUse: 'Proximity effects: react more strongly the closer the pointer is to a point.',
    example: 'Mouse Position → Distance (B = 0, 0) → Map Range (0..0.6 → 1..0) → Smooth → glow.',
    performance: 'Pure; re-evaluated only when a point changes.',
    troubleshooting: ['Mouse Position uses −1..1 on both axes, so the corners are √2 ≈ 1.41 from the centre.'],
    compatibleWith: ['input.mousePosition', 'logic.mapRange', 'logic.compare', 'logic.vector'],
  },
  evaluate: (_ctx, inputs) => ({
    outputs: { distance: distance(inputs.a as readonly number[], inputs.b as readonly number[]) },
  }),
});
