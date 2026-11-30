import { describe, expect, it } from 'vitest';
import { defaultParams, validateParams } from '../../src/core/params.ts';
import { BlendNode } from '../../src/nodes/math/Blend/Blend.node.ts';
import { ColorNode } from '../../src/nodes/values/Color/Color.node.ts';
import { KeyboardNode } from '../../src/nodes/inputs/Keyboard/Keyboard.node.ts';
import { RandomNode } from '../../src/nodes/math/Random/Random.node.ts';
import { SmoothNode } from '../../src/nodes/math/Smooth/Smooth.node.ts';
import { codes } from '../helpers.ts';

describe('param validation', () => {
  it('fills defaults for settings and inline input values', () => {
    expect(defaultParams(BlendNode)).toEqual({ valueType: 'float', clampFactor: true, a: 0, b: 1, factor: 0.5 });
  });

  it('clamps out-of-range numbers and rounds integers, with warnings', () => {
    const r = validateParams(SmoothNode, { halfLife: 99 });
    expect(r.params.halfLife).toBe(10);
    expect(codes(r.diagnostics)).toEqual(['PARAM_OUT_OF_RANGE']);
    const s = validateParams(RandomNode, { seed: 2.6 });
    expect(s.params.seed).toBe(3);
    expect(codes(s.diagnostics)).toEqual(['PARAM_NOT_INTEGER']);
  });

  it('falls back to defaults for wrong types, non-finite numbers, bad selects, colours and text', () => {
    expect(validateParams(SmoothNode, { halfLife: NaN }).params.halfLife).toBe(0.15);
    expect(validateParams(SmoothNode, { halfLife: '1' }).params.halfLife).toBe(0.15);
    expect(validateParams(BlendNode, { valueType: 'vec9' }).params.valueType).toBe('float');
    expect(validateParams(BlendNode, { clampFactor: 'yes' }).params.clampFactor).toBe(true);
    expect(validateParams(ColorNode, { color: 'red' }).params.color).toBe('#ffffffff');
    expect(validateParams(ColorNode, { color: '#AABBCC' }).params.color).toBe('#aabbcc');
    expect(validateParams(KeyboardNode, { key: 'a b' }).params.key).toBe('Space');
    expect(validateParams(KeyboardNode, { key: 'K'.repeat(40) }).params.key).toBe('Space');
    expect(validateParams(KeyboardNode, { key: 'KeyW' }).params.key).toBe('KeyW');
  });

  it('validates inline values against the resolved port type', () => {
    const bad = validateParams(BlendNode, { factor: 'x' });
    expect(bad.params.factor).toBe(0.5);
    expect(codes(bad.diagnostics)).toEqual(['INVALID_INLINE_VALUE']);
    const nonFinite = validateParams(BlendNode, { factor: Infinity });
    expect(nonFinite.params.factor).toBe(0.5);
    const vec = validateParams(BlendNode, { valueType: 'vec3', a: [1, 2, 3] });
    expect(vec.params.a).toEqual([1, 2, 3]);
    expect(vec.params.b).toEqual([1, 1, 1]);
  });

  it('resets inline values silently when a type setting changes the port type', () => {
    const r = validateParams(BlendNode, { valueType: 'vec3', a: 0.25 });
    expect(r.params.a).toEqual([0, 0, 0]);
    expect(r.diagnostics).toEqual([]);
  });

  it('reports unknown params as info without failing', () => {
    expect(validateParams(SmoothNode, { extra: 1 }).diagnostics).toMatchObject([
      { severity: 'info', code: 'UNKNOWN_PARAM' },
    ]);
  });
});
