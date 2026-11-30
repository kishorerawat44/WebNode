import { describe, expect, it } from 'vitest';
import { KeyboardNode } from './Keyboard.node.ts';
import { runNode } from '../../../../tests/helpers.ts';

describe('Keyboard', () => {
  it('held / pressed / released for the chosen key (default Space)', () => {
    expect(runNode(KeyboardNode, { ctx: { input: { keys: { down: ['Space'], pressed: ['Space'] } } } }).outputs).toEqual({
      pressed: true, down: true, up: false,
    });
    expect(runNode(KeyboardNode, { ctx: { input: { keys: { released: ['Space'] } } } }).outputs).toEqual({
      pressed: false, down: false, up: true,
    });
  });
  it('ignores other keys', () => {
    expect(runNode(KeyboardNode, { params: { key: 'KeyW' }, ctx: { input: { keys: { down: ['Space'] } } } }).outputs.pressed).toBe(false);
  });
  it('rejects invalid key codes with a warning', () => {
    const r = runNode(KeyboardNode, { params: { key: '' } });
    expect(r.paramDiagnostics[0]?.code).toBe('INVALID_PARAM');
  });
});
