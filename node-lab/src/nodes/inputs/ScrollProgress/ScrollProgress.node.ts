/**
 * Scroll Progress — how far the page is scrolled, 0..1 (§2 Input, §11.7 `input.scrollProgress`).
 * progress = scrollTop / (scrollHeight − clientHeight), clamped; a page that
 * cannot scroll reports 0. Section scope arrives with Phase 17.
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export const ScrollProgressNode = defineNode({
  type: 'input.scrollProgress',
  typeVersion: 1,
  category: 'input',
  kind: 'source',
  label: 'Scroll Progress',
  description: 'How far the page is scrolled: 0 at the top, 1 at the bottom.',
  icon: 'scroll-text',
  keywords: ['scroll', 'progress', 'page', 'storytelling', 'scrub'],
  inputs: [],
  outputs: [{ id: 'progress', label: 'Progress', type: 'float' }],
  params: [
    {
      id: 'scope', label: 'Scope', control: 'select', default: 'page',
      options: [{ value: 'page', label: 'Whole page' }],
      description: 'Section scope is added with the website builder (Phase 17).',
    },
  ],
  docs: {
    whenToUse: 'Scroll-driven storytelling: camera moves, reveals and timelines scrubbed by scrolling.',
    example: 'Scroll Progress → Easing → Blend (Vector 3).factor → camera position.',
    performance: 'Reads one snapshot per frame; downstream nodes only update while scrolling.',
    troubleshooting: ['A page that is not taller than the window cannot scroll, so progress stays 0.'],
    compatibleWith: ['animation.easing', 'logic.mapRange', 'logic.compare', 'logic.blend'],
  },
  evaluate(ctx) {
    const { top, scrollHeight, clientHeight } = ctx.input.scroll;
    const range = scrollHeight - clientHeight;
    const progress = range > 0 ? Math.min(Math.max(top / range, 0), 1) : 0;
    return { outputs: { progress } };
  },
});
