import { describe, expect, it } from 'vitest';
import { LoopNode, loopProgress } from './Loop.node.ts';
import { runNode } from '../../../../tests/helpers.ts';

describe('Loop (provisional)', () => {
  it('repeat: 0..1 every duration', () => {
    expect(loopProgress(0.5, 2, 'repeat')).toEqual({ progress: 0.25, iteration: 0 });
    expect(loopProgress(5, 2, 'repeat')).toEqual({ progress: 0.5, iteration: 2 });
  });
  it('pingpong: 0 → 1 → 0', () => {
    expect(loopProgress(0.5, 1, 'pingpong').progress).toBe(0.5);
    expect(loopProgress(1, 1, 'pingpong').progress).toBe(1);
    expect(loopProgress(1.25, 1, 'pingpong').progress).toBe(0.75);
    expect(loopProgress(2, 1, 'pingpong').progress).toBe(0);
  });
  it('handles negative time', () => {
    expect(loopProgress(-0.25, 1, 'repeat')).toEqual({ progress: 0.75, iteration: -1 });
  });
  it('defaults: 1 s repeat', () => {
    expect(runNode(LoopNode, { inputs: { time: 3.25 } }).outputs).toEqual({ progress: 0.25, iteration: 3 });
  });
  it('rejects a zero duration (clamped to the minimum)', () => {
    expect(runNode(LoopNode, { inputs: { time: 1 }, params: { duration: 0 } }).paramDiagnostics[0]?.code).toBe('PARAM_OUT_OF_RANGE');
  });
  it('is marked provisional', () => expect(LoopNode.provisional).toMatch(/LD-6/));
});
