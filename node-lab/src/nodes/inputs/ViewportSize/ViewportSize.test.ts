import { describe, expect, it } from 'vitest';
import { ViewportSizeNode } from './ViewportSize.node.ts';
import { runNode } from '../../../../tests/helpers.ts';

describe('Viewport Size', () => {
  it('reports size, aspect and pixel ratio', () => {
    const r = runNode(ViewportSizeNode, { ctx: { input: { surface: { width: 1600, height: 900, pixelRatio: 2 } } } });
    expect(r.outputs).toEqual({ size: [1600, 900], aspect: 1600 / 900, pixelRatio: 2 });
  });
  it('aspect is 0 while the height is 0 (no division by zero)', () => {
    expect(runNode(ViewportSizeNode).outputs).toEqual({ size: [0, 0], aspect: 0, pixelRatio: 1 });
  });
});
