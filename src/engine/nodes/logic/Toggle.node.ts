import { defineNode } from '../../lab';

export interface ToggleState {
  on: boolean | undefined;
}

/** Flip-flop: each trigger flips a boolean; set/reset force it. */
export const ToggleNode = defineNode<ToggleState>({
  type: 'logic.toggle',
  typeVersion: 1,
  category: 'logic',
  kind: 'event',
  label: 'Toggle',
  description: 'Flips between on and off each time Toggle fires. Set / Reset force a state.',
  icon: 'toggle-left',
  keywords: ['flip', 'flop', 'switch', 'on', 'off', 'latch', 'state'],
  inputs: [
    { id: 'toggle', label: 'Toggle', type: 'trigger', default: false },
    { id: 'set', label: 'Set', type: 'trigger', default: false },
    { id: 'reset', label: 'Reset', type: 'trigger', default: false },
  ],
  outputs: [
    { id: 'on', label: 'On', type: 'bool' },
    { id: 'value', label: 'Value', type: 'float', description: '1 when on, 0 when off.' },
  ],
  params: [{ id: 'initial', label: 'Starts on', control: 'toggle', default: false }],
  docs: {
    whenToUse: 'Open/close interactions: click once to open, again to close.',
    example: 'Object Pointer.clicked → Toggle → Switch → Smooth → Set Property.',
  },
  createState: () => ({ on: undefined }),
  evaluate(_ctx, inputs, params, state) {
    if (state.on === undefined) state.on = params.initial === true;
    if (inputs.reset === true) state.on = false;
    else if (inputs.set === true) state.on = true;
    else if (inputs.toggle === true) state.on = !state.on;
    return { outputs: { on: state.on, value: state.on ? 1 : 0 } };
  },
});
