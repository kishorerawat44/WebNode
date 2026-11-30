import { describe, expect, it } from 'vitest';
import { ScrollProgressNode } from './ScrollProgress.node.ts';
import { runNode } from '../../../../tests/helpers.ts';

const at = (top: number, scrollHeight = 3000, clientHeight = 1000) =>
  runNode(ScrollProgressNode, { ctx: { input: { scroll: { top, scrollHeight, clientHeight } } } }).outputs.progress;

describe('Scroll Progress', () => {
  it('0 at the top, 0.5 halfway, 1 at the bottom', () => {
    expect(at(0)).toBe(0);
    expect(at(1000)).toBe(0.5);
    expect(at(2000)).toBe(1);
  });
  it('clamps overscroll (rubber-banding)', () => {
    expect(at(-50)).toBe(0);
    expect(at(2200)).toBe(1);
  });
  it('a page that cannot scroll reports 0', () => {
    expect(at(0, 800, 1000)).toBe(0);
    expect(at(0, 1000, 1000)).toBe(0);
  });
});
