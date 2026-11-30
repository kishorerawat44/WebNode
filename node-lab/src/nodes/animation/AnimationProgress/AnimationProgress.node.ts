/**
 * Animation Progress — progress of a time window as 0..1
 * (NODE_SYSTEM §2 Animation (MVP) `Animation Progress`).
 *
 * PROVISIONAL (Lab decision LD-7): no port spec exists in NODE_SYSTEM
 * (TD-002 not approved). This minimal version maps a time value onto a window
 * [start, start + duration]; confirm or replace in Phase 12.
 *  progress = clamp((time − start) / duration, 0, 1)
 *  active   = start ≤ time < start + duration
 *  finished = time ≥ start + duration
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export const AnimationProgressNode = defineNode({
  type: 'animation.animationProgress',
  typeVersion: 1,
  category: 'animation',
  kind: 'value',
  label: 'Animation Progress',
  description: 'How far time is through a window that starts at “Start” and lasts “Duration”.',
  icon: 'gauge',
  keywords: ['progress', 'window', 'tween', 'duration', 'start', 'delay'],
  provisional: 'Spec decided in the Node Lab (LD-7); NODE_SYSTEM has no port spec. Confirm in Phase 12 / TD-002.',
  inputs: [{ id: 'time', label: 'Time', type: 'float', required: true, description: 'Usually Time.seconds.' }],
  outputs: [
    { id: 'progress', label: 'Progress', type: 'float' },
    { id: 'active', label: 'Active', type: 'bool' },
    { id: 'finished', label: 'Finished', type: 'bool' },
  ],
  params: [
    { id: 'start', label: 'Start (s)', control: 'number', default: 0 },
    { id: 'duration', label: 'Duration (s)', control: 'slider', default: 1, min: 0.001, max: 3600, step: 0.1 },
  ],
  docs: {
    whenToUse: 'One-shot entrance animations that start after a delay and last a fixed time.',
    example: 'Time.seconds → Animation Progress (start 0.5 s, 1.5 s) → Easing (ease out) → Blend.factor.',
    performance: 'Pure; re-evaluated whenever its time input changes.',
    troubleshooting: ['Provisional node: its ports may change when the animation system (Phase 12) is approved.'],
    compatibleWith: ['input.time', 'animation.easing', 'logic.blend', 'logic.switch'],
  },
  evaluate(_ctx, inputs, params) {
    const t = inputs.time as number;
    const start = params.start as number;
    const duration = params.duration as number;
    const end = start + duration;
    return {
      outputs: {
        progress: Math.min(Math.max((t - start) / duration, 0), 1),
        active: t >= start && t < end,
        finished: t >= end,
      },
    };
  },
});
