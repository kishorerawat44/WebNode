import { describe, expect, it } from 'vitest';
import { ScrollPositionNode } from './ScrollPosition.node.ts';
import { runNode } from '../../../../tests/helpers.ts';

describe('Scroll Position', () => {
  it('reports pixels and direction relative to the previous frame', () => {
    const state = { prev: undefined as number | undefined };
    const step = (top: number) => runNode(ScrollPositionNode, { state, ctx: { input: { scroll: { top } } } }).outputs;
    expect(step(100)).toEqual({ pixels: 100, direction: 0 });
    expect(step(150)).toEqual({ pixels: 150, direction: 1 });
    expect(step(150)).toEqual({ pixels: 150, direction: 0 });
    expect(step(20)).toEqual({ pixels: 20, direction: -1 });
  });
});
