import { describe, expect, it } from 'vitest';
import { ClampNode } from './Clamp.node.ts';
import { codes, graphOf, library, runNode } from '../../../../tests/helpers.ts';
import { compileGraph } from '../../../core/compile.ts';

const clamp = (value: number, min = 0, max = 1) => runNode(ClampNode, { inputs: { value, min, max } });

describe('Clamp', () => {
  it('below, inside and above the range', () => {
    expect(clamp(-1).outputs.result).toBe(0);
    expect(clamp(0.4).outputs.result).toBe(0.4);
    expect(clamp(7).outputs.result).toBe(1);
  });
  it('boundary values are kept', () => {
    expect(clamp(0).outputs.result).toBe(0);
    expect(clamp(1).outputs.result).toBe(1);
  });
  it('equal min and max collapse to that value', () => expect(clamp(5, 2, 2).outputs.result).toBe(2));
  it('a reversed range is swapped and explained', () => {
    const r = clamp(5, 3, -3);
    expect(r.outputs.result).toBe(3);
    expect(codes(r.diagnostics ?? [])).toEqual(['RANGE_SWAPPED']);
  });
  it('requires its Value input', () => {
    const c = compileGraph(graphOf([['c', 'logic.clamp']]), library);
    expect(codes(c.diagnostics)).toEqual(['REQUIRED_INPUT']);
  });
});
