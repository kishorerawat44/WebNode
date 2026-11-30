import { describe, expect, it } from 'vitest';
import { AnimationProgressNode } from './AnimationProgress.node.ts';
import { runNode } from '../../../../tests/helpers.ts';

const at = (time: number, start = 1, duration = 2) =>
  runNode(AnimationProgressNode, { inputs: { time }, params: { start, duration } }).outputs;

describe('Animation Progress (provisional)', () => {
  it('before the window', () => expect(at(0.5)).toEqual({ progress: 0, active: false, finished: false }));
  it('inside the window', () => expect(at(2)).toEqual({ progress: 0.5, active: true, finished: false }));
  it('at the start and end edges', () => {
    expect(at(1)).toEqual({ progress: 0, active: true, finished: false });
    expect(at(3)).toEqual({ progress: 1, active: false, finished: true });
  });
  it('after the window', () => expect(at(10)).toEqual({ progress: 1, active: false, finished: true }));
  it('is marked provisional', () => expect(AnimationProgressNode.provisional).toMatch(/LD-7/));
});
