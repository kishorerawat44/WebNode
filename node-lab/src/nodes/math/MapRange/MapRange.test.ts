import { describe, expect, it } from 'vitest';
import { MapRangeNode, shape } from './MapRange.node.ts';
import { codes, runNode } from '../../../../tests/helpers.ts';

const map = (value: number, inputs: Record<string, number> = {}, params: Record<string, unknown> = {}) =>
  runNode(MapRangeNode, { inputs: { value, ...inputs }, params }).outputs.result;

describe('Map Range', () => {
  it('defaults to identity on 0..1', () => expect(map(0.25)).toBe(0.25));
  it('normal mapping', () => expect(map(5, { fromMin: 0, fromMax: 10, toMin: 0, toMax: 100 })).toBe(50));
  it('negative ranges', () => expect(map(0, { fromMin: -1, fromMax: 1, toMin: -10, toMax: 10 })).toBe(0));
  it('reversed target range inverts', () => expect(map(0.25, { toMin: 1, toMax: 0 })).toBe(0.75));
  it('reversed source range', () => expect(map(0.25, { fromMin: 1, fromMax: 0 })).toBe(0.75));
  it('clamp on keeps the result in range', () => {
    expect(map(2)).toBe(1);
    expect(map(-1)).toBe(0);
  });
  it('clamp off extrapolates', () => {
    expect(map(2, {}, { clamp: false })).toBe(2);
    expect(map(-1, { toMin: 10, toMax: 20 }, { clamp: false })).toBe(0);
  });
  it('an empty input range outputs To Min with a warning', () => {
    const r = runNode(MapRangeNode, { inputs: { value: 3, fromMin: 1, fromMax: 1, toMin: 7, toMax: 9 } });
    expect(r.outputs.result).toBe(7);
    expect(codes(r.diagnostics ?? [])).toEqual(['EMPTY_RANGE']);
  });
  it('smoothstep and smootherstep shape t and always clamp', () => {
    expect(map(0.5, {}, { interpolation: 'smoothstep' })).toBe(0.5);
    expect(map(0.25, {}, { interpolation: 'smoothstep' })).toBeCloseTo(0.15625, 12);
    expect(map(0.25, {}, { interpolation: 'smootherstep' })).toBeCloseTo(0.103515625, 12);
    expect(map(3, {}, { clamp: false, interpolation: 'smoothstep' })).toBe(1);
    expect(shape(1, 'smootherstep')).toBe(1);
  });
});
