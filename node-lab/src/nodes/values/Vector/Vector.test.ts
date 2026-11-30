import { describe, expect, it } from 'vitest';
import { VectorNode } from './Vector.node.ts';
import { runNode } from '../../../../tests/helpers.ts';

describe('Vector', () => {
  it('defaults to the origin', () => expect(runNode(VectorNode).outputs.value).toEqual([0, 0, 0]));
  it('outputs x, y, z', () => {
    expect(runNode(VectorNode, { params: { x: 1, y: -2, z: 3.5 } }).outputs.value).toEqual([1, -2, 3.5]);
  });
  it('replaces invalid components by their default', () => {
    expect(runNode(VectorNode, { params: { x: NaN, y: 'a', z: 1 } }).outputs.value).toEqual([0, 0, 1]);
  });
});
