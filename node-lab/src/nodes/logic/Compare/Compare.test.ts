import { describe, expect, it } from 'vitest';
import { CompareNode, COMPARE_OPS } from './Compare.node.ts';
import { runNode } from '../../../../tests/helpers.ts';

const cmp = (op: string, a: number, b: number, epsilon?: number) =>
  runNode(CompareNode, { params: { op, ...(epsilon === undefined ? {} : { epsilon }) }, inputs: { a, b } }).outputs.result;

describe('Compare', () => {
  it('defaults to 0 > 0 = false', () => expect(runNode(CompareNode).outputs.result).toBe(false));
  it.each([
    ['greater', 2, 1, true], ['greater', 1, 1, false],
    ['greaterEqual', 1, 1, true], ['greaterEqual', 0, 1, false],
    ['less', 0, 1, true], ['less', 1, 1, false],
    ['lessEqual', 1, 1, true], ['lessEqual', 2, 1, false],
    ['equal', 0.1 + 0.2, 0.3, true], ['equal', 1, 1.1, false],
    ['notEqual', 1, 1.1, true], ['notEqual', 0.1 + 0.2, 0.3, false],
  ])('%s(%d, %d) → %s', (op, a, b, expected) => expect(cmp(op, a, b)).toBe(expected));
  it('epsilon widens equality', () => {
    expect(cmp('equal', 1, 1.05, 0.1)).toBe(true);
    expect(cmp('equal', 1, 1.05, 0)).toBe(false);
  });
  it('covers every operation', () => expect(COMPARE_OPS).toHaveLength(6));
});
