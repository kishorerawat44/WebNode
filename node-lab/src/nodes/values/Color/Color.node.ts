/**
 * Color — a constant colour (NODE_SYSTEM §11.6 `logic.color`).
 *
 * The colour is entered as sRGB hex and output as linear RGBA (vec4), so
 * blending and lighting maths happen in linear space. The sRGB → linear
 * transfer is the standard IEC 61966-2-1 curve (the same formula as
 * three.js `SRGBToLinear`). Alpha is passed through unchanged.
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** `#rrggbb` / `#rrggbbaa` → linear [r, g, b, a] in 0..1. Assumes a validated hex. */
export function hexToLinearRgba(hex: string): [number, number, number, number] {
  const h = hex.slice(1);
  const byte = (i: number): number => parseInt(h.slice(i, i + 2), 16) / 255;
  const a = h.length === 8 ? byte(6) : 1;
  return [srgbToLinear(byte(0)), srgbToLinear(byte(2)), srgbToLinear(byte(4)), a];
}

export const ColorNode = defineNode({
  type: 'logic.color',
  typeVersion: 1,
  category: 'logic',
  kind: 'source',
  label: 'Color',
  description: 'Outputs a constant colour as linear RGBA.',
  icon: 'palette',
  keywords: ['constant', 'rgba', 'hex', 'colour', 'vec4'],
  inputs: [],
  outputs: [{ id: 'color', label: 'Color', type: 'vec4', description: 'Linear RGBA, 0..1 per channel.' }],
  params: [{ id: 'color', label: 'Color', control: 'color', default: '#ffffffff' }],
  docs: {
    whenToUse: 'A base or highlight colour for blending or for a material colour input.',
    example: 'Color (#1e3a8a) → Blend.a, Color (#f59e0b) → Blend.b, factor from a hover distance.',
    performance: 'Evaluated once.',
    troubleshooting: ['Only #rrggbb and #rrggbbaa are accepted; anything else falls back to white with a warning.'],
    compatibleWith: ['logic.blend', 'logic.switch', 'logic.splitVector'],
  },
  evaluate: (_ctx, _inputs, params) => ({ outputs: { color: hexToLinearRgba(params.color as string) } }),
});
