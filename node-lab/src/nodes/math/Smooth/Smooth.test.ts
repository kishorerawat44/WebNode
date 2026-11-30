import { describe, expect, it } from 'vitest';
import { SmoothNode, smoothStep } from './Smooth.node.ts';
import { runNode } from '../../../../tests/helpers.ts';

function simulate(totalSeconds: number, fps: number, halfLife = 0.25): number {
  const state = { y: undefined as number | undefined };
  runNode(SmoothNode, { inputs: { target: 0 }, state, params: { halfLife } });
  let value = 0;
  const frames = Math.round(totalSeconds * fps);
  for (let i = 0; i < frames; i++) {
    value = runNode(SmoothNode, { inputs: { target: 1 }, state, params: { halfLife }, ctx: { delta: 1 / fps } }).outputs.value as number;
  }
  return value;
}

describe('Smooth', () => {
  it('first frame equals the target (no fly-in) and is settled', () => {
    const r = runNode(SmoothNode, { inputs: { target: 5 } });
    expect(r.outputs.value).toBe(5);
    expect(r.settled).toBe(true);
  });
  it('after one half-life, half the distance remains', () => {
    expect(simulate(0.25, 60)).toBeCloseTo(0.5, 6);
  });
  it('is frame-rate independent (30 vs 144 fps within 1e-4)', () => {
    expect(Math.abs(simulate(1, 30) - simulate(1, 144))).toBeLessThan(1e-4);
  });
  it('snaps and settles near the target', () => {
    const state = { y: 0.999999 as number | undefined };
    const r = runNode(SmoothNode, { inputs: { target: 1 }, state, ctx: { delta: 0.016 } });
    expect(r.outputs.value).toBe(1);
    expect(r.settled).toBe(true);
  });
  it('a zero delta does not move the value', () => {
    expect(smoothStep(0, 1, 0, 0.1)).toBe(0);
    const state = { y: 0 as number | undefined };
    expect(runNode(SmoothNode, { inputs: { target: 1 }, state, ctx: { delta: 0 } }).outputs.value).toBe(0);
  });
  it('recovers from a corrupted state', () => {
    const state = { y: NaN as number | undefined };
    expect(runNode(SmoothNode, { inputs: { target: 2 }, state }).outputs.value).toBe(2);
  });
  it('clamps half-life into range', () => {
    expect(runNode(SmoothNode, { inputs: { target: 1 }, params: { halfLife: 0 } }).paramDiagnostics[0]?.code).toBe('PARAM_OUT_OF_RANGE');
  });
});
