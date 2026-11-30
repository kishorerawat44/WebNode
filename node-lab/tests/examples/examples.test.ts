import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../../src/examples/index.ts';
import { mathWorkflow } from '../../src/examples/mathWorkflow.ts';
import { animatedValue } from '../../src/examples/animatedValue.ts';
import { logicWorkflow } from '../../src/examples/logicWorkflow.ts';
import { mouseParallax } from '../../src/examples/mouseParallax.ts';
import { randomOnClick } from '../../src/examples/randomOnClick.ts';
import { proximityGlow } from '../../src/examples/proximityGlow.ts';
import { scrollTrigger } from '../../src/examples/scrollTrigger.ts';
import { compileGraph } from '../../src/core/compile.ts';
import { createRuntime } from '../../src/core/runtime.ts';
import { createInput } from '../../src/core/input.ts';
import type { InputOverrides } from '../../src/core/input.ts';
import { parseGraph, serializeGraph } from '../../src/core/serialization.ts';
import { library } from '../helpers.ts';

const surface = { width: 800, height: 400 };
const pointerAt = (x: number, y: number, extra: InputOverrides = {}) =>
  createInput({ pointer: { x, y, inside: true }, surface, ...extra });
const scrolled = (top: number, extra: InputOverrides = {}) =>
  createInput({ scroll: { top, scrollHeight: 3000, clientHeight: 1000 }, ...extra });

describe.each(EXAMPLES.map((e) => [e.id, e] as const))('example %s', (_id, example) => {
  it('compiles without diagnostics and round-trips through serialization', () => {
    const graph = example.build(library);
    expect(compileGraph(graph, library).diagnostics).toEqual([]);
    expect(parseGraph(serializeGraph(graph), library).graph).toEqual(graph);
  });
  it('has a Mermaid flowchart with one box per node', () => {
    expect(example.mermaid.startsWith('flowchart')).toBe(true);
    const boxes = new Set([...example.mermaid.matchAll(/(\w+)\[/g)].map((m) => m[1]));
    expect(boxes.size).toBe(example.build(library).nodes.length);
  });
});

describe('example behaviour', () => {
  it('math: 3 × 4 = 12, clamped to 10', () => {
    const rt = createRuntime(library, mathWorkflow.build(library));
    rt.step({ delta: 0 });
    expect(rt.getOutput('m', 'result')).toBe(12);
    expect(rt.getOutput('c', 'result')).toBe(10);
  });

  it('animated value: eased ping-pong between −1 and 1', () => {
    const rt = createRuntime(library, animatedValue.build(library));
    for (let i = 0; i < 5; i++) rt.step({ delta: 0.1 }); // 0.5 s
    expect(rt.getOutput('l', 'progress')).toBeCloseTo(0.25, 9);
    expect(rt.getOutput('r', 'result')).toBeCloseTo(-1 + 2 * 0.0625, 9);
    for (let i = 0; i < 15; i++) rt.step({ delta: 0.1 }); // 2.0 s → top of the ping-pong
    expect(rt.getOutput('r', 'result')).toBeCloseTo(1, 9);
  });

  it('logic: highlight when scrolled past half OR Space held', () => {
    const rt = createRuntime(library, logicWorkflow.build(library));
    rt.step({ delta: 0, input: scrolled(0) });
    const hi = rt.getOutput('hi', 'color');
    const lo = rt.getOutput('lo', 'color');
    expect(rt.getOutput('w', 'result')).toEqual(lo);
    rt.step({ delta: 0, input: scrolled(0, { keys: { down: ['Space'] } }) });
    expect(rt.getOutput('w', 'result')).toEqual(hi);
    rt.step({ delta: 0, input: scrolled(1000) });
    expect(rt.getOutput('w', 'result')).toEqual(hi);
  });

  it('mouse parallax: maps, smooths frame-rate independently, then settles', () => {
    const rt = createRuntime(library, mouseParallax.build(library));
    rt.step({ delta: 1 / 60, input: pointerAt(800, 200) }); // right edge → x = 1
    expect(rt.getOutput('n_comb', 'vector')).toEqual([0.4, 0, 0]); // first frame: no fly-in
    rt.step({ delta: 0.2, input: pointerAt(400, 200) }); // centre, one half-life
    expect((rt.getOutput('n_comb', 'vector') as number[])[0]).toBeCloseTo(0.2, 9);
    let last = rt.step({ delta: 0.1, input: pointerAt(400, 200) });
    for (let i = 0; i < 100; i++) last = rt.step({ delta: 0.1, input: pointerAt(400, 200) });
    expect(rt.getOutput('n_comb', 'vector')).toEqual([0, 0, 0]);
    expect(last.evaluated).toEqual(['n_mouse']); // settled: nothing downstream re-evaluates
  });

  it('random on click: deterministic sequence, resampled only on click', () => {
    const sequence = (): number[] => {
      const rt = createRuntime(library, randomOnClick.build(library));
      const values: number[] = [];
      for (let i = 0; i < 6; i++) {
        rt.step({ delta: 1 / 60, input: createInput({ clicks: i % 2 ? ['primary'] : [] }) });
        values.push(rt.getOutput('r', 'value') as number);
      }
      return values;
    };
    const a = sequence();
    expect(a).toEqual(sequence());
    for (const v of a) expect(v >= -15 && v <= 15).toBe(true);
    expect(a[1]).not.toBe(a[0]); // click → new value
    expect(a[2]).toBe(a[1]); // no click → unchanged
  });

  it('proximity glow: glow colour at the centre, base colour far away', () => {
    const rt = createRuntime(library, proximityGlow.build(library));
    rt.step({ delta: 1 / 60, input: pointerAt(400, 200) });
    expect(rt.getOutput('b', 'result')).toEqual(rt.getOutput('glow', 'color'));
    for (let i = 0; i < 100; i++) rt.step({ delta: 0.1, input: pointerAt(0, 0) });
    const base = rt.getOutput('base', 'color') as number[];
    (rt.getOutput('b', 'result') as number[]).forEach((c, i) => expect(c).toBeCloseTo(base[i] as number, 4));
  });

  it('scroll trigger: fires once per upward crossing of 50 %', () => {
    const rt = createRuntime(library, scrollTrigger.build(library));
    const fired: boolean[] = [];
    const values: number[] = [];
    for (const top of [0, 400, 1200, 1500, 600, 1100]) {
      rt.step({ delta: 1 / 60, input: scrolled(top) });
      fired.push(rt.getOutput('t', 'fired') as boolean);
      values.push(rt.getOutput('r', 'value') as number);
    }
    expect(fired).toEqual([false, false, true, false, false, true]);
    expect(values[2]).not.toBe(values[1]);
    expect(values[3]).toBe(values[2]);
    expect(values[5]).not.toBe(values[4]);
  });
});
