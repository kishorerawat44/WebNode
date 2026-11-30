import { describe, expect, it } from 'vitest';
import { DistanceNode, distance } from './Distance.node.ts';
import { codes, graphOf, library, runNode } from '../../../../tests/helpers.ts';
import { compileGraph } from '../../../core/compile.ts';

describe('Distance', () => {
  it('2D distance to the origin by default', () => {
    expect(runNode(DistanceNode, { inputs: { a: [3, 4] } }).outputs.distance).toBe(5);
  });
  it('3D distance between two points', () => {
    expect(runNode(DistanceNode, { params: { size: 3 }, inputs: { a: [1, 2, 3], b: [4, 6, 3] } }).outputs.distance).toBe(5);
  });
  it('identical points are 0 apart; distance is symmetric', () => {
    expect(distance([1, 1], [1, 1])).toBe(0);
    expect(distance([0, 2], [5, -1])).toBe(distance([5, -1], [0, 2]));
  });
  it('requires A and rejects a vec3 in 2D mode', () => {
    expect(codes(compileGraph(graphOf([['d', 'logic.distance']]), library).diagnostics)).toEqual(['REQUIRED_INPUT']);
    const c = compileGraph(graphOf([['v', 'logic.vector'], ['d', 'logic.distance', { size: 2 }]], ['v.value -> d.a']), library);
    expect(c.rejected.map((r) => r.code)).toEqual(['TYPE_MISMATCH']);
  });
});
