import { describe, expect, it } from 'vitest';
import { canConnect, isVisible, resolveInputs, resolvePortType } from '../../src/core/ports.ts';
import { convertValue, defaultForType, sanitizeFinite, valuesEqual, zeroOf } from '../../src/core/values.ts';
import type { PortType } from '../../src/core/types.ts';

describe('connection rules (§5, §11.4)', () => {
  const allowed: [PortType, PortType][] = [
    ['float', 'float'],
    ['bool', 'bool'],
    ['vec3', 'vec3'],
    ['trigger', 'trigger'],
    ['bool', 'float'],
    ['trigger', 'float'],
    ['trigger', 'bool'],
  ];
  it.each(allowed)('%s → %s is allowed', (a, b) => expect(canConnect(a, b).ok).toBe(true));

  const rejected: [PortType, PortType, RegExp][] = [
    ['float', 'bool', /Use Compare/],
    ['vec3', 'float', /Split Vector/],
    ['vec2', 'vec3', /Split Vector or Combine Vector/],
    ['float', 'vec3', /Combine Vector/],
    ['bool', 'trigger', /can't be connected/],
    ['float', 'trigger', /can't be connected/],
    ['vec4', 'bool', /can't be connected/],
  ];
  it.each(rejected)('%s → %s is rejected with a reason', (a, b, reason) => {
    const r = canConnect(a, b);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(reason);
  });

  it('float → vector broadcast only into ports that accept it', () => {
    expect(canConnect('float', 'vec3', true).ok).toBe(true);
    expect(convertValue(2, 'float', 'vec3')).toEqual([2, 2, 2]);
  });

  it('converts bool and trigger values', () => {
    expect(convertValue(true, 'bool', 'float')).toBe(1);
    expect(convertValue(false, 'trigger', 'float')).toBe(0);
    expect(convertValue(true, 'trigger', 'bool')).toBe(true);
  });
});

describe('port typing helpers', () => {
  it('resolves param-typed ports and visibility', () => {
    const spec = { param: 'size', map: { '2': 'vec2', '3': 'vec3' } } as const;
    expect(resolvePortType(spec, { size: 3 })).toBe('vec3');
    expect(resolvePortType(spec, { size: 9 })).toBeUndefined();
    expect(isVisible({ param: 'size', in: [3, 4] }, { size: 3 })).toBe(true);
    expect(isVisible({ param: 'size', in: [3, 4] }, { size: 2 })).toBe(false);
    expect(
      resolveInputs([{ id: 'v', label: 'V', type: spec, visibleWhen: { param: 'size', in: [3] } }], { size: 2 }),
    ).toEqual([]);
  });

  it('values: zero, defaults, equality, non-finite guard', () => {
    expect(zeroOf('vec4')).toEqual([0, 0, 0, 0]);
    expect(defaultForType(1, 'vec2')).toEqual([1, 1]);
    expect(defaultForType(1, 'bool')).toBe(true);
    expect(defaultForType(undefined, 'trigger')).toBe(false);
    expect(valuesEqual([1, 2], [1, 2])).toBe(true);
    expect(valuesEqual([1, 2], [1, 3])).toBe(false);
    expect(valuesEqual(NaN, NaN)).toBe(true);
    expect(sanitizeFinite(Infinity)).toEqual({ value: 0, replaced: true });
    expect(sanitizeFinite([1, NaN])).toEqual({ value: [1, 0], replaced: true });
    expect(sanitizeFinite(true)).toEqual({ value: true, replaced: false });
  });
});
