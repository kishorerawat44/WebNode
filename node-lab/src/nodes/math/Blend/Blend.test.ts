import { describe, expect, it } from 'vitest';
import { BlendNode } from './Blend.node.ts';
import { runNode } from '../../../../tests/helpers.ts';

describe('Blend', () => {
  it('defaults to halfway between 0 and 1', () => expect(runNode(BlendNode).outputs.result).toBe(0.5));
  it('factor 0 = A, factor 1 = B', () => {
    expect(runNode(BlendNode, { inputs: { a: 3, b: 9, factor: 0 } }).outputs.result).toBe(3);
    expect(runNode(BlendNode, { inputs: { a: 3, b: 9, factor: 1 } }).outputs.result).toBe(9);
  });
  it('clamps the factor by default and extrapolates when clamping is off', () => {
    expect(runNode(BlendNode, { inputs: { a: 0, b: 10, factor: 2 } }).outputs.result).toBe(10);
    expect(runNode(BlendNode, { inputs: { a: 0, b: 10, factor: 2 }, params: { clampFactor: false } }).outputs.result).toBe(20);
  });
  it('blends vectors and colours componentwise', () => {
    const r = runNode(BlendNode, { params: { valueType: 'vec3' }, inputs: { a: [0, 10, -4], b: [2, 20, 4], factor: 0.25 } });
    expect(r.outputs.result).toEqual([0.5, 12.5, -2]);
    const c = runNode(BlendNode, { params: { valueType: 'vec4' } });
    expect(c.outputs.result).toEqual([0.5, 0.5, 0.5, 0.5]);
  });
  it('vector inline defaults follow the value type', () => {
    expect(runNode(BlendNode, { params: { valueType: 'vec2', factor: 1 } }).outputs.result).toEqual([1, 1]);
  });
});
