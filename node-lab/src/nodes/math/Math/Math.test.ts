import { describe, expect, it } from 'vitest';
import { MathNode, MATH_OPS, applyMath, euclideanModulo } from './Math.node.ts';
import { codes, runNode } from '../../../../tests/helpers.ts';

const run = (op: string, a: number, b = 0) => runNode(MathNode, { params: { op }, inputs: { a, b } });

describe('Math', () => {
  it('defaults to add with 0 + 0', () => expect(runNode(MathNode).outputs.result).toBe(0));

  it.each([
    ['add', 2, 3, 5], ['subtract', 2, 3, -1], ['multiply', 2, 3, 6], ['divide', 3, 2, 1.5],
    ['power', 2, 10, 1024], ['min', 2, 3, 2], ['max', 2, 3, 3], ['modulo', 7, 3, 1],
    ['abs', -4, 99, 4], ['negate', 4, 99, -4], ['round', 2.5, 0, 3], ['floor', -1.5, 0, -2], ['ceil', -1.5, 0, -1],
  ])('%s(%d, %d) = %d', (op, a, b, expected) => expect(run(op, a, b).outputs.result).toBe(expected));

  it('sin and cos use radians', () => {
    expect(run('sin', Math.PI / 2).outputs.result).toBeCloseTo(1, 12);
    expect(run('cos', Math.PI).outputs.result).toBeCloseTo(-1, 12);
  });

  it('negate never produces -0', () => expect(Object.is(run('negate', 0).outputs.result, -0)).toBe(false));

  it('modulo is Euclidean (always ≥ 0, also for negative B)', () => {
    expect(run('modulo', -1, 3).outputs.result).toBe(2);
    expect(run('modulo', 5, -3).outputs.result).toBe(2);
    expect(euclideanModulo(-7, 2.5)).toBeCloseTo(0.5, 12);
  });

  it('division and modulo by zero output 0 with a warning', () => {
    for (const op of ['divide', 'modulo']) {
      const r = run(op, 5, 0);
      expect(r.outputs.result).toBe(0);
      expect(codes(r.diagnostics ?? [])).toEqual(['DIVISION_BY_ZERO']);
    }
  });

  it('non-finite power results output 0 with a warning', () => {
    const r = run('power', 10, 400);
    expect(r.outputs.result).toBe(0);
    expect(codes(r.diagnostics ?? [])).toEqual(['NON_FINITE']);
    expect(run('power', -8, 1 / 3).outputs.result).toBe(0);
  });

  it('every listed operation is implemented and returns a number', () => {
    for (const op of MATH_OPS) expect(typeof applyMath(op, 1.5, 2).value).toBe('number');
  });

  it('an unknown operation falls back to add with a warning', () => {
    const r = runNode(MathNode, { params: { op: 'sqrt' }, inputs: { a: 1, b: 2 } });
    expect(r.outputs.result).toBe(3);
    expect(codes(r.paramDiagnostics)).toEqual(['INVALID_PARAM']);
  });
});
