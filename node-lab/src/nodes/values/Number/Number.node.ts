/**
 * Number — a constant number (NODE_SYSTEM §11.6 `logic.number`).
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export const NumberNode = defineNode({
  type: 'logic.number',
  typeVersion: 1,
  category: 'logic',
  kind: 'source',
  label: 'Number',
  description: 'Outputs a constant number.',
  icon: 'hash',
  keywords: ['constant', 'value', 'float', 'scalar'],
  inputs: [],
  outputs: [{ id: 'value', label: 'Value', type: 'float' }],
  params: [{ id: 'value', label: 'Value', control: 'number', default: 0 }],
  docs: {
    whenToUse: 'Feed a fixed number into several nodes, or keep a tunable value in one place.',
    example: 'Number (0.5) → Compare.b, so a scroll threshold is edited in one node.',
    performance: 'Evaluated once; never re-evaluated until its value changes.',
    troubleshooting: ['A non-finite value (NaN/Infinity) in a loaded file falls back to 0 with a warning.'],
    compatibleWith: ['logic.math', 'logic.compare', 'logic.mapRange', 'logic.blend'],
  },
  evaluate: (_ctx, _inputs, params) => ({ outputs: { value: params.value as number } }),
});
