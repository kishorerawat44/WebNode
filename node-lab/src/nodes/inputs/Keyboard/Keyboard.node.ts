/**
 * Keyboard — one key's state (§2 Input, §11.7 `input.keyboard`).
 * `key` is a KeyboardEvent.code (layout-independent), e.g. Space, KeyW, ArrowUp.
 * The capture adapter ignores keys typed into text fields and never captures
 * editor shortcuts (TD-020 scopes).
 * Dependencies: none.
 */
import { defineNode } from '../../../core/types.ts';

export const KeyboardNode = defineNode({
  type: 'input.keyboard',
  typeVersion: 1,
  category: 'input',
  kind: 'source',
  label: 'Keyboard',
  description: 'Whether a key is held, and one-frame events when it is pressed or released.',
  icon: 'keyboard',
  keywords: ['key', 'press', 'shortcut', 'wasd', 'arrow'],
  inputs: [],
  outputs: [
    { id: 'pressed', label: 'Held', type: 'bool' },
    { id: 'down', label: 'Pressed', type: 'trigger' },
    { id: 'up', label: 'Released', type: 'trigger' },
  ],
  params: [
    {
      id: 'key', label: 'Key code', control: 'text', default: 'Space', pattern: '[A-Za-z0-9]+', maxLength: 32,
      description: 'KeyboardEvent.code, e.g. Space, KeyW, ArrowUp, Digit1.',
    },
  ],
  docs: {
    whenToUse: 'Keyboard interaction in the exported site: toggles, navigation, hidden extras.',
    example: 'Keyboard (Space).down → Random.resample.',
    performance: 'Reads one snapshot per frame.',
    troubleshooting: [
      'Use key codes, not characters: “KeyA”, not “a”. Codes are the same on every keyboard layout.',
      'Keys typed into text fields are ignored.',
    ],
    compatibleWith: ['logic.random', 'logic.switch', 'logic.or'],
  },
  evaluate(ctx, _inputs, params) {
    const key = params.key as string;
    const { down, pressed, released } = ctx.input.keys;
    return { outputs: { pressed: down.includes(key), down: pressed.includes(key), up: released.includes(key) } };
  },
});
