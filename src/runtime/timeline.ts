/**
 * Timeline evaluation — the custom animation engine (TD-002 Path A, no
 * GSAP). Pure functions: given the document's tracks and a time, produce
 * property overrides. Used by the editor viewport, the preview and the
 * exported site, so all three animate identically.
 */
import type { Animations, AnimationTrack, Interpolation, Keyframe } from '../core/document/types';
import { setOverride, type Overrides } from './properties';

export const EASINGS: Readonly<Record<Interpolation, (t: number) => number>> = {
  linear: (t) => t,
  'ease-in': (t) => t * t,
  'ease-out': (t) => t * (2 - t),
  'ease-in-out': (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  'cubic-in': (t) => t * t * t,
  'cubic-out': (t) => 1 - Math.pow(1 - t, 3),
  'cubic-in-out': (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  step: () => 0,
};

export const EASING_LABELS: Readonly<Record<Interpolation, string>> = {
  linear: 'Linear',
  'ease-in': 'Ease in',
  'ease-out': 'Ease out',
  'ease-in-out': 'Ease in-out',
  'cubic-in': 'Cubic in',
  'cubic-out': 'Cubic out',
  'cubic-in-out': 'Cubic in-out',
  step: 'Step (hold)',
};

/** Keyframes of a track sorted by time (stable for equal times). */
export function sortedKeys(track: AnimationTrack): Keyframe[] {
  return track.keyframes
    .map((k, i) => [k, i] as const)
    .sort((a, b) => a[0].time - b[0].time || a[1] - b[1])
    .map(([k]) => k);
}

/** Value of a track at time t (undefined for a track without keyframes). */
export function sampleTrack(track: AnimationTrack, t: number): number | undefined {
  const keys = sortedKeys(track).filter((k) => Number.isFinite(k.time) && Number.isFinite(k.value));
  if (keys.length === 0) return undefined;
  if (t <= keys[0].time) return keys[0].value;
  const last = keys[keys.length - 1];
  if (t >= last.time) return last.value;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t >= a.time && t < b.time) {
      const span = b.time - a.time;
      const u = span > 0 ? (t - a.time) / span : 1;
      const eased = (EASINGS[a.interpolation] ?? EASINGS.linear)(u);
      return a.value + (b.value - a.value) * eased;
    }
  }
  return last.value;
}

/** Map a running clock to timeline time: loops or clamps at the duration. */
export function timelineTime(animations: Animations, clock: number): number {
  const d = animations.duration > 0 ? animations.duration : 0;
  if (d === 0) return 0;
  if (animations.loop) return ((clock % d) + d) % d;
  return Math.min(Math.max(0, clock), d);
}

/** Overrides produced by every enabled track at time t. */
export function evaluateTimeline(animations: Animations, t: number): Overrides {
  const out: Overrides = new Map();
  for (const track of animations.tracks) {
    if (!track.visible) continue;
    const v = sampleTrack(track, t);
    if (v !== undefined) setOverride(out, track.targetId, track.property, v);
  }
  return out;
}
