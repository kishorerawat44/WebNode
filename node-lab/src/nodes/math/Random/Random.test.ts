import { describe, expect, it } from 'vitest';
import { RandomNode, mulberry32 } from './Random.node.ts';
import type { RandomState } from './Random.node.ts';
import { runNode } from '../../../../tests/helpers.ts';

function sequence(seed: number, count: number): number[] {
  const state: RandomState = { seed: undefined, s: 0, u: 0 };
  const out = [runNode(RandomNode, { params: { seed }, state }).outputs.value as number];
  for (let i = 1; i < count; i++) out.push(runNode(RandomNode, { params: { seed }, state, inputs: { resample: true } }).outputs.value as number);
  return out;
}

describe('Random', () => {
  it('the same seed produces the same sequence', () => expect(sequence(42, 20)).toEqual(sequence(42, 20)));
  it('different seeds produce different sequences', () => expect(sequence(1, 5)).not.toEqual(sequence(2, 5)));
  it('values stay within [min, max)', () => {
    const state: RandomState = { seed: undefined, s: 0, u: 0 };
    for (let i = 0; i < 500; i++) {
      const v = runNode(RandomNode, { params: { seed: 7, min: -3, max: 5 }, state, inputs: { resample: true } }).outputs.value as number;
      expect(v).toBeGreaterThanOrEqual(-3);
      expect(v).toBeLessThan(5);
    }
  });
  it('does not re-roll without a resample trigger', () => {
    const state: RandomState = { seed: undefined, s: 0, u: 0 };
    const first = runNode(RandomNode, { state }).outputs.value;
    expect(runNode(RandomNode, { state }).outputs.value).toBe(first);
    expect(runNode(RandomNode, { state, inputs: { resample: false } }).outputs.value).toBe(first);
  });
  it('changing min/max re-maps the same draw', () => {
    const state: RandomState = { seed: undefined, s: 0, u: 0 };
    const u = runNode(RandomNode, { state }).outputs.value as number;
    expect(runNode(RandomNode, { state, params: { min: 10, max: 20 } }).outputs.value).toBeCloseTo(10 + u * 10, 12);
  });
  it('changing the seed re-seeds', () => {
    const state: RandomState = { seed: undefined, s: 0, u: 0 };
    runNode(RandomNode, { state, params: { seed: 1 } });
    const b = runNode(RandomNode, { state, params: { seed: 2 } }).outputs.value;
    expect(b).toBe(sequence(2, 1)[0]);
  });
  it('mulberry32 is uniform-ish (mean of 10k draws ≈ 0.5)', () => {
    const s = { s: 123 };
    let sum = 0;
    for (let i = 0; i < 10000; i++) sum += mulberry32(s);
    expect(sum / 10000).toBeGreaterThan(0.49);
    expect(sum / 10000).toBeLessThan(0.51);
  });
  it('seed must be a whole number in range', () => {
    expect(runNode(RandomNode, { params: { seed: -1 } }).paramDiagnostics[0]?.code).toBe('PARAM_OUT_OF_RANGE');
  });
});
