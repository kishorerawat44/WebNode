import { describe, expect, it } from 'vitest';
import { TimeNode, MAX_DELTA } from './Time.node.ts';
import { graphOf, library, runNode } from '../../../../tests/helpers.ts';
import { createRuntime } from '../../../core/runtime.ts';

describe('Time', () => {
  it('accumulates delta × speed', () => {
    const state = { seconds: 0 };
    runNode(TimeNode, { state, ctx: { delta: 0.05 } });
    const r = runNode(TimeNode, { state, ctx: { delta: 0.05 }, params: { speed: 2 } });
    expect(r.outputs.seconds).toBeCloseTo(0.15, 12);
    expect(r.outputs.delta).toBeCloseTo(0.1, 12);
  });
  it('clamps long frames to 0.1 s', () => {
    expect(runNode(TimeNode, { ctx: { delta: 5 } }).outputs.seconds).toBe(MAX_DELTA);
  });
  it('stops while paused', () => {
    const r = runNode(TimeNode, { ctx: { delta: 0.05 }, params: { paused: true } });
    expect(r.outputs).toEqual({ seconds: 0, delta: 0 });
  });
  it('never settles, so it runs every frame in a graph', () => {
    const rt = createRuntime(library, graphOf([['t', 'input.time']]));
    for (let i = 0; i < 10; i++) expect(rt.step({ delta: 0.01 }).evaluated).toEqual(['t']);
    expect(rt.getOutput('t', 'seconds')).toBeCloseTo(0.1, 10);
  });
  it('speed is limited to 0..10', () => {
    expect(runNode(TimeNode, { params: { speed: 50 } }).paramDiagnostics[0]?.code).toBe('PARAM_OUT_OF_RANGE');
  });
});

describe('Time frame-rate independence (§11.10 #5)', () => {
  it('1 s at 30 fps and at 144 fps gives the same seconds within 1e-4', () => {
    const total = (fps: number): number => {
      const state = { seconds: 0 };
      let out = 0;
      for (let i = 0; i < fps; i++) out = runNode(TimeNode, { state, ctx: { delta: 1 / fps } }).outputs.seconds as number;
      return out;
    };
    expect(Math.abs(total(30) - total(144))).toBeLessThan(1e-4);
    expect(total(144)).toBeCloseTo(1, 4);
  });
});
