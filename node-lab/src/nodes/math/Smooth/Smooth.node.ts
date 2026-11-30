/**
 * Smooth — frame-rate-independent exponential smoothing (§11.6 `logic.smooth`).
 *
 * y += (x − y) · (1 − 2^(−Δt / halfLife))
 * After `halfLife` seconds the remaining distance to the target has halved,
 * whatever the frame rate. When |x − y| < 1e-5 the value snaps to the target
 * and the node reports `settled`, so the engine stops evaluating it until the
 * target changes. On the first frame the output equals the target (no fly-in).
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export const SETTLE_EPSILON = 1e-5;

export function smoothStep(current: number, target: number, delta: number, halfLife: number): number {
  if (delta <= 0) return current;
  const alpha = 1 - Math.pow(2, -delta / halfLife);
  return current + (target - current) * alpha;
}

export const SmoothNode = defineNode<{ y: number | undefined }>({
  type: 'logic.smooth',
  typeVersion: 1,
  category: 'logic',
  kind: 'frame',
  label: 'Smooth',
  description: 'Eases a value towards its target over time, for soft, cinematic motion.',
  icon: 'waves',
  keywords: ['damp', 'ease', 'follow', 'lag', 'inertia', 'filter'],
  inputs: [{ id: 'target', label: 'Target', type: 'float', required: true }],
  outputs: [{ id: 'value', label: 'Value', type: 'float' }],
  params: [
    {
      id: 'halfLife', label: 'Half-life (s)', control: 'slider', default: 0.15, min: 0.001, max: 10, step: 0.01,
      description: 'Seconds until the remaining distance to the target halves. Larger = slower.',
    },
  ],
  docs: {
    whenToUse: 'Remove jitter and add weight: mouse-follow parallax, scroll-driven camera moves, hover reactions.',
    example: 'Mouse Position → Split Vector.x → Map Range → Smooth (0.2 s) → rotation.',
    performance: 'Evaluated every frame while moving; stops once settled until the target changes.',
    troubleshooting: ['The first frame jumps straight to the target by design (no fly-in on load).'],
    compatibleWith: ['logic.mapRange', 'input.mousePosition', 'input.scrollProgress', 'logic.combineVector'],
  },
  createState: () => ({ y: undefined }),
  evaluate(ctx, inputs, params, state) {
    const x = inputs.target as number;
    if (state.y === undefined || !Number.isFinite(state.y)) {
      state.y = x;
      return { outputs: { value: x }, settled: true };
    }
    let y = smoothStep(state.y, x, ctx.delta, params.halfLife as number);
    const settled = Math.abs(x - y) < SETTLE_EPSILON;
    if (settled) y = x;
    state.y = y;
    return { outputs: { value: y }, settled };
  },
});
