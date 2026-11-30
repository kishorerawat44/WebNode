/**
 * Random — seeded, deterministic random number (§2 Logic, §11.6 `logic.random`).
 *
 * Uses a per-node Mulberry32 generator (the algorithm three.js uses in
 * MathUtils.seededRandom, but with per-node state instead of three.js's one
 * global seed, so two Random nodes never affect each other).
 * Draws once on load and once per `resample` trigger. Never re-rolls every
 * frame. Changing the seed re-seeds and draws again. Changing min/max re-maps
 * the same draw.
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export interface RandomState {
  seed: number | undefined;
  s: number;
  u: number;
}

/** Advance a Mulberry32 state and return a float in [0, 1). */
export function mulberry32(state: { s: number }): number {
  state.s = (state.s + 0x6d2b79f5) | 0;
  let t = state.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const RandomNode = defineNode<RandomState>({
  type: 'logic.random',
  typeVersion: 1,
  category: 'logic',
  kind: 'event',
  label: 'Random',
  description: 'A repeatable random number between Min and Max. Fire “Resample” to draw a new one.',
  icon: 'dices',
  keywords: ['noise', 'seed', 'chance', 'variation', 'shuffle'],
  inputs: [{ id: 'resample', label: 'Resample', type: 'trigger', default: false }],
  outputs: [{ id: 'value', label: 'Value', type: 'float' }],
  params: [
    { id: 'min', label: 'Min', control: 'number', default: 0 },
    { id: 'max', label: 'Max', control: 'number', default: 1 },
    { id: 'seed', label: 'Seed', control: 'number', default: 1, min: 0, max: 4294967295, integer: true },
  ],
  docs: {
    whenToUse: 'Variation that stays the same every time the site loads (same seed → same values).',
    example: 'Mouse Click.clicked → Random.resample → Map Range → particle burst size.',
    performance: 'Evaluated only on load, when settings change, or when Resample fires.',
    troubleshooting: [
      'The value does not change every frame by design. Connect a trigger to Resample to draw again.',
      'Use different seeds for nodes that should differ.',
    ],
    compatibleWith: ['input.mouseClick', 'logic.trigger', 'logic.mapRange'],
  },
  createState: () => ({ seed: undefined, s: 0, u: 0 }),
  evaluate(_ctx, inputs, params, state) {
    const seed = params.seed as number;
    if (state.seed !== seed) {
      state.seed = seed;
      state.s = seed | 0;
      state.u = mulberry32(state);
    } else if (inputs.resample === true) {
      state.u = mulberry32(state);
    }
    const min = params.min as number;
    const max = params.max as number;
    return { outputs: { value: min + state.u * (max - min) } };
  },
});
