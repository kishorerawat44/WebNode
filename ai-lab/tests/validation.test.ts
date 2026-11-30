import { describe, expect, it } from 'vitest';
import { formatErrors, validateGraph, validateResponse } from '../src/validation/validate.ts';
import type { ValidationErrorType } from '../src/validation/validate.ts';
import { resolveLimits } from '../src/security/limits.ts';
import { catalog, validDraft } from './helpers.ts';

const types = (input: unknown): ValidationErrorType[] => validateResponse(input, catalog).errors.map((e) => e.type);

describe('validateResponse — valid graphs', () => {
  it('accepts a valid draft and converts it to a Node Lab graph', () => {
    const r = validateResponse(JSON.stringify(validDraft()), catalog);
    expect(r.errors).toEqual([]);
    expect(r.valid).toBe(true);
    expect(r.graph?.nodes.map((n) => n.category)).toEqual(['input', 'logic', 'logic']);
    expect(r.graph?.nodes.every((n) => n.typeVersion === 1 && n.collapsed === false)).toBe(true);
    expect(r.graph?.nodes.map((n) => n.position.x)).toEqual([0, 260, 520]);
  });

  it('accepts an object as well as a string', () => {
    expect(validateResponse(validDraft(), catalog).valid).toBe(true);
  });

  it('accepts one wrapping code fence, with a warning', () => {
    const r = validateResponse('```json\n' + JSON.stringify(validDraft()) + '\n```', catalog);
    expect(r.valid).toBe(true);
    expect(r.warnings.join(' ')).toMatch(/code fence/);
  });

  it('category / position from the AI are ignored: the catalog decides', () => {
    const d = validDraft() as unknown as { graph: { nodes: Record<string, unknown>[] } };
    (d.graph.nodes[0] as Record<string, unknown>).category = 'effects';
    const r = validateResponse(d, catalog);
    expect(r.valid).toBe(true);
    expect(r.graph?.nodes[0]?.category).toBe('input');
  });
});

describe('validateResponse — malformed input', () => {
  it('MALFORMED_JSON for broken JSON', () => {
    expect(types('{"version": 1, "graph": {')).toEqual(['MALFORMED_JSON']);
  });
  it('MALFORMED_JSON for prose around JSON', () => {
    const r = validateResponse(`Here you go: ${JSON.stringify(validDraft())} enjoy`, catalog);
    expect(r.errors[0]?.type).toBe('MALFORMED_JSON');
    expect(r.errors[0]?.message).toMatch(/outside the JSON object/);
  });
  it('MALFORMED_JSON for an empty answer and for arrays', () => {
    expect(types('')).toEqual(['MALFORMED_JSON']);
    expect(types('[1,2]')).toEqual(['MALFORMED_JSON']);
  });
  it('LIMIT_EXCEEDED for oversized responses', () => {
    const r = validateResponse('{' + ' '.repeat(70_000) + '}', catalog);
    expect(r.errors[0]?.type).toBe('LIMIT_EXCEEDED');
  });
  it('INVALID_SCHEMA for missing graph / version / bad arrays / unknown fields', () => {
    expect(types({ version: 1 })).toContain('INVALID_SCHEMA');
    const noVersion = validDraft() as Partial<ReturnType<typeof validDraft>>;
    delete noVersion.version;
    expect(types(noVersion)).toContain('INVALID_SCHEMA');
    expect(types({ version: 1, graph: { nodes: {}, edges: [] } })).toContain('INVALID_SCHEMA');
    expect(types({ ...validDraft(), code: 'x' })).toContain('INVALID_SCHEMA');
    const extraNodeField = validDraft();
    (extraNodeField.graph.nodes[0] as Record<string, unknown>).script = 'x';
    expect(types(extraNodeField)).toContain('INVALID_SCHEMA');
  });
  it('UNSUPPORTED_VERSION for unknown graph versions', () => {
    expect(types({ ...validDraft(), version: 2 })).toEqual(['UNSUPPORTED_VERSION']);
    expect(types({ ...validDraft(), version: '1' })).toEqual(['UNSUPPORTED_VERSION']);
  });
  it('EMPTY_GRAPH when there are no nodes', () => {
    expect(types({ version: 1, graph: { nodes: [], edges: [] }, outputs: [] })).toContain('EMPTY_GRAPH');
  });
  it('UNSUPPORTED_REQUEST is not valid and carries the explanation', () => {
    const r = validateResponse({ version: 1, unsupported: true, explanation: 'No particle nodes.' }, catalog);
    expect(r.valid).toBe(false);
    expect(r.unsupported?.explanation).toBe('No particle nodes.');
    expect(r.errors[0]?.type).toBe('UNSUPPORTED_REQUEST');
  });
});

describe('validateResponse — nodes and ids', () => {
  it('UNKNOWN_NODE_TYPE with real suggestions', () => {
    const d = validDraft();
    (d.graph.nodes[1] as { type: string }).type = 'logic.clampValue';
    const r = validateResponse(d, catalog);
    const err = r.errors.find((e) => e.type === 'UNKNOWN_NODE_TYPE');
    expect(err?.nodeId).toBe('clamp');
    expect(err?.hint).toMatch(/logic\.clamp/);
    expect(r.valid).toBe(false);
  });
  it('DUPLICATE_NODE_ID', () => {
    const d = validDraft();
    (d.graph.nodes[1] as { id: string }).id = 'scroll';
    expect(types(d)).toContain('DUPLICATE_NODE_ID');
  });
  it('INVALID_ID for empty, non-string or path-like ids', () => {
    for (const id of ['', 7, 'a/b', 'a b', '1abc', 'x'.repeat(65)]) {
      const d = validDraft() as unknown as { graph: { nodes: { id: unknown }[] } };
      (d.graph.nodes[0] as { id: unknown }).id = id;
      expect(types(d)).toContain('INVALID_ID');
    }
    // path traversal is already stopped by the security scan
    const d = validDraft();
    (d.graph.nodes[0] as { id: string }).id = '../x';
    expect(types(d)).toContain('UNSAFE_CONTENT');
  });
  it('DUPLICATE_EDGE_ID', () => {
    const d = validDraft();
    (d.graph.edges[1] as { id: string }).id = 'e1';
    expect(types(d)).toContain('DUPLICATE_EDGE_ID');
  });
});

describe('validateResponse — params', () => {
  it('INVALID_PARAM for out-of-range, wrong type or bad option values', () => {
    const cases: [number, string, unknown][] = [
      [2, 'interpolation', 'cubic'],
      [2, 'clamp', 'yes'],
      [0, 'scope', 'element'],
    ];
    for (const [i, key, value] of cases) {
      const d = validDraft();
      (d.graph.nodes[i] as { params: Record<string, unknown> }).params[key] = value;
      const r = validateResponse(d, catalog);
      expect(r.errors.some((e) => e.type === 'INVALID_PARAM' && e.param === key)).toBe(true);
    }
    const smooth = {
      version: 1,
      graph: { nodes: [{ id: 'n', type: 'logic.number', params: {} }, { id: 's', type: 'logic.smooth', params: { halfLife: 50 } }], edges: [{ id: 'e1', source: 'n', sourcePort: 'value', target: 's', targetPort: 'target' }] },
      outputs: [{ nodeId: 's', port: 'value', label: 'v' }],
    };
    const r = validateResponse(smooth, catalog);
    expect(r.errors.find((e) => e.type === 'INVALID_PARAM')?.hint).toMatch(/0\.001\.\.10/);
  });
  it('INVALID_PARAM for non-finite or object values', () => {
    const d = validDraft();
    (d.graph.nodes[1] as { params: Record<string, unknown> }).params.min = { nested: 1 };
    expect(types(d)).toContain('INVALID_PARAM');
  });
  it('UNKNOWN_PARAM lists the valid settings', () => {
    const d = validDraft();
    (d.graph.nodes[2] as { params: Record<string, unknown> }).params.speed = 2;
    const err = validateResponse(d, catalog).errors.find((e) => e.type === 'UNKNOWN_PARAM');
    expect(err?.param).toBe('speed');
    expect(err?.hint).toMatch(/fromMin/);
  });
  it('MISSING_REQUIRED_PARAM when a type-selecting setting is omitted on a connected port', () => {
    const d = {
      version: 1,
      graph: {
        nodes: [
          { id: 'a', type: 'logic.color', params: { color: '#ff0000' } },
          { id: 'b', type: 'logic.color', params: { color: '#0000ff' } },
          { id: 'mix', type: 'logic.blend', params: {} },
        ],
        edges: [
          { id: 'e1', source: 'a', sourcePort: 'color', target: 'mix', targetPort: 'a' },
          { id: 'e2', source: 'b', sourcePort: 'color', target: 'mix', targetPort: 'b' },
        ],
      },
      outputs: [{ nodeId: 'mix', port: 'result', label: 'color' }],
    };
    const t = types(d);
    expect(t).toContain('MISSING_REQUIRED_PARAM');
    expect(t).toContain('TYPE_MISMATCH'); // default valueType float ≠ vec4
  });
});

describe('validateResponse — connections (Node Lab rules)', () => {
  it('UNKNOWN_PORT names the valid ports', () => {
    const d = validDraft();
    (d.graph.edges[0] as { targetPort: string }).targetPort = 'input';
    const r = validateResponse(d, catalog);
    const err = r.errors.find((e) => e.type === 'UNKNOWN_PORT');
    expect(err?.edgeId).toBe('e1');
    expect(err?.hint).toMatch(/value \(float\)/);
    expect(r.errors.map((e) => e.type)).toContain('MISSING_REQUIRED_INPUT');
  });
  it('UNKNOWN_PORT for an output port and for ports hidden by settings', () => {
    const d = validDraft();
    (d.graph.edges[0] as { sourcePort: string }).sourcePort = 'value';
    expect(types(d)).toContain('UNKNOWN_PORT');
    const hidden = {
      version: 1,
      graph: {
        nodes: [{ id: 'm', type: 'input.mousePosition', params: {} }, { id: 's', type: 'logic.splitVector', params: { size: 2 } }],
        edges: [
          { id: 'e1', source: 'm', sourcePort: 'position', target: 's', targetPort: 'vector' },
        ],
      },
      outputs: [{ nodeId: 's', port: 'z', label: 'z' }],
    };
    expect(types(hidden)).toContain('INVALID_OUTPUT');
  });
  it('TYPE_MISMATCH: Vector → Boolean is rejected with the Node Lab reason', () => {
    const d = {
      version: 1,
      graph: {
        nodes: [{ id: 'm', type: 'input.mousePosition', params: {} }, { id: 'n', type: 'logic.not', params: {} }],
        edges: [{ id: 'e1', source: 'm', sourcePort: 'position', target: 'n', targetPort: 'value' }],
      },
      outputs: [{ nodeId: 'n', port: 'result', label: 'r' }],
    };
    const err = validateResponse(d, catalog).errors.find((e) => e.type === 'TYPE_MISMATCH');
    expect(err?.edgeId).toBe('e1');
    expect(err?.message).toMatch(/vec2 to bool/);
  });
  it('TYPE_MISMATCH: float → bool needs Compare', () => {
    const d = {
      version: 1,
      graph: {
        nodes: [{ id: 's', type: 'input.scrollProgress', params: {} }, { id: 't', type: 'logic.trigger', params: {} }],
        edges: [{ id: 'e1', source: 's', sourcePort: 'progress', target: 't', targetPort: 'condition' }],
      },
      outputs: [{ nodeId: 't', port: 'fired', label: 'f' }],
    };
    expect(validateResponse(d, catalog).errors.find((e) => e.type === 'TYPE_MISMATCH')?.message).toMatch(/Compare/);
  });
  it('allowed conversions pass (bool → float)', () => {
    const d = {
      version: 1,
      graph: {
        nodes: [{ id: 'k', type: 'input.keyboard', params: { key: 'Space' } }, { id: 's', type: 'logic.smooth', params: {} }],
        edges: [{ id: 'e1', source: 'k', sourcePort: 'pressed', target: 's', targetPort: 'target' }],
      },
      outputs: [{ nodeId: 's', port: 'value', label: 'v' }],
    };
    expect(validateResponse(d, catalog).errors).toEqual([]);
  });
  it('MISSING_NODE for connections to nodes that do not exist', () => {
    const d = validDraft();
    (d.graph.edges[1] as { target: string }).target = 'ghost';
    const r = validateResponse(d, catalog);
    expect(r.errors.find((e) => e.type === 'MISSING_NODE')?.message).toMatch(/ghost/);
  });
  it('MISSING_REQUIRED_INPUT when a required input is unconnected', () => {
    const d = validDraft();
    d.graph.edges.pop();
    const r = validateResponse(d, catalog);
    expect(r.errors.find((e) => e.type === 'MISSING_REQUIRED_INPUT')).toMatchObject({ nodeId: 'map', port: 'value' });
  });
  it('CYCLE for loops and self-connections', () => {
    const loop = {
      version: 1,
      graph: {
        nodes: [{ id: 'a', type: 'logic.smooth', params: {} }, { id: 'b', type: 'logic.smooth', params: {} }],
        edges: [
          { id: 'e1', source: 'a', sourcePort: 'value', target: 'b', targetPort: 'target' },
          { id: 'e2', source: 'b', sourcePort: 'value', target: 'a', targetPort: 'target' },
        ],
      },
      outputs: [{ nodeId: 'b', port: 'value', label: 'v' }],
    };
    expect(types(loop)).toContain('CYCLE');
    const self = {
      version: 1,
      graph: { nodes: [{ id: 'a', type: 'logic.math', params: {} }], edges: [{ id: 'e1', source: 'a', sourcePort: 'result', target: 'a', targetPort: 'a' }] },
      outputs: [{ nodeId: 'a', port: 'result', label: 'v' }],
    };
    expect(types(self)).toContain('CYCLE');
  });
  it('INVALID_CONNECTION for two connections into one input and duplicates', () => {
    const d = validDraft();
    d.graph.edges.push({ id: 'e3', source: 'scroll', sourcePort: 'progress', target: 'map', targetPort: 'value' });
    expect(types(d)).toContain('INVALID_CONNECTION');
    const dup = validDraft();
    dup.graph.edges.push({ ...(dup.graph.edges[0] as (typeof dup.graph.edges)[number]), id: 'e3' });
    expect(types(dup)).toContain('INVALID_CONNECTION');
  });
});

describe('validateResponse — graph quality', () => {
  it('NO_OUTPUT and INVALID_OUTPUT', () => {
    const d = validDraft();
    d.outputs = [];
    expect(types(d)).toContain('NO_OUTPUT');
    const bad = validDraft();
    bad.outputs = [{ nodeId: 'nope', port: 'result', label: 'x' }];
    expect(types(bad)).toContain('INVALID_OUTPUT');
  });
  it('UNUSED_NODE for disconnected nodes', () => {
    const d = validDraft();
    d.graph.nodes.push({ id: 'extra', type: 'logic.number', params: { value: 3 } });
    expect(validateResponse(d, catalog).errors.find((e) => e.type === 'UNUSED_NODE')?.nodeId).toBe('extra');
  });
  it('DEAD_END for values nobody uses', () => {
    const d = validDraft();
    d.graph.nodes.push({ id: 'dead', type: 'logic.smooth', params: {} });
    d.graph.edges.push({ id: 'e3', source: 'scroll', sourcePort: 'progress', target: 'dead', targetPort: 'target' });
    expect(validateResponse(d, catalog).errors.find((e) => e.type === 'DEAD_END')?.nodeId).toBe('dead');
  });
  it('a single source node listed as output is valid', () => {
    const d = { version: 1, graph: { nodes: [{ id: 't', type: 'input.time', params: {} }], edges: [] }, outputs: [{ nodeId: 't', port: 'seconds', label: 's' }] };
    expect(validateResponse(d, catalog).valid).toBe(true);
  });
});

describe('validateResponse — security and limits', () => {
  it('UNSAFE_CONTENT for scripts, code and paths in graph data', () => {
    for (const bad of ['<script>alert(1)</script>', 'javascript:alert(1)', '() => 1', 'require("fs")', 'process.exit', '../../etc/passwd', 'rm -rf /', '${x}']) {
      const d = validDraft();
      (d.graph.nodes[0] as { params: Record<string, unknown> }).params.scope = bad;
      expect(types(d)).toContain('UNSAFE_CONTENT');
    }
  });
  it('UNSAFE_CONTENT for __proto__ keys and markup in the explanation', () => {
    const d = JSON.stringify(validDraft()).replace('"scope":"page"', '"__proto__":{"polluted":true},"scope":"page"');
    expect(types(d)).toContain('UNSAFE_CONTENT');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(types({ ...validDraft(), explanation: 'see <img src=x onerror=alert(1)>' })).toContain('UNSAFE_CONTENT');
    expect(types({ ...validDraft(), explanation: 'A plain function of scroll: `progress` drives opacity.' })).toEqual([]);
  });
  it('LIMIT_EXCEEDED for node, edge and depth limits', () => {
    const many = validDraft();
    for (let i = 0; i < 45; i++) many.graph.nodes.push({ id: `n${i}`, type: 'logic.number', params: {} });
    expect(types(many)).toContain('LIMIT_EXCEEDED');
    const deep = {
      version: 1,
      graph: {
        nodes: Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, type: i === 0 ? 'logic.number' : 'logic.smooth', params: {} })),
        edges: Array.from({ length: 5 }, (_, i) => ({ id: `e${i}`, source: `s${i}`, sourcePort: 'value', target: `s${i + 1}`, targetPort: 'target' })),
      },
      outputs: [{ nodeId: 's5', port: 'value', label: 'v' }],
    };
    expect(validateResponse(deep, catalog).valid).toBe(true);
    expect(validateResponse(deep, catalog, resolveLimits({ maxDepth: 4 })).errors.map((e) => e.type)).toContain('LIMIT_EXCEEDED');
  });
  it('rejects over-long strings', () => {
    const d = validDraft();
    (d.graph.nodes[0] as { type: string }).type = 'x'.repeat(500);
    expect(types(d)).toContain('INVALID_SCHEMA');
  });
});

describe('helpers', () => {
  it('validateGraph re-validates a Node Lab graph', () => {
    const r = validateResponse(validDraft(), catalog);
    const again = validateGraph(r.graph!, r.draft!.outputs, catalog);
    expect(again.valid).toBe(true);
  });
  it('formatErrors produces one numbered line per error with fix hints', () => {
    const d = validDraft();
    (d.graph.edges[0] as { targetPort: string }).targetPort = 'input';
    const text = formatErrors(validateResponse(d, catalog).errors);
    expect(text).toMatch(/^1\. \[UNKNOWN_PORT\]/);
    expect(text).toMatch(/Fix:/);
  });
  it('collects several independent errors in one pass (for repair)', () => {
    const d = validDraft();
    (d.graph.nodes[2] as { params: Record<string, unknown> }).params.interpolation = 'cubic';
    (d.graph.edges[0] as { targetPort: string }).targetPort = 'input';
    const t = types(d);
    expect(t).toEqual(expect.arrayContaining(['INVALID_PARAM', 'UNKNOWN_PORT', 'MISSING_REQUIRED_INPUT']));
  });
});
