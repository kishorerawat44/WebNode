/**
 * OR — boolean OR (NODE_SYSTEM §2 Logic, §11.6 `logic.or`).
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export const OrNode = defineNode({
  type: 'logic.or',
  typeVersion: 1,
  category: 'logic',
  kind: 'value',
  label: 'OR',
  description: 'Outputs true when A, B or both are true.',
  icon: 'git-merge',
  keywords: ['boolean', 'logic', 'condition', 'or'],
  inputs: [
    { id: 'a', label: 'A', type: 'bool', default: false },
    { id: 'b', label: 'B', type: 'bool', default: false },
  ],
  outputs: [{ id: 'result', label: 'Result', type: 'bool' }],
  params: [],
  docs: {
    whenToUse: 'Either condition is enough — e.g. clicked OR key pressed.',
    example: 'Mouse Click.isDown + Keyboard.pressed → OR → Switch.condition.',
    performance: 'Pure; re-evaluated only when an input changes.',
    compatibleWith: ['logic.compare', 'logic.not', 'logic.switch', 'logic.trigger'],
  },
  evaluate(_ctx, inputs) {
    const a = inputs.a === true;
    const b = inputs.b === true;
    return { outputs: { result: a || b } };
  },
});
