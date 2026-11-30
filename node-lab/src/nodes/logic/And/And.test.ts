import { describe, expect, it } from 'vitest';
import { AndNode } from './And.node.ts';
import { runNode } from '../../../../tests/helpers.ts';

describe('AND', () => {
  it.each([
    [false, false, false], [false, true, false], [true, false, false], [true, true, true],
  ])('%s AND %s = %s', (a, b, r) => expect(runNode(AndNode, { inputs: { a, b } }).outputs.result).toBe(r));
  it('unconnected inputs default to false', () => expect(runNode(AndNode).outputs.result).toBe(false));
  it('uses inline values', () => expect(runNode(AndNode, { params: { a: true, b: true } }).outputs.result).toBe(true));
});
