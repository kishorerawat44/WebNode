/**
 * Clamp — limit a number to a range (NODE_SYSTEM §2 Logic, §11.6 `logic.clamp`).
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export const ClampNode = defineNode({
  type: 'logic.clamp',
  typeVersion: 1,
  category: 'logic',
  kind: 'value',
  label: 'Clamp',
  description: 'Keeps a number between a minimum and a maximum.',
  icon: 'arrow-down-up',
  keywords: ['limit', 'range', 'bound', 'saturate'],
  inputs: [
    { id: 'value', label: 'Value', type: 'float', required: true },
    { id: 'min', label: 'Min', type: 'float', default: 0 },
    { id: 'max', label: 'Max', type: 'float', default: 1 },
  ],
  outputs: [{ id: 'result', label: 'Result', type: 'float' }],
  params: [],
  docs: {
    whenToUse: 'Stop a value from overshooting, e.g. keep a scroll-driven opacity between 0 and 1.',
    example: 'Math (multiply) → Clamp (0..1) → Blend.factor.',
    performance: 'Pure; re-evaluated only when an input changes.',
    troubleshooting: ['If Min is greater than Max they are swapped and an info message explains it.'],
    compatibleWith: ['logic.math', 'logic.mapRange', 'logic.blend'],
  },
  evaluate(_ctx, inputs) {
    const a = inputs.min as number;
    const b = inputs.max as number;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const result = Math.min(Math.max(inputs.value as number, lo), hi);
    return a > b
      ? { outputs: { result }, diagnostics: [{ severity: 'info', code: 'RANGE_SWAPPED', message: 'Min is greater than Max; the range was swapped.' }] }
      : { outputs: { result } };
  },
});
