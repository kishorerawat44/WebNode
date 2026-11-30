/**
 * Mouse Position — pointer position over the preview surface (§2 Input, §11.7 `input.mousePosition`).
 *
 * normalized: x, y ∈ −1..1 with y up (three.js NDC); uv: 0..1 with y down.
 * The value keeps its last position when the pointer leaves the surface;
 * `inside` turns false. Pointer events are used, so touch also counts.
 * Reads the input snapshot; no DOM access here.
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export const MousePositionNode = defineNode({
  type: 'input.mousePosition',
  typeVersion: 1,
  category: 'input',
  kind: 'source',
  label: 'Mouse Position',
  description: 'Where the pointer is over the page: normalized (−1..1) or UV (0..1), plus pixels.',
  icon: 'mouse-pointer-2',
  keywords: ['pointer', 'cursor', 'touch', 'parallax', 'xy'],
  inputs: [],
  outputs: [
    { id: 'position', label: 'Position', type: 'vec2' },
    { id: 'pixels', label: 'Pixels', type: 'vec2', description: 'CSS pixels from the top-left corner.' },
    { id: 'inside', label: 'Inside', type: 'bool', description: 'Whether the pointer is over the surface.' },
  ],
  params: [
    {
      id: 'space', label: 'Space', control: 'select', default: 'normalized',
      options: [
        { value: 'normalized', label: 'Normalized (−1..1, y up)' },
        { value: 'uv', label: 'UV (0..1, y down)' },
      ],
    },
  ],
  docs: {
    whenToUse: 'Mouse-follow and parallax effects, proximity reactions, cursor-driven lighting.',
    example: 'Mouse Position → Split Vector.x → Map Range (−1..1 → −0.4..0.4) → Smooth → rotation.',
    performance: 'Reads one snapshot per frame; downstream nodes only update when the position changes.',
    troubleshooting: [
      'The position is (0, 0) until the surface has a size.',
      'When the pointer leaves, the last position is kept and “Inside” becomes false.',
    ],
    compatibleWith: ['logic.splitVector', 'logic.distance', 'logic.mapRange', 'logic.not'],
  },
  evaluate(ctx, _inputs, params) {
    const { pointer, surface } = ctx.input;
    const pixels = [pointer.x, pointer.y];
    if (surface.width <= 0 || surface.height <= 0) {
      return {
        outputs: { position: [0, 0], pixels, inside: false },
        diagnostics: [{ severity: 'info', code: 'NO_SURFACE', message: 'The preview surface has no size yet; the position is (0, 0).' }],
      };
    }
    const u = pointer.x / surface.width;
    const v = pointer.y / surface.height;
    const position = params.space === 'uv' ? [u, v] : [u * 2 - 1, 1 - v * 2];
    return { outputs: { position, pixels, inside: pointer.inside } };
  },
});
