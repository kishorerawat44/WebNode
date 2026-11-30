/**
 * AND — boolean AND (NODE_SYSTEM §2 Logic, §11.6 `logic.and`).
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export const AndNode = defineNode({
  type: 'logic.and',
  typeVersion: 1,
  category: 'logic',
  kind: 'value',
  label: 'AND',
  description: 'Outputs true only when both A and B are true.',
  icon: 'ampersand',
  keywords: ['boolean', 'logic', 'condition', 'and'],
  inputs: [
    { id: 'a', label: 'A', type: 'bool', default: false },
    { id: 'b', label: 'B', type: 'bool', default: false },
  ],
  outputs: [{ id: 'result', label: 'Result', type: 'bool' }],
  params: [],
  docs: {
    whenToUse: 'Both conditions must hold — e.g. hovered AND scrolled into view.',
    example: 'Compare (scroll ≥ 0.2) + Compare (scroll ≤ 0.8) → AND → Switch.condition.',
    performance: 'Pure; re-evaluated only when an input changes.',
    compatibleWith: ['logic.compare', 'logic.not', 'logic.switch', 'logic.trigger'],
  },
  evaluate(_ctx, inputs) {
    const a = inputs.a === true;
    const b = inputs.b === true;
    return { outputs: { result: a && b } };
  },
});
