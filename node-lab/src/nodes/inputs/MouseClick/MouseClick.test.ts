import { describe, expect, it } from 'vitest';
import { MouseClickNode } from './MouseClick.node.ts';
import { runNode } from '../../../../tests/helpers.ts';

describe('Mouse Click', () => {
  it('fires for the chosen button only', () => {
    const input = { clicks: ['secondary' as const] };
    expect(runNode(MouseClickNode, { ctx: { input } }).outputs.clicked).toBe(false);
    expect(runNode(MouseClickNode, { params: { button: 'secondary' }, ctx: { input } }).outputs.clicked).toBe(true);
  });
  it('reports whether the button is held', () => {
    const r = runNode(MouseClickNode, { ctx: { input: { pointer: { down: { primary: true } } } } });
    expect(r.outputs).toEqual({ clicked: false, isDown: true });
  });
  it('is idle with no input', () => expect(runNode(MouseClickNode).outputs).toEqual({ clicked: false, isDown: false }));
});
