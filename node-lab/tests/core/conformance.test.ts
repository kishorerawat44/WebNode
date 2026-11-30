/**
 * Conformance suite — runs the NODE_SYSTEM §11.10 checks that apply to every
 * node, over every entry in NODE_ENTRIES. Node-specific behaviour lives next
 * to each node in `<Name>.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { NODE_ENTRIES } from '../../src/nodes/index.ts';
import type { AnyNodeDefinition, ParamSpec, PortType, Value } from '../../src/core/types.ts';
import { defaultParams, validateParams } from '../../src/core/params.ts';
import { canConnect, resolveInputs, resolveOutputs } from '../../src/core/ports.ts';
import { isValueOfType } from '../../src/core/values.ts';
import { compileGraph } from '../../src/core/compile.ts';
import { createRuntime } from '../../src/core/runtime.ts';
import { parseGraph, serializeGraph } from '../../src/core/serialization.ts';
import { codes, graphOf, library, runNode } from '../helpers.ts';

/** A real node that produces each port type, used to test connections. */
const SOURCE_OF: Record<PortType, [type: string, port: string, params?: Record<string, number>]> = {
  float: ['logic.number', 'value'],
  bool: ['logic.compare', 'result'],
  vec2: ['input.mousePosition', 'position'],
  vec3: ['logic.vector', 'value'],
  vec4: ['logic.color', 'color'],
  trigger: ['logic.trigger', 'fired'],
};
const PORT_TYPES = Object.keys(SOURCE_OF) as PortType[];

function wrongValueFor(spec: ParamSpec): unknown {
  switch (spec.control) {
    case 'number':
    case 'slider':
      return 'not a number';
    case 'toggle':
      return 'yes';
    case 'select':
      return '__not_an_option__';
    case 'color':
      return 'red';
    case 'text':
      return 42;
  }
}

describe.each(NODE_ENTRIES.map((e) => [e.definition.type, e.definition] as const))('%s', (type, def: AnyNodeDefinition) => {
  const params = defaultParams(def);

  it('evaluates with defaults to finite values of the declared output types', () => {
    const r = runNode(def);
    const outputs = resolveOutputs(def.outputs, params);
    expect(Object.keys(r.outputs).sort()).toEqual(outputs.map((o) => o.id).sort());
    for (const o of outputs) {
      const v = r.outputs[o.id];
      expect(isValueOfType(v, o.type), `${o.id} should be ${o.type}, got ${JSON.stringify(v)}`).toBe(true);
      const nums = typeof v === 'number' ? [v] : Array.isArray(v) ? v : [];
      for (const n of nums) expect(Number.isFinite(n)).toBe(true);
    }
    expect(r.paramDiagnostics).toEqual([]);
  });

  it('is deterministic (fresh state → identical outputs)', () => {
    const run = (): unknown => {
      const rt = createRuntime(library, graphOf([['n', type]]));
      const frames: unknown[] = [];
      for (let i = 0; i < 5; i++) {
        rt.step({ delta: 1 / 60 });
        frames.push(rt.getOutputs('n'));
      }
      return frames;
    };
    expect(run()).toEqual(run());
  });

  it('round-trips through serialization without loss', () => {
    const graph = graphOf([['n', type]]);
    const json = serializeGraph(graph);
    const parsed = parseGraph(json, library);
    expect(parsed.graph).toEqual(graph);
    expect(parsed.diagnostics).toEqual([]);
    expect(serializeGraph(parsed.graph)).toBe(json);
  });

  it('rejects wrongly typed settings with a readable warning and uses the default', () => {
    for (const spec of def.params) {
      const { params: p, diagnostics } = validateParams(def, { [spec.id]: wrongValueFor(spec) });
      expect(p[spec.id], spec.id).toEqual(params[spec.id]);
      const d = diagnostics.find((x) => x.paramId === spec.id);
      expect(d?.severity, spec.id).toBe('warning');
      expect(d?.message.length).toBeGreaterThan(10);
    }
  });

  it('rejects invalid inline input values', () => {
    for (const port of resolveInputs(def.inputs, params)) {
      if (def.inputs.find((p) => p.id === port.id)?.required) continue;
      const { params: p, diagnostics } = validateParams(def, { [port.id]: 'oops' as unknown as Value });
      expect(p[port.id]).toEqual(params[port.id]);
      expect(codes(diagnostics)).toContain('INVALID_INLINE_VALUE');
    }
  });

  it('reports missing required inputs', () => {
    const required = def.inputs.filter((p) => p.required).map((p) => p.id);
    const c = compileGraph(graphOf([['n', type]]), library);
    const missing = c.diagnostics.filter((d) => d.code === 'REQUIRED_INPUT').map((d) => d.portId);
    expect(missing.sort()).toEqual([...required].sort());
    expect(c.nodes.get('n')?.active).toBe(required.length === 0);
  });

  it('rejects connections of an incompatible type with a reason', () => {
    for (const port of resolveInputs(def.inputs, params)) {
      const spec = def.inputs.find((p) => p.id === port.id);
      const wrong = PORT_TYPES.find((t) => !canConnect(t, port.type, spec?.acceptsBroadcast).ok);
      if (!wrong) continue;
      const [srcType, srcPort] = SOURCE_OF[wrong];
      const c = compileGraph(graphOf([['src', srcType], ['n', type]], [`src.${srcPort} -> n.${port.id}`]), library);
      expect(c.rejected.map((r) => r.code), `${wrong} → ${port.id}`).toEqual(['TYPE_MISMATCH']);
      expect(c.diagnostics.find((d) => d.code === 'TYPE_MISMATCH')?.message).toMatch(/can't|not converted/);
    }
  });

  it('accepts a connection of the matching type, overriding the inline value', () => {
    for (const port of resolveInputs(def.inputs, params)) {
      const [srcType, srcPort] = SOURCE_OF[port.type];
      const c = compileGraph(graphOf([['src', srcType], ['n', type]], [`src.${srcPort} -> n.${port.id}`]), library);
      expect(c.rejected, port.id).toEqual([]);
      expect(c.nodes.get('n')?.incoming.has(port.id)).toBe(true);
    }
  });

  it('documents itself', () => {
    expect(def.label.length).toBeGreaterThan(0);
    expect(def.description.length).toBeGreaterThan(20);
    expect(def.docs.whenToUse.length).toBeGreaterThan(10);
    expect(def.docs.example.length).toBeGreaterThan(10);
  });
});
