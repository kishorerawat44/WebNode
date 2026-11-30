/**
 * Trigger — turn a condition change into a one-frame event (§2 Logic, §11.6 `logic.trigger`).
 *
 * Fires when the condition changes (rising: false → true, falling: true → false,
 * both). The first evaluation never fires, so a condition that is already true
 * on load does not start anything by itself. `fired` is true for exactly one
 * frame (G9).
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export const TriggerNode = defineNode<{ prev: boolean | undefined }>({
  type: 'logic.trigger',
  typeVersion: 1,
  category: 'logic',
  kind: 'event',
  label: 'Trigger',
  description: 'Fires once when a condition switches on (or off).',
  icon: 'zap',
  keywords: ['event', 'edge', 'once', 'fire', 'pulse', 'on change'],
  inputs: [{ id: 'condition', label: 'Condition', type: 'bool', required: true }],
  outputs: [
    { id: 'fired', label: 'Fired', type: 'trigger', description: 'True for one frame when the chosen edge happens.' },
    { id: 'active', label: 'Active', type: 'bool', description: 'The current condition.' },
  ],
  params: [
    {
      id: 'edge', label: 'Fire when', control: 'select', default: 'rising',
      options: [
        { value: 'rising', label: 'Becomes true' },
        { value: 'falling', label: 'Becomes false' },
        { value: 'both', label: 'Changes' },
      ],
    },
  ],
  docs: {
    whenToUse: 'Start something once when a threshold is crossed — a scroll trigger, a hover enter.',
    example: 'Scroll Progress → Compare (≥ 0.5) → Trigger (becomes true) → Random.resample.',
    performance: 'Evaluated when the condition changes, plus one frame after firing to end the pulse.',
    troubleshooting: ['Nothing fires on load even if the condition is already true — this is intentional.'],
    compatibleWith: ['logic.compare', 'logic.random', 'input.mouseClick'],
  },
  createState: () => ({ prev: undefined }),
  evaluate(_ctx, inputs, params, state) {
    const now = inputs.condition === true;
    const prev = state.prev;
    state.prev = now;
    let fired = false;
    if (prev !== undefined && prev !== now) {
      const edge = params.edge as string;
      fired = edge === 'both' || (edge === 'rising' && now) || (edge === 'falling' && !now);
    }
    return { outputs: { fired, active: now } };
  },
});
