import { describe, expect, it } from 'vitest';
import { createInput } from '../../src/core/input.ts';
import { createRegistry } from '../../src/core/registry.ts';
import { createRuntime } from '../../src/core/runtime.ts';
import { createNode } from '../../src/core/serialization.ts';
import { defineNode } from '../../src/core/types.ts';
import { ALL_NODES } from '../../src/nodes/index.ts';
import { codes, graphOf, library } from '../helpers.ts';

describe('graph runtime (TD-004)', () => {
  it('evaluates a chain and exposes outputs', () => {
    const rt = createRuntime(
      library,
      graphOf(
        [['a', 'logic.number', { value: 3 }], ['b', 'logic.number', { value: 4 }], ['m', 'logic.math', { op: 'multiply' }]],
        ['a.value -> m.a', 'b.value -> m.b'],
      ),
    );
    rt.step({ delta: 1 / 60 });
    expect(rt.getOutput('m', 'result')).toBe(12);
    expect(rt.getOutputs('a')).toEqual({ value: 3 });
  });

  it('uses inline values for unconnected inputs', () => {
    const rt = createRuntime(library, graphOf([['m', 'logic.math', { op: 'subtract', a: 10, b: 4 }]]));
    rt.step({ delta: 0 });
    expect(rt.getOutput('m', 'result')).toBe(6);
  });

  it('dirty flags: unchanged value nodes are not re-evaluated; constants evaluate once', () => {
    const rt = createRuntime(
      library,
      graphOf([['n', 'logic.number', { value: 2 }], ['m', 'logic.math', { op: 'add', b: 1 }]], ['n.value -> m.a']),
    );
    expect(rt.step({ delta: 0.016 }).evaluated).toEqual(['n', 'm']);
    expect(rt.step({ delta: 0.016 }).evaluated).toEqual([]);
    rt.setParams('n', { value: 5 });
    expect(rt.step({ delta: 0.016 }).evaluated).toEqual(['n', 'm']);
    expect(rt.getOutput('m', 'result')).toBe(6);
  });

  it('change cut-off: input nodes run every frame, downstream only when the value changes', () => {
    const rt = createRuntime(
      library,
      graphOf([['s', 'input.scrollProgress'], ['c', 'logic.compare', { op: 'greaterEqual', b: 0.5 }]], ['s.progress -> c.a']),
    );
    const scroll = (top: number) => createInput({ scroll: { top, scrollHeight: 2000, clientHeight: 1000 } });
    rt.step({ delta: 0.016, input: scroll(0) });
    expect(rt.step({ delta: 0.016, input: scroll(0) }).evaluated).toEqual(['s']);
    expect(rt.step({ delta: 0.016, input: scroll(600) }).evaluated).toEqual(['s', 'c']);
    expect(rt.getOutput('c', 'result')).toBe(true);
  });

  it('a trigger fires for exactly one frame (G9)', () => {
    const rt = createRuntime(
      library,
      graphOf(
        [['s', 'input.scrollProgress'], ['c', 'logic.compare', { op: 'greaterEqual', b: 0.5 }], ['t', 'logic.trigger']],
        ['s.progress -> c.a', 'c.result -> t.condition'],
      ),
    );
    const scroll = (top: number) => createInput({ scroll: { top, scrollHeight: 2000, clientHeight: 1000 } });
    rt.step({ delta: 0.016, input: scroll(0) });
    expect(rt.getOutput('t', 'fired')).toBe(false);
    rt.step({ delta: 0.016, input: scroll(800) });
    expect(rt.getOutput('t', 'fired')).toBe(true);
    rt.step({ delta: 0.016, input: scroll(800) });
    expect(rt.getOutput('t', 'fired')).toBe(false);
    expect(rt.getOutput('t', 'active')).toBe(true);
  });

  it('frame nodes stop evaluating once settled', () => {
    const rt = createRuntime(
      library,
      graphOf([['n', 'logic.number', { value: 1 }], ['s', 'logic.smooth', { halfLife: 0.01 }]], ['n.value -> s.target']),
    );
    rt.step({ delta: 0.016 });
    rt.setParams('n', { value: 0 });
    let evaluatedSmooth = 0;
    for (let i = 0; i < 200; i++) if (rt.step({ delta: 0.016 }).evaluated.includes('s')) evaluatedSmooth++;
    expect(rt.getOutput('s', 'value')).toBe(0);
    expect(evaluatedSmooth).toBeLessThan(40);
    expect(rt.step({ delta: 0.016 }).evaluated).not.toContain('s');
  });

  it('inactive nodes output zeros and report why', () => {
    const rt = createRuntime(library, graphOf([['c', 'logic.clamp']]));
    rt.step({ delta: 0 });
    expect(rt.getOutput('c', 'result')).toBe(0);
    expect(codes(rt.diagnostics())).toContain('REQUIRED_INPUT');
  });

  it('guards non-finite outputs and invalid output values; survives a throwing evaluator', () => {
    const base = { typeVersion: 1, kind: 'value' as const, category: 'logic' as const, icon: 'x', description: 'x', inputs: [], params: [], docs: { whenToUse: 'x', example: 'x' } };
    const reg = createRegistry([
      ...ALL_NODES,
      defineNode({ ...base, type: 'logic.inf', label: 'Inf', outputs: [{ id: 'o', label: 'O', type: 'float' }], evaluate: () => ({ outputs: { o: Infinity } }) }),
      defineNode({ ...base, type: 'logic.bad', label: 'Bad', outputs: [{ id: 'o', label: 'O', type: 'vec2' }], evaluate: () => ({ outputs: { o: 3 } }) }),
      defineNode({ ...base, type: 'logic.boom', label: 'Boom', outputs: [{ id: 'o', label: 'O', type: 'float' }], evaluate: () => { throw new Error('kaput'); } }),
    ]);
    const g = { nodes: [createNode(reg, 'logic.inf', 'i'), createNode(reg, 'logic.bad', 'b'), createNode(reg, 'logic.boom', 'x')], edges: [] };
    const rt = createRuntime(reg, g);
    rt.step({ delta: 0 });
    expect(rt.getOutput('i', 'o')).toBe(0);
    expect(rt.getOutput('b', 'o')).toEqual([0, 0]);
    expect(rt.getOutput('x', 'o')).toBe(0);
    expect(codes(rt.diagnostics())).toEqual(expect.arrayContaining(['NON_FINITE', 'BAD_OUTPUT', 'EVALUATION_FAILED']));
  });

  it('sanitizes bad deltas', () => {
    const rt = createRuntime(library, graphOf([['t', 'input.time']]));
    rt.step({ delta: NaN });
    rt.step({ delta: -5 });
    expect(rt.getOutput('t', 'seconds')).toBe(0);
  });

  it('is deterministic: two runtimes with the same inputs agree exactly', () => {
    const make = () =>
      createRuntime(
        library,
        graphOf(
          [['t', 'input.time'], ['l', 'animation.loop', { duration: 0.7, mode: 'pingpong' }], ['s', 'logic.smooth'], ['r', 'logic.random', { seed: 9 }]],
          ['t.seconds -> l.time', 'l.progress -> s.target'],
        ),
      );
    const a = make();
    const b = make();
    for (let i = 0; i < 120; i++) {
      const d = 0.005 + (i % 7) * 0.003;
      a.step({ delta: d });
      b.step({ delta: d });
    }
    expect(a.getOutputs('s')).toEqual(b.getOutputs('s'));
    expect(a.getOutputs('r')).toEqual(b.getOutputs('r'));
  });

  it('setGraph keeps state of unchanged nodes and drops removed ones', () => {
    const g = graphOf([['t', 'input.time'], ['n', 'logic.number']]);
    const rt = createRuntime(library, g);
    rt.step({ delta: 0.05 });
    rt.setGraph({ nodes: [g.nodes[0]!], edges: [] });
    rt.step({ delta: 0.05 });
    expect(rt.getOutput('t', 'seconds')).toBeCloseTo(0.1, 10);
    expect(rt.getOutputs('n')).toBeUndefined();
    expect(() => rt.setParams('n', {})).toThrow(/No node/);
  });
});
