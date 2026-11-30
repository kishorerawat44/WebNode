/**
 * Math — one arithmetic or trigonometric operation (NODE_SYSTEM §11.6 `logic.math`).
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';
import type { NodeDiagnostic } from '../../../core/types.ts';

export const MATH_OPS = [
  'add', 'subtract', 'multiply', 'divide', 'power', 'min', 'max', 'modulo',
  'abs', 'negate', 'sin', 'cos', 'round', 'floor', 'ceil',
] as const;
export type MathOp = (typeof MATH_OPS)[number];

/** Operations that only use input A. */
export const UNARY_OPS: readonly MathOp[] = ['abs', 'negate', 'sin', 'cos', 'round', 'floor', 'ceil'];

const LABELS: Record<MathOp, string> = {
  add: 'Add', subtract: 'Subtract', multiply: 'Multiply', divide: 'Divide', power: 'Power',
  min: 'Minimum', max: 'Maximum', modulo: 'Modulo', abs: 'Absolute', negate: 'Negate',
  sin: 'Sine', cos: 'Cosine', round: 'Round', floor: 'Floor', ceil: 'Ceiling',
};

/**
 * Euclidean modulo: the result is always in [0, |b|).
 * (Lab decision LD-4: |b| is used so the result is ≥ 0 even for negative b,
 * as NODE_SYSTEM §11.6 requires.)
 */
export function euclideanModulo(a: number, b: number): number {
  const m = Math.abs(b);
  return a - m * Math.floor(a / m);
}

export function applyMath(op: MathOp, a: number, b: number): { value: number; problem?: NodeDiagnostic } {
  switch (op) {
    case 'add': return { value: a + b };
    case 'subtract': return { value: a - b };
    case 'multiply': return { value: a * b };
    case 'divide':
      if (b === 0) return { value: 0, problem: { severity: 'warning', code: 'DIVISION_BY_ZERO', message: 'Division by zero; the result is 0.' } };
      return { value: a / b };
    case 'power': {
      const v = Math.pow(a, b);
      if (!Number.isFinite(v)) return { value: 0, problem: { severity: 'warning', code: 'NON_FINITE', message: `${a} to the power of ${b} is not a finite number; the result is 0.` } };
      return { value: v };
    }
    case 'min': return { value: Math.min(a, b) };
    case 'max': return { value: Math.max(a, b) };
    case 'modulo':
      if (b === 0) return { value: 0, problem: { severity: 'warning', code: 'DIVISION_BY_ZERO', message: 'Modulo by zero; the result is 0.' } };
      return { value: euclideanModulo(a, b) };
    case 'abs': return { value: Math.abs(a) };
    case 'negate': return { value: a === 0 ? 0 : -a };
    case 'sin': return { value: Math.sin(a) };
    case 'cos': return { value: Math.cos(a) };
    case 'round': return { value: Math.round(a) };
    case 'floor': return { value: Math.floor(a) };
    case 'ceil': return { value: Math.ceil(a) };
  }
}

export const MathNode = defineNode({
  type: 'logic.math',
  typeVersion: 1,
  category: 'logic',
  kind: 'value',
  label: 'Math',
  description: 'Applies one maths operation to A (and B).',
  icon: 'calculator',
  keywords: ['add', 'subtract', 'multiply', 'divide', 'power', 'sin', 'cos', 'modulo', 'arithmetic'],
  inputs: [
    { id: 'a', label: 'A', type: 'float', default: 0 },
    { id: 'b', label: 'B', type: 'float', default: 0, description: 'Ignored by abs, negate, sin, cos, round, floor and ceil.' },
  ],
  outputs: [{ id: 'result', label: 'Result', type: 'float' }],
  params: [
    { id: 'op', label: 'Operation', control: 'select', default: 'add', options: MATH_OPS.map((value) => ({ value, label: LABELS[value] })) },
  ],
  docs: {
    whenToUse: 'Scale, offset or combine numbers — e.g. multiply Time by a speed, add an offset, take a sine for oscillation.',
    example: 'Time.seconds → Math (multiply, B = 2) → Math (sin) → Map Range (-1..1 → 0..1).',
    performance: 'Pure; re-evaluated only when A, B or the operation change.',
    troubleshooting: [
      'Divide or modulo by 0 outputs 0 and shows a “Division by zero” warning.',
      'Modulo is Euclidean: the result is always between 0 and |B|, also for negative numbers.',
    ],
    compatibleWith: ['input.time', 'logic.mapRange', 'logic.clamp', 'logic.compare'],
  },
  evaluate(_ctx, inputs, params) {
    const { value, problem } = applyMath(params.op as MathOp, inputs.a as number, inputs.b as number);
    return { outputs: { result: value }, ...(problem ? { diagnostics: [problem] } : {}) };
  },
});
