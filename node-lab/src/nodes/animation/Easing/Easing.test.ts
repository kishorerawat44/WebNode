import { describe, expect, it } from 'vitest';
import { EasingNode, EASING_PRESETS, ease } from './Easing.node.ts';
import { runNode } from '../../../../tests/helpers.ts';

describe('Easing', () => {
  it('every preset maps 0 → 0 and 1 → 1', () => {
    for (const p of EASING_PRESETS) {
      expect(ease(p, 0)).toBe(0);
      expect(ease(p, 1)).toBe(1);
    }
  });
  it('known values', () => {
    expect(ease('linear', 0.3)).toBe(0.3);
    expect(ease('easeIn', 0.5)).toBe(0.125);
    expect(ease('easeOut', 0.5)).toBe(0.875);
    expect(ease('easeInOut', 0.5)).toBe(0.5);
    expect(ease('easeInOut', 0.25)).toBe(0.0625);
  });
  it('is monotonic', () => {
    for (const p of EASING_PRESETS) {
      let prev = -1;
      for (let t = 0; t <= 1.0001; t += 0.01) {
        const v = ease(p, t);
        expect(v).toBeGreaterThanOrEqual(prev);
        prev = v;
      }
    }
  });
  it('clamps the input to 0..1', () => {
    expect(runNode(EasingNode, { inputs: { t: -2 } }).outputs.value).toBe(0);
    expect(runNode(EasingNode, { inputs: { t: 3 } }).outputs.value).toBe(1);
  });
  it('defaults to ease in-out', () => expect(runNode(EasingNode, { inputs: { t: 0.25 } }).outputs.value).toBe(0.0625));
});
