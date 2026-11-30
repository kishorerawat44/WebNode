/**
 * Viewport Size — preview surface size (§2 Input, §11.7 `input.viewportSize`).
 * One update per frame at most (the snapshot is per frame).
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export const ViewportSizeNode = defineNode({
  type: 'input.viewportSize',
  typeVersion: 1,
  category: 'input',
  kind: 'source',
  label: 'Viewport Size',
  description: 'The size of the page area in CSS pixels, its aspect ratio and the device pixel ratio.',
  icon: 'monitor',
  keywords: ['window', 'resize', 'responsive', 'aspect', 'dpr', 'screen'],
  inputs: [],
  outputs: [
    { id: 'size', label: 'Size', type: 'vec2', description: 'Width and height in CSS pixels.' },
    { id: 'aspect', label: 'Aspect', type: 'float', description: 'Width ÷ height (0 while the height is 0).' },
    { id: 'pixelRatio', label: 'Pixel ratio', type: 'float' },
  ],
  params: [],
  docs: {
    whenToUse: 'Responsive behaviour: adjust camera distance or effect strength for narrow screens.',
    example: 'Viewport Size.aspect → Compare (< 1) → Switch (camera distance: portrait / landscape).',
    performance: 'Reads one snapshot per frame; downstream nodes only update on resize.',
    compatibleWith: ['logic.compare', 'logic.switch', 'logic.mapRange', 'logic.splitVector'],
  },
  evaluate(ctx) {
    const { width, height, pixelRatio } = ctx.input.surface;
    return { outputs: { size: [width, height], aspect: height > 0 ? width / height : 0, pixelRatio } };
  },
});
