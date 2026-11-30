/**
 * NOT — boolean negation (NODE_SYSTEM §2 Logic, §11.6 `logic.not`).
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export const NotNode = defineNode({
  type: 'logic.not',
  typeVersion: 1,
  category: 'logic',
  kind: 'value',
  label: 'NOT',
  description: 'Outputs the opposite of its input.',
  icon: 'circle-slash',
  keywords: ['boolean', 'logic', 'invert', 'negate', 'not'],
  inputs: [{ id: 'value', label: 'Value', type: 'bool', default: false }],
  outputs: [{ id: 'result', label: 'Result', type: 'bool' }],
  params: [],
  docs: {
    whenToUse: 'Invert a condition — e.g. “not hovered”, “not scrolled past”.',
    example: 'Mouse Position.inside → NOT → Switch.condition (show the idle state when the pointer leaves).',
    performance: 'Pure; re-evaluated only when the input changes.',
    compatibleWith: ['logic.compare', 'logic.and', 'logic.or', 'logic.switch'],
  },
  evaluate: (_ctx, inputs) => ({ outputs: { result: inputs.value !== true } }),
});
