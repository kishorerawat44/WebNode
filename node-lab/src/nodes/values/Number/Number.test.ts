import { describe, expect, it } from 'vitest';
import { NumberNode } from './Number.node.ts';
import { codes, runNode } from '../../../../tests/helpers.ts';

describe('Number', () => {
  it('defaults to 0', () => expect(runNode(NumberNode).outputs).toEqual({ value: 0 }));
  it('outputs its value, including negatives and decimals', () => {
    expect(runNode(NumberNode, { params: { value: -2.5 } }).outputs.value).toBe(-2.5);
  });
  it('rejects non-finite or non-number values with a warning', () => {
    const r = runNode(NumberNode, { params: { value: Infinity } });
    expect(r.outputs.value).toBe(0);
    expect(codes(r.paramDiagnostics)).toEqual(['INVALID_PARAM']);
    expect(runNode(NumberNode, { params: { value: '3' } }).outputs.value).toBe(0);
  });
});
