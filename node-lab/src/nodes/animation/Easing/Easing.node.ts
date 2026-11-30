/**
 * Easing — shape a 0..1 progress value (§2 Animation (MVP), §11.6 `animation.easing`).
 * Cubic presets matching UI_UX §7: linear, ease-in, ease-out, ease-in-out.
 * The input is clamped to 0..1. Owned by Phase 12; pure, so it needs no runtime.
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export const EASING_PRESETS = ['linear', 'easeIn', 'easeOut', 'easeInOut'] as const;
export type EasingPreset = (typeof EASING_PRESETS)[number];

export function ease(preset: EasingPreset, t: number): number {
  const x = Math.min(Math.max(t, 0), 1);
  switch (preset) {
    case 'linear': return x;
    case 'easeIn': return x * x * x;
    case 'easeOut': return 1 - Math.pow(1 - x, 3);
    case 'easeInOut': return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }
}

export const EasingNode = defineNode({
  type: 'animation.easing',
  typeVersion: 1,
  category: 'animation',
  kind: 'value',
  label: 'Easing',
  description: 'Makes linear progress start or stop gently (ease in, ease out).',
  icon: 'spline',
  keywords: ['ease', 'curve', 'tween', 'interpolation', 'cubic'],
  inputs: [{ id: 't', label: 'Progress', type: 'float', required: true, description: '0..1 (clamped).' }],
  outputs: [{ id: 'value', label: 'Value', type: 'float' }],
  params: [
    {
      id: 'preset', label: 'Curve', control: 'select', default: 'easeInOut',
      options: [
        { value: 'linear', label: 'Linear' },
        { value: 'easeIn', label: 'Ease in' },
        { value: 'easeOut', label: 'Ease out' },
        { value: 'easeInOut', label: 'Ease in-out' },
      ],
    },
  ],
  docs: {
    whenToUse: 'Natural-feeling motion from linear progress such as Scroll Progress or Animation Progress.',
    example: 'Scroll Progress → Easing (ease in-out) → Blend.factor.',
    performance: 'Pure; re-evaluated only when progress or the curve change.',
    troubleshooting: ['Inputs outside 0..1 are clamped. Use Map Range first to convert other ranges.'],
    compatibleWith: ['input.scrollProgress', 'animation.animationProgress', 'animation.loop', 'logic.blend'],
  },
  evaluate: (_ctx, inputs, params) => ({ outputs: { value: ease(params.preset as EasingPreset, inputs.t as number) } }),
});
