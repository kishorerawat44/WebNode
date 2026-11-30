import { describe, expect, it } from 'vitest';
import { CombineVectorNode } from './CombineVector.node.ts';
import { runNode } from '../../../../tests/helpers.ts';

describe('Combine Vector', () => {
  it('defaults to a zero vec3', () => expect(runNode(CombineVectorNode).outputs.vector).toEqual([0, 0, 0]));
  it('combines components for each size', () => {
    expect(runNode(CombineVectorNode, { params: { size: 2 }, inputs: { x: 1, y: 2 } }).outputs.vector).toEqual([1, 2]);
    expect(runNode(CombineVectorNode, { inputs: { x: 1, y: 2, z: 3 } }).outputs.vector).toEqual([1, 2, 3]);
    expect(runNode(CombineVectorNode, { params: { size: 4, w: 9 }, inputs: { x: 1 } }).outputs.vector).toEqual([1, 0, 0, 9]);
  });
  it('uses inline values for unconnected components', () => {
    expect(runNode(CombineVectorNode, { params: { y: 5, z: -1 }, inputs: { x: 2 } }).outputs.vector).toEqual([2, 5, -1]);
  });
  it('round-trips with Split Vector', async () => {
    const { SplitVectorNode } = await import('../SplitVector/SplitVector.node.ts');
    const v = runNode(CombineVectorNode, { inputs: { x: 0.5, y: -2, z: 8 } }).outputs.vector as number[];
    expect(runNode(SplitVectorNode, { inputs: { vector: v } }).outputs).toMatchObject({ x: 0.5, y: -2, z: 8 });
  });
});
