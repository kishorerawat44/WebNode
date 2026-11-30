/**
 * Time — elapsed preview time (NODE_SYSTEM §2 Input, §11.6 `input.time`).
 *
 * `seconds` accumulates delta · speed from preview start. The frame delta is
 * clamped to ≤ 0.1 s so a hidden tab or a pause in the debugger never causes
 * a jump. `delta` outputs the same scaled, clamped step (0 while paused).
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export const MAX_DELTA = 0.1;

export const TimeNode = defineNode<{ seconds: number }>({
  type: 'input.time',
  typeVersion: 1,
  category: 'input',
  kind: 'frame',
  label: 'Time',
  description: 'Seconds since the preview started, and the time step of the current frame.',
  icon: 'clock',
  keywords: ['seconds', 'clock', 'elapsed', 'delta', 'frame', 'animate'],
  inputs: [],
  outputs: [
    { id: 'seconds', label: 'Seconds', type: 'float' },
    { id: 'delta', label: 'Delta', type: 'float', description: 'Seconds since the previous frame (scaled, clamped to 0.1 s).' },
  ],
  params: [
    { id: 'speed', label: 'Speed', control: 'slider', default: 1, min: 0, max: 10, step: 0.1 },
    { id: 'paused', label: 'Paused', control: 'toggle', default: false },
  ],
  docs: {
    whenToUse: 'Continuous motion that runs by itself: oscillation, rotation, idle animation.',
    example: 'Time.seconds → Math (multiply, B = 2) → Math (sin) → Map Range (−1..1 → 0..1).',
    performance: 'Evaluated every frame (it is the clock).',
    troubleshooting: ['Long frames are clamped to 0.1 s, so time runs slower than the wall clock when the tab stutters — by design, to avoid jumps.'],
    compatibleWith: ['logic.math', 'animation.loop', 'animation.animationProgress', 'logic.mapRange'],
  },
  createState: () => ({ seconds: 0 }),
  evaluate(ctx, _inputs, params, state) {
    const step = params.paused === true ? 0 : Math.min(ctx.delta, MAX_DELTA) * (params.speed as number);
    state.seconds += step;
    return { outputs: { seconds: state.seconds, delta: step } };
  },
});
