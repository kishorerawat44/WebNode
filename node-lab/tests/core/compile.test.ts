import { describe, expect, it } from 'vitest';
import { compileGraph, pruneIncompatibleEdges } from '../../src/core/compile.ts';
import { connect, createNode } from '../../src/core/serialization.ts';
import { codes, graphOf, library } from '../helpers.ts';

describe('graph validation (§7)', () => {
  it('orders nodes topologically with id tie-breaks (TD-004 rule 2)', () => {
    const g = graphOf(
      [
        ['z', 'logic.number'],
        ['a', 'logic.number'],
        ['m', 'logic.math'],
      ],
      ['z.value -> m.a', 'a.value -> m.b'],
    );
    expect(compileGraph(g, library).order).toEqual(['a', 'z', 'm']);
  });

  it('rejects type mismatches with a readable reason and keeps the stored edge', () => {
    const g = graphOf([['v', 'logic.vector'], ['c', 'logic.clamp']], ['v.value -> c.value']);
    const r = compileGraph(g, library);
    expect(r.rejected.map((x) => x.code)).toEqual(['TYPE_MISMATCH']);
    expect(r.diagnostics.find((d) => d.code === 'TYPE_MISMATCH')?.message).toMatch(/Split Vector/);
    expect(g.edges).toHaveLength(1);
    // The clamp is now missing its required input.
    expect(codes(r.diagnostics)).toContain('REQUIRED_INPUT');
    expect(r.nodes.get('c')?.active).toBe(false);
  });

  it('rejects fan-in, self loops, duplicates, unknown ports and dangling edges', () => {
    const g = graphOf([['a', 'logic.number'], ['b', 'logic.number'], ['m', 'logic.math']], ['a.value -> m.a', 'b.value -> m.a']);
    g.edges.push(connect('e3', 'm', 'result', 'm', 'b'));
    g.edges.push(connect('e4', 'a', 'value', 'm', 'nope'));
    g.edges.push(connect('e5', 'ghost', 'value', 'm', 'b'));
    g.edges.push(connect('e1', 'a', 'value', 'm', 'b'));
    const r = compileGraph(g, library);
    expect(r.rejected.map((x) => x.code)).toEqual(['FAN_IN', 'SELF_LOOP', 'UNKNOWN_PORT', 'DANGLING_EDGE', 'DUPLICATE_EDGE_ID']);
    expect(r.diagnostics.find((d) => d.code === 'FAN_IN')?.message).toMatch(/Blend or Switch/);
  });

  it('detects duplicate connections between the same ports', () => {
    const g = graphOf([['a', 'logic.number'], ['m', 'logic.math']], ['a.value -> m.a']);
    g.edges.push(connect('dup', 'a', 'value', 'm', 'a'));
    expect(compileGraph(g, library).rejected.map((x) => x.code)).toEqual(['DUPLICATE_EDGE']);
  });

  it('rejects cycles: cycle nodes are inactive, downstream nodes still run', () => {
    const g = graphOf(
      [['m1', 'logic.math'], ['m2', 'logic.math'], ['out', 'logic.clamp']],
      ['m1.result -> m2.a', 'm2.result -> m1.a', 'm2.result -> out.value'],
    );
    const r = compileGraph(g, library);
    expect(r.nodes.get('m1')?.active).toBe(false);
    expect(r.nodes.get('m2')?.active).toBe(false);
    expect(r.nodes.get('out')?.active).toBe(true);
    expect(codes(r.diagnostics).filter((c) => c === 'CYCLE').length).toBeGreaterThanOrEqual(2);
    expect(codes(r.diagnostics)).toContain('UPSTREAM_INACTIVE');
    expect(r.order).toHaveLength(3);
  });

  it('keeps unknown node types (no data loss) but does not run them', () => {
    const g = graphOf([['n', 'logic.number'], ['m', 'logic.math']], ['n.value -> m.a']);
    g.nodes.push({ ...createNode(library, 'logic.number', 'x'), type: 'effects.future' });
    g.edges.push(connect('ex', 'x', 'value', 'm', 'b'));
    const r = compileGraph(g, library);
    expect(codes(r.diagnostics)).toEqual(expect.arrayContaining(['MISSING_NODE_TYPE', 'MISSING_TYPE_EDGE']));
    expect(r.nodes.get('x')?.active).toBe(false);
    expect(r.nodes.get('m')?.active).toBe(true);
  });

  it('refuses to run nodes saved by a newer version', () => {
    const g = graphOf([['n', 'logic.number']]);
    (g.nodes[0] as { typeVersion: number }).typeVersion = 5;
    const r = compileGraph(g, library);
    expect(codes(r.diagnostics)).toContain('FUTURE_NODE_VERSION');
    expect(r.nodes.get('n')?.active).toBe(false);
  });

  it('uses param-typed ports: Blend accepts a vec3 only in Vector 3 mode', () => {
    const g = graphOf([['v', 'logic.vector'], ['b', 'logic.blend', { valueType: 'float' }]], ['v.value -> b.a']);
    expect(compileGraph(g, library).rejected.map((x) => x.code)).toEqual(['TYPE_MISMATCH']);
    (g.nodes[1] as { params: Record<string, unknown> }).params.valueType = 'vec3';
    expect(compileGraph(g, library).rejected).toEqual([]);
  });

  it('hidden ports are not connectable (Split Vector size 2 has no z)', () => {
    const g = graphOf([['m', 'input.mousePosition'], ['s', 'logic.splitVector', { size: 2 }], ['c', 'logic.clamp']], [
      'm.position -> s.vector',
      's.z -> c.value',
    ]);
    expect(compileGraph(g, library).rejected.map((x) => x.code)).toEqual(['UNKNOWN_PORT']);
  });

  it('pruneIncompatibleEdges removes only edges broken by settings', () => {
    const g = graphOf(
      [['v', 'logic.vector'], ['n', 'logic.number'], ['b', 'logic.blend', { valueType: 'float' }]],
      ['v.value -> b.a', 'n.value -> b.factor'],
    );
    const { graph, removed } = pruneIncompatibleEdges(g, library);
    expect(removed.map((e) => e.id)).toEqual(['e1']);
    expect(graph.edges.map((e) => e.id)).toEqual(['e2']);
    expect(g.edges).toHaveLength(2);
  });
});
