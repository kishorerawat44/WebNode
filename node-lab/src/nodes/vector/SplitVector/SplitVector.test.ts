import { describe, expect, it } from 'vitest';
import { SplitVectorNode } from './SplitVector.node.ts';
import { graphOf, library, runNode } from '../../../../tests/helpers.ts';
import { createRuntime } from '../../../core/runtime.ts';

describe('Split Vector', () => {
  it('splits a vec3 (default size)', () => {
    expect(runNode(SplitVectorNode, { inputs: { vector: [1, 2, 3] } }).outputs).toMatchObject({ x: 1, y: 2, z: 3 });
  });
  it('splits vec2 and vec4', () => {
    expect(runNode(SplitVectorNode, { params: { size: 2 }, inputs: { vector: [5, 6] } }).outputs).toMatchObject({ x: 5, y: 6 });
    expect(runNode(SplitVectorNode, { params: { size: 4 }, inputs: { vector: [1, 2, 3, 4] } }).outputs).toMatchObject({ w: 4 });
  });
  it('only exposes the components of the chosen size in a graph', () => {
    const rt = createRuntime(library, graphOf([['c', 'logic.color', { color: '#ff0000' }], ['s', 'logic.splitVector', { size: 4 }]], ['c.color -> s.vector']));
    rt.step({ delta: 0 });
    expect(rt.getOutputs('s')).toEqual({ x: 1, y: 0, z: 0, w: 1 });
    const rt2 = createRuntime(library, graphOf([['m', 'input.mousePosition'], ['s', 'logic.splitVector', { size: 2 }]], ['m.position -> s.vector']));
    rt2.step({ delta: 0 });
    expect(Object.keys(rt2.getOutputs('s') ?? {})).toEqual(['x', 'y']);
  });
});
