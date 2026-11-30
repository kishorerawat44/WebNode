/**
 * Mouse Click — pointer clicks on the preview surface (§2 Input, §11.7 `input.mouseClick`).
 * Page-level; object/section targets arrive with raycasting (Phases 10/19).
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';
import type { PointerButton } from '../../../core/types.ts';

export const MouseClickNode = defineNode({
  type: 'input.mouseClick',
  typeVersion: 1,
  category: 'input',
  kind: 'source',
  label: 'Mouse Click',
  description: 'Fires when the chosen button is clicked on the page; also reports whether it is held.',
  icon: 'mouse-pointer-click',
  keywords: ['click', 'tap', 'press', 'button', 'pointer'],
  inputs: [],
  outputs: [
    { id: 'clicked', label: 'Clicked', type: 'trigger' },
    { id: 'isDown', label: 'Is down', type: 'bool' },
  ],
  params: [
    {
      id: 'button', label: 'Button', control: 'select', default: 'primary',
      options: [
        { value: 'primary', label: 'Primary (left / tap)' },
        { value: 'secondary', label: 'Secondary (right)' },
        { value: 'middle', label: 'Middle' },
      ],
    },
  ],
  docs: {
    whenToUse: 'Click-driven interactions: bursts, toggles, drawing a new random value.',
    example: 'Mouse Click.clicked → Random.resample → Map Range → burst size.',
    performance: 'Reads one snapshot per frame.',
    troubleshooting: ['A click counts when the button is pressed and released on the surface.'],
    compatibleWith: ['logic.random', 'logic.switch', 'logic.or'],
  },
  evaluate(ctx, _inputs, params) {
    const button = params.button as PointerButton;
    return {
      outputs: {
        clicked: ctx.input.clicks.includes(button),
        isDown: ctx.input.pointer.down[button],
      },
    };
  },
});
