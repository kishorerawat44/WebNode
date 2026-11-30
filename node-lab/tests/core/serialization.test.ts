import { describe, expect, it } from 'vitest';
import { createRegistry } from '../../src/core/registry.ts';
import { createRuntime } from '../../src/core/runtime.ts';
import { GraphFormatError, parseGraph, serializeGraph } from '../../src/core/serialization.ts';
import { defineNode } from '../../src/core/types.ts';
import { codes, graphOf, library } from '../helpers.ts';

describe('graph serialization', () => {
  const g = graphOf(
    [['m', 'input.mousePosition'], ['s', 'logic.splitVector', { size: 2 }], ['r', 'logic.mapRange', { fromMin: -1 }]],
    ['m.position -> s.vector', 's.x -> r.value'],
  );

  it('round-trips losslessly (JSON contains no functions)', () => {
    const json = serializeGraph(g);
    const parsed = parseGraph(json, library);
    expect(parsed.graph).toEqual(g);
    expect(parsed.diagnostics).toEqual([]);
    expect(serializeGraph(parsed.graph)).toBe(json);
  });

  it('a parsed graph evaluates identically', () => {
    const a = createRuntime(library, g);
    const b = createRuntime(library, parseGraph(serializeGraph(g), library).graph);
    a.step({ delta: 0 });
    b.step({ delta: 0 });
    expect(a.getOutputs('r')).toEqual(b.getOutputs('r'));
  });

  it('reads the NODEWEB schema-v1 shape (no typeVersion) as version 1', () => {
    const v1 = {
      nodes: [{ id: 'n', type: 'logic.number', category: 'logic', params: { value: 2 }, position: { x: 0, y: 0 }, collapsed: false }],
      edges: [],
    };
    expect(parseGraph(v1, library).graph.nodes[0]?.typeVersion).toBe(1);
  });

  it('preserves unknown node types and unknown params untouched', () => {
    const raw = {
      nodes: [{ id: 'x', type: 'effects.ripple', typeVersion: 3, category: 'effects', params: { radius: 2 }, position: { x: 1, y: 2 }, collapsed: true }],
      edges: [],
    };
    const parsed = parseGraph(raw, library);
    expect(parsed.graph.nodes[0]).toEqual(raw.nodes[0]);
  });

  it('migrates older node versions through migrate()', () => {
    const v2 = defineNode({
      type: 'logic.renamed', typeVersion: 2, category: 'logic', kind: 'value', label: 'Renamed', description: 'x', icon: 'x',
      inputs: [], outputs: [{ id: 'o', label: 'O', type: 'float' }],
      params: [{ id: 'amount', label: 'Amount', control: 'number', default: 0 }],
      docs: { whenToUse: 'x', example: 'x' },
      migrate: (from, p) => (from === 1 ? { amount: p.value } : { ...p }),
      evaluate: (_c, _i, p) => ({ outputs: { o: p.amount as number } }),
    });
    const reg = createRegistry([v2]);
    const parsed = parseGraph({ nodes: [{ id: 'a', type: 'logic.renamed', typeVersion: 1, category: 'logic', params: { value: 7 }, position: { x: 0, y: 0 }, collapsed: false }], edges: [] }, reg);
    expect(parsed.graph.nodes[0]).toMatchObject({ typeVersion: 2, params: { amount: 7 } });
    expect(codes(parsed.diagnostics)).toEqual(['NODE_MIGRATED']);
  });

  it('throws GraphFormatError with paths for structurally broken data', () => {
    expect(() => parseGraph('{nope', library)).toThrow(GraphFormatError);
    expect(() => parseGraph([], library)).toThrow(/must be an object/);
    expect(() => parseGraph({ nodes: {}, edges: [] }, library)).toThrow(/“nodes” must be an array/);
    try {
      parseGraph(
        {
          nodes: [
            { id: 'a', type: 'logic.number', category: 'logic', params: {}, position: { x: 0, y: 0 }, collapsed: false },
            { id: 'a', type: '', category: 'bogus', position: { x: NaN, y: 0 }, collapsed: 'no', typeVersion: 0, params: [] },
          ],
          edges: [{ id: 'e', source: 'a' }],
        },
        library,
      );
      expect.unreachable();
    } catch (err) {
      const text = (err as GraphFormatError).problems.join('\n');
      expect(text).toMatch(/nodes\[1\]\.id “a” is a duplicate/);
      expect(text).toMatch(/nodes\[1\]\.type/);
      expect(text).toMatch(/nodes\[1\]\.category/);
      expect(text).toMatch(/nodes\[1\]\.typeVersion/);
      expect(text).toMatch(/nodes\[1\]\.params/);
      expect(text).toMatch(/nodes\[1\]\.position/);
      expect(text).toMatch(/nodes\[1\]\.collapsed/);
    }
    expect(() => parseGraph({ nodes: [], edges: [{ id: 'e', source: 'a' }] }, library)).toThrow(/edges\[0\]\.sourcePort/);
  });
});
