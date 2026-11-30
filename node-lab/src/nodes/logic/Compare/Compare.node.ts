/**
 * Compare — compare two numbers (NODE_SYSTEM §2 Logic, §11.6 `logic.compare`).
 * `equal` means |a − b| ≤ epsilon; `notEqual` is its negation.
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export const COMPARE_OPS = ['greater', 'greaterEqual', 'less', 'lessEqual', 'equal', 'notEqual'] as const;
export type CompareOp = (typeof COMPARE_OPS)[number];

export function compare(op: CompareOp, a: number, b: number, epsilon: number): boolean {
  switch (op) {
    case 'greater': return a > b;
    case 'greaterEqual': return a >= b;
    case 'less': return a < b;
    case 'lessEqual': return a <= b;
    case 'equal': return Math.abs(a - b) <= epsilon;
    case 'notEqual': return Math.abs(a - b) > epsilon;
  }
}

export const CompareNode = defineNode({
  type: 'logic.compare',
  typeVersion: 1,
  category: 'logic',
  kind: 'value',
  label: 'Compare',
  description: 'Outputs true when A relates to B as chosen (greater, less, equal …).',
  icon: 'scale',
  keywords: ['greater', 'less', 'equal', 'threshold', 'condition', 'if'],
  inputs: [
    { id: 'a', label: 'A', type: 'float', default: 0 },
    { id: 'b', label: 'B', type: 'float', default: 0 },
  ],
  outputs: [{ id: 'result', label: 'Result', type: 'bool' }],
  params: [
    {
      id: 'op', label: 'Operation', control: 'select', default: 'greater',
      options: [
        { value: 'greater', label: 'A > B' },
        { value: 'greaterEqual', label: 'A ≥ B' },
        { value: 'less', label: 'A < B' },
        { value: 'lessEqual', label: 'A ≤ B' },
        { value: 'equal', label: 'A = B (within epsilon)' },
        { value: 'notEqual', label: 'A ≠ B (beyond epsilon)' },
      ],
    },
    { id: 'epsilon', label: 'Epsilon', control: 'number', default: 1e-6, min: 0, max: 1, advanced: true, description: 'Tolerance for “equal” and “not equal”.' },
  ],
  docs: {
    whenToUse: 'Turn a number into a yes/no condition: “scrolled past half”, “mouse near the centre”.',
    example: 'Scroll Progress → Compare (≥ 0.5) → Trigger (rising) → start an animation.',
    performance: 'Pure; re-evaluated only when an input or setting changes.',
    troubleshooting: ['Floating-point values are rarely exactly equal; “equal” uses the epsilon tolerance.'],
    compatibleWith: ['logic.trigger', 'logic.switch', 'logic.and', 'logic.or', 'logic.not'],
  },
  evaluate: (_ctx, inputs, params) => ({
    outputs: {
      result: compare(params.op as CompareOp, inputs.a as number, inputs.b as number, params.epsilon as number),
    },
  }),
});
