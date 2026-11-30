import { defineNode } from '../../lab';

export interface TimerState {
  elapsed: number;
  fired: number;
}

/** Fires every N seconds (optionally only once). */
export const TimerNode = defineNode<TimerState>({
  type: 'input.timer',
  typeVersion: 1,
  category: 'input',
  kind: 'source',
  label: 'Timer',
  description: 'Fires a trigger every interval, or once after a delay.',
  icon: 'timer',
  keywords: ['interval', 'delay', 'every', 'repeat', 'clock', 'timeout'],
  inputs: [],
  outputs: [
    { id: 'tick', label: 'Tick', type: 'trigger' },
    { id: 'count', label: 'Count', type: 'float', description: 'How many times it has fired.' },
  ],
  params: [
    { id: 'interval', label: 'Interval (s)', control: 'number', default: 1, min: 0.01, max: 3600, step: 0.1 },
    {
      id: 'mode',
      label: 'Mode',
      control: 'select',
      default: 'repeat',
      options: [
        { value: 'repeat', label: 'Repeat' },
        { value: 'once', label: 'Once' },
      ],
    },
  ],
  docs: {
    whenToUse: 'Timed events: change a random value every 2 s, reveal something after a delay.',
    example: 'Timer.tick → Random.resample → Smooth → Set Property.',
    performance: 'Constant cost per frame.',
  },
  createState: () => ({ elapsed: 0, fired: 0 }),
  evaluate(ctx, _inputs, params, state) {
    const interval = Math.max(0.01, params.interval as number);
    state.elapsed += ctx.delta;
    let tick = false;
    if (params.mode === 'once') {
      if (state.fired === 0 && state.elapsed >= interval) {
        state.fired = 1;
        tick = true;
      }
    } else if (state.elapsed >= interval) {
      state.elapsed %= interval;
      state.fired += 1;
      tick = true;
    }
    return { outputs: { tick, count: state.fired } };
  },
});
