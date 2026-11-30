import { describe, expect, it } from 'vitest';
import { MousePositionNode } from './MousePosition.node.ts';
import { codes, runNode } from '../../../../tests/helpers.ts';

const at = (x: number, y: number, params: Record<string, unknown> = {}, inside = true) =>
  runNode(MousePositionNode, { params, ctx: { input: { pointer: { x, y, inside }, surface: { width: 800, height: 400 } } } });

describe('Mouse Position', () => {
  it('normalized: centre is (0, 0), y points up', () => {
    expect(at(400, 200).outputs.position).toEqual([0, 0]);
    expect(at(0, 0).outputs.position).toEqual([-1, 1]);
    expect(at(800, 400).outputs.position).toEqual([1, -1]);
  });
  it('uv: 0..1 with y down', () => {
    expect(at(200, 100, { space: 'uv' }).outputs.position).toEqual([0.25, 0.25]);
  });
  it('reports pixels and inside', () => {
    const r = at(10, 20, {}, false);
    expect(r.outputs.pixels).toEqual([10, 20]);
    expect(r.outputs.inside).toBe(false);
  });
  it('without a surface size the position is (0, 0) with an info message', () => {
    const r = runNode(MousePositionNode, { ctx: { input: { pointer: { x: 5, y: 5, inside: true } } } });
    expect(r.outputs.position).toEqual([0, 0]);
    expect(r.outputs.inside).toBe(false);
    expect(codes(r.diagnostics ?? [])).toEqual(['NO_SURFACE']);
  });
});
