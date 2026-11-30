/**
 * Scroll Position — raw scroll offset and direction (§2 Input, §11.7 `input.scrollPosition`).
 * direction: 1 while scrolling down, −1 while scrolling up, 0 when not moving
 * (compared with the previous frame; 0 on the first frame).
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export const ScrollPositionNode = defineNode<{ prev: number | undefined }>({
  type: 'input.scrollPosition',
  typeVersion: 1,
  category: 'input',
  kind: 'source',
  label: 'Scroll Position',
  description: 'The page scroll offset in pixels, and whether it is moving up or down.',
  icon: 'arrow-up-down',
  keywords: ['scroll', 'offset', 'pixels', 'direction', 'scroll direction'],
  inputs: [],
  outputs: [
    { id: 'pixels', label: 'Pixels', type: 'float' },
    { id: 'direction', label: 'Direction', type: 'float', description: '1 down, −1 up, 0 still.' },
  ],
  params: [],
  docs: {
    whenToUse: 'Pixel-exact offsets (sticky effects) or reacting to scroll direction (hide a header on scroll down).',
    example: 'Scroll Position.direction → Compare (> 0) → Switch (header offset).',
    performance: 'Reads one snapshot per frame.',
    compatibleWith: ['logic.compare', 'logic.math', 'logic.mapRange'],
  },
  createState: () => ({ prev: undefined }),
  evaluate(ctx, _inputs, _params, state) {
    const top = ctx.input.scroll.top;
    const direction = state.prev === undefined ? 0 : Math.sign(top - state.prev);
    state.prev = top;
    return { outputs: { pixels: top, direction } };
  },
});
