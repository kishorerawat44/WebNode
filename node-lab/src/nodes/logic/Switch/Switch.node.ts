/**
 * Switch — choose between two values (NODE_SYSTEM §2 Logic, §11.6 `logic.switch`).
 * Both branches are evaluated (they are pure and cheap); the condition picks one.
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';
import type { Value } from '../../../core/types.ts';

const VALUE_TYPE = {
  param: 'valueType',
  map: { float: 'float', bool: 'bool', vec2: 'vec2', vec3: 'vec3', vec4: 'vec4' },
} as const;

export const SwitchNode = defineNode({
  type: 'logic.switch',
  typeVersion: 1,
  category: 'logic',
  kind: 'value',
  label: 'Switch',
  description: 'Outputs “If true” when the condition holds, otherwise “If false”.',
  icon: 'split',
  keywords: ['if', 'branch', 'select', 'choose', 'condition', 'ternary'],
  inputs: [
    { id: 'condition', label: 'Condition', type: 'bool', required: true },
    { id: 'ifTrue', label: 'If true', type: VALUE_TYPE, default: 1 },
    { id: 'ifFalse', label: 'If false', type: VALUE_TYPE, default: 0 },
  ],
  outputs: [{ id: 'result', label: 'Result', type: VALUE_TYPE }],
  params: [
    {
      id: 'valueType', label: 'Value type', control: 'select', default: 'float',
      options: [
        { value: 'float', label: 'Number' },
        { value: 'bool', label: 'Boolean' },
        { value: 'vec2', label: 'Vector 2' },
        { value: 'vec3', label: 'Vector 3' },
        { value: 'vec4', label: 'Vector 4 / Colour' },
      ],
    },
  ],
  docs: {
    whenToUse: 'Pick between two values based on a condition — e.g. hover colour vs. idle colour.',
    example: 'Compare (distance < 0.3) → Switch (Colour: glow / base) → material colour.',
    performance: 'Pure; re-evaluated only when an input or setting changes.',
    troubleshooting: [
      'Switch jumps instantly; follow it with Smooth (numbers) or use Blend for gradual transitions.',
      'Changing “Value type” disconnects connections that no longer fit.',
    ],
    compatibleWith: ['logic.compare', 'logic.and', 'logic.or', 'logic.not', 'logic.color'],
  },
  evaluate: (_ctx, inputs) => ({ outputs: { result: (inputs.condition === true ? inputs.ifTrue : inputs.ifFalse) as Value } }),
});
