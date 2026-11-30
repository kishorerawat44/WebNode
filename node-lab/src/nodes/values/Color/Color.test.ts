import { describe, expect, it } from 'vitest';
import { ColorNode, hexToLinearRgba, srgbToLinear } from './Color.node.ts';
import { codes, runNode } from '../../../../tests/helpers.ts';

describe('Color', () => {
  it('defaults to opaque white', () => expect(runNode(ColorNode).outputs.color).toEqual([1, 1, 1, 1]));
  it('converts sRGB hex to linear RGBA', () => {
    const [r, g, b, a] = runNode(ColorNode, { params: { color: '#808080' } }).outputs.color as number[];
    expect(r).toBeCloseTo(0.2158605, 6);
    expect(g).toBeCloseTo(r as number, 12);
    expect(b).toBeCloseTo(r as number, 12);
    expect(a).toBe(1);
  });
  it('passes alpha through linearly', () => {
    expect(hexToLinearRgba('#00000080')[3]).toBeCloseTo(128 / 255, 10);
  });
  it('uses the linear segment of the sRGB curve near black', () => {
    expect(srgbToLinear(0.04)).toBeCloseTo(0.04 / 12.92, 12);
    expect(srgbToLinear(0)).toBe(0);
    expect(srgbToLinear(1)).toBeCloseTo(1, 12);
  });
  it('falls back to white for an invalid hex with a warning', () => {
    const r = runNode(ColorNode, { params: { color: '#12345' } });
    expect(r.outputs.color).toEqual([1, 1, 1, 1]);
    expect(codes(r.paramDiagnostics)).toEqual(['INVALID_PARAM']);
  });
});
