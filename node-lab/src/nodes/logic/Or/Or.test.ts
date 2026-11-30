import { describe, expect, it } from 'vitest';
import { OrNode } from './Or.node.ts';
import { runNode } from '../../../../tests/helpers.ts';

describe('OR', () => {
  it.each([
    [false, false, false], [false, true, true], [true, false, true], [true, true, true],
  ])('%s OR %s = %s', (a, b, r) => expect(runNode(OrNode, { inputs: { a, b } }).outputs.result).toBe(r));
  it('unconnected inputs default to false', () => expect(runNode(OrNode).outputs.result).toBe(false));
});
