/**
 * Loop — turn a growing time value into a repeating 0..1 progress
 * (NODE_SYSTEM §2 Animation (MVP) `Loop`).
 *
 * PROVISIONAL (Lab decision LD-6): NODE_SYSTEM has no port spec for Loop (the
 * animation data model is TD-002, not approved). This minimal version works on
 * plain numbers only, needs no `animation` port type, and is to be confirmed
 * or replaced in Phase 12.
 *  repeat:   progress = mod(time, d) / d
 *  pingpong: 0 → 1 → 0 … with period 2·d
 *  iteration = floor(time / d)
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export function loopProgress(time: number, duration: number, mode: string): { progress: number; iteration: number } {
  const iteration = Math.floor(time / duration);
  if (mode === 'pingpong') {
    const period = 2 * duration;
    const c = time - period * Math.floor(time / period);
    return { progress: c <= duration ? c / duration : 2 - c / duration, iteration };
  }
  const c = time - duration * iteration;
  return { progress: c / duration, iteration };
}

export const LoopNode = defineNode({
  type: 'animation.loop',
  typeVersion: 1,
  category: 'animation',
  kind: 'value',
  label: 'Loop',
  description: 'Repeats a 0..1 progress every “Duration” seconds, optionally back and forth.',
  icon: 'repeat',
  keywords: ['repeat', 'cycle', 'pingpong', 'yoyo', 'period'],
  provisional: 'Spec decided in the Node Lab (LD-6); NODE_SYSTEM has no port spec for Loop. Confirm in Phase 12 / TD-002.',
  inputs: [{ id: 'time', label: 'Time', type: 'float', required: true, description: 'Usually Time.seconds.' }],
  outputs: [
    { id: 'progress', label: 'Progress', type: 'float', description: '0..1 within the current cycle.' },
    { id: 'iteration', label: 'Iteration', type: 'float', description: 'Number of completed durations.' },
  ],
  params: [
    { id: 'duration', label: 'Duration (s)', control: 'slider', default: 1, min: 0.001, max: 3600, step: 0.1 },
    {
      id: 'mode', label: 'Mode', control: 'select', default: 'repeat',
      options: [
        { value: 'repeat', label: 'Repeat (0→1, 0→1)' },
        { value: 'pingpong', label: 'Ping-pong (0→1→0)' },
      ],
    },
  ],
  docs: {
    whenToUse: 'Idle and ambient motion that repeats forever: pulsing, bobbing, rotating.',
    example: 'Time.seconds → Loop (2 s, ping-pong) → Easing → Blend.factor.',
    performance: 'Pure; re-evaluated whenever its time input changes (usually every frame).',
    troubleshooting: ['Provisional node: its ports may change when the animation system (Phase 12) is approved.'],
    compatibleWith: ['input.time', 'animation.easing', 'logic.blend', 'logic.mapRange'],
  },
  evaluate(_ctx, inputs, params) {
    const r = loopProgress(inputs.time as number, params.duration as number, params.mode as string);
    return { outputs: { progress: r.progress, iteration: r.iteration } };
  },
});
