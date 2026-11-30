/**
 * Map Range — re-map a number from one range to another (§11.6 `logic.mapRange`).
 *
 * t = (value − fromMin) / (fromMax − fromMin), optionally clamped to 0..1 and
 * shaped, then result = toMin + t · (toMax − toMin).
 * Lab decision LD-5: smoothstep/smootherstep shaping is defined on 0..1 only,
 * so it always clamps t (the same as three.js MathUtils.smoothstep).
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export function shape(t: number, interpolation: string): number {
  if (interpolation === 'smoothstep') return t * t * (3 - 2 * t);
  if (interpolation === 'smootherstep') return t * t * t * (t * (t * 6 - 15) + 10);
  return t;
}

export const MapRangeNode = defineNode({
  type: 'logic.mapRange',
  typeVersion: 1,
  category: 'logic',
  kind: 'value',
  label: 'Map Range',
  description: 'Converts a number from one range to another, e.g. scroll 0..1 to rotation 0..360.',
  icon: 'move-horizontal',
  keywords: ['remap', 'scale', 'normalize', 'lerp', 'fit', 'range'],
  inputs: [
    { id: 'value', label: 'Value', type: 'float', required: true },
    { id: 'fromMin', label: 'From Min', type: 'float', default: 0 },
    { id: 'fromMax', label: 'From Max', type: 'float', default: 1 },
    { id: 'toMin', label: 'To Min', type: 'float', default: 0 },
    { id: 'toMax', label: 'To Max', type: 'float', default: 1 },
  ],
  outputs: [{ id: 'result', label: 'Result', type: 'float' }],
  params: [
    { id: 'clamp', label: 'Clamp', control: 'toggle', default: true, description: 'Keep the result inside the target range.' },
    {
      id: 'interpolation', label: 'Interpolation', control: 'select', default: 'linear',
      options: [
        { value: 'linear', label: 'Linear' },
        { value: 'smoothstep', label: 'Smooth step' },
        { value: 'smootherstep', label: 'Smoother step' },
      ],
    },
  ],
  docs: {
    whenToUse: 'Translate one value range into another — the most common glue between inputs and effects.',
    example: 'Mouse Position.x (−1..1) → Map Range (→ −0.4..0.4) → Smooth → object rotation.',
    performance: 'Pure; re-evaluated only when an input or setting changes.',
    troubleshooting: [
      'If From Min equals From Max the input range is empty: the result is To Min and a warning is shown.',
      'Reversed ranges are allowed (e.g. 0..1 → 1..0 inverts).',
      'Smooth step / Smoother step always clamp, because the curve is defined on 0..1.',
    ],
    compatibleWith: ['input.mousePosition', 'input.scrollProgress', 'logic.smooth', 'logic.blend'],
  },
  evaluate(_ctx, inputs, params) {
    const value = inputs.value as number;
    const fromMin = inputs.fromMin as number;
    const fromMax = inputs.fromMax as number;
    const toMin = inputs.toMin as number;
    const toMax = inputs.toMax as number;
    if (fromMin === fromMax) {
      return {
        outputs: { result: toMin },
        diagnostics: [{ severity: 'warning', code: 'EMPTY_RANGE', message: 'From Min equals From Max, so the input range is empty; the result is To Min.' }],
      };
    }
    let t = (value - fromMin) / (fromMax - fromMin);
    const interpolation = params.interpolation as string;
    if (params.clamp === true || interpolation !== 'linear') t = Math.min(Math.max(t, 0), 1);
    t = shape(t, interpolation);
    return { outputs: { result: toMin + t * (toMax - toMin) } };
  },
});
