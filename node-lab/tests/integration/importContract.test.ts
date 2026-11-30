import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  IMPORT_CONTRACT_VERSION,
  REQUIRED_FEATURES,
  applyImport,
  planImport,
  portTypesUsed,
  signatureOf,
  toAppNodeGraph,
} from '../../integration/import-contract.ts';
import type { HostNodeInfo, HostRegistry } from '../../integration/import-contract.ts';
import { checkCompatibility, interfaceKeys, readAppProfile } from '../../integration/compatibility-check.ts';
import { ALL_NODES } from '../../src/nodes/index.ts';
import { CATEGORIES, NODE_KINDS, PORT_TYPES, defineNode } from '../../src/core/types.ts';
import type { AnyNodeDefinition, PortType } from '../../src/core/types.ts';
import { EXAMPLES } from '../../src/examples/index.ts';
import { library } from '../helpers.ts';

/** In-memory stand-in for the future NODEWEB registry (Phase 6). */
function mockHost(overrides: Partial<Omit<HostRegistry, 'get' | 'register'>> = {}, existing: HostNodeInfo[] = []) {
  const nodes = new Map(existing.map((n) => [n.type, n]));
  const registered: string[] = [];
  const host: HostRegistry = {
    contractVersion: IMPORT_CONTRACT_VERSION,
    categories: [...CATEGORIES],
    portTypes: [...PORT_TYPES],
    kinds: [...NODE_KINDS],
    features: Object.keys(REQUIRED_FEATURES),
    ...overrides,
    get: (type) => nodes.get(type),
    register: (def) => {
      nodes.set(def.type, { type: def.type, typeVersion: def.typeVersion, signature: signatureOf(def) });
      registered.push(def.type);
    },
  };
  return { host, registered, nodes };
}

const byType = (t: string): AnyNodeDefinition => ALL_NODES.find((d) => d.type === t) as AnyNodeDefinition;

describe('import contract against a mock registry', () => {
  it('imports every lab node into an empty, capable host', () => {
    const { host, registered } = mockHost();
    const plan = planImport(ALL_NODES, host);
    expect(plan.ok).toBe(true);
    expect(plan.actions.every((a) => a.kind === 'add')).toBe(true);
    expect(applyImport(plan, ALL_NODES, host).registered).toHaveLength(ALL_NODES.length);
    expect(registered).toEqual(ALL_NODES.map((d) => d.type));
  });

  it('is idempotent: importing twice skips identical nodes', () => {
    const { host } = mockHost();
    applyImport(planImport(ALL_NODES, host), ALL_NODES, host);
    const again = planImport(ALL_NODES, host);
    expect(again.ok).toBe(true);
    expect(again.actions.every((a) => a.kind === 'skip')).toBe(true);
    expect(applyImport(again, ALL_NODES, host)).toEqual({ registered: [], skipped: ALL_NODES.map((d) => d.type) });
  });

  it('detects same-version changes, downgrades and upgrades without migrate()', () => {
    const math = byType('logic.math');
    const { host } = mockHost({}, [
      { type: 'logic.math', typeVersion: 1, signature: 'something else' },
      { type: 'logic.clamp', typeVersion: 3, signature: '' },
    ]);
    const plan = planImport([math, byType('logic.clamp')], host);
    expect(plan.ok).toBe(false);
    expect(plan.actions.map((a) => a.kind)).toEqual(['conflict', 'conflict']);
    expect(JSON.stringify(plan.actions)).toMatch(/Bump typeVersion/);
    expect(JSON.stringify(plan.actions)).toMatch(/Never downgrade/);

    const v2 = { ...math, typeVersion: 2 } as AnyNodeDefinition;
    const noMigrate = planImport([v2], mockHost({}, [{ type: 'logic.math', typeVersion: 1, signature: signatureOf(math) }]).host);
    expect(noMigrate.actions[0]).toMatchObject({ kind: 'conflict', reason: expect.stringMatching(/migrate/) });
    const withMigrate = { ...v2, migrate: (_v: number, p: Readonly<Record<string, unknown>>) => ({ ...p }) } as AnyNodeDefinition;
    const up = planImport([withMigrate], mockHost({}, [{ type: 'logic.math', typeVersion: 1, signature: signatureOf(math) }]).host);
    expect(up.actions[0]).toEqual({ kind: 'upgrade', type: 'logic.math', from: 1, to: 2 });
    expect(up.ok).toBe(true);
  });

  it('rejects nodes whose port types, categories or kinds the host lacks', () => {
    const noBool = mockHost({ portTypes: PORT_TYPES.filter((t) => t !== 'bool') }).host;
    const plan = planImport([byType('logic.and'), byType('logic.math'), byType('logic.switch')], noBool);
    expect(plan.actions.map((a) => a.kind)).toEqual(['reject', 'add', 'reject']); // Switch can be bool via valueType
    const noInput = planImport([byType('input.time')], mockHost({ categories: ['logic'] }).host);
    expect(noInput.actions[0]).toMatchObject({ kind: 'reject', reason: expect.stringMatching(/category/) });
    const noFrame = planImport([byType('logic.smooth')], mockHost({ kinds: ['value'] }).host);
    expect(noFrame.actions[0]).toMatchObject({ kind: 'reject', reason: expect.stringMatching(/kind/) });
  });

  it('blocks the whole import when the host is missing features or speaks another contract', () => {
    const plan = planImport(ALL_NODES, mockHost({ features: [], contractVersion: 0 }).host);
    expect(plan.ok).toBe(false);
    expect(plan.blockers).toHaveLength(1 + Object.keys(REQUIRED_FEATURES).length);
  });

  it('applyImport is all-or-nothing', () => {
    const { host, registered } = mockHost({ portTypes: ['float'] });
    const plan = planImport(ALL_NODES, host);
    expect(() => applyImport(plan, ALL_NODES, host)).toThrow(/Import refused/);
    expect(registered).toEqual([]);
  });

  it('rejects duplicate type ids inside a package', () => {
    const plan = planImport([byType('logic.not'), byType('logic.not')], mockHost().host);
    expect(plan.actions[1]).toMatchObject({ kind: 'reject', reason: 'Duplicate type id in the package.' });
  });

  it('portTypesUsed covers every setting-chosen port type', () => {
    expect([...portTypesUsed(byType('logic.blend'))].sort()).toEqual(['float', 'vec2', 'vec3', 'vec4']);
    expect([...portTypesUsed(byType('logic.switch'))].sort()).toEqual(['bool', 'float', 'vec2', 'vec3', 'vec4']);
    const plain = defineNode({ ...byType('logic.not') });
    expect([...portTypesUsed(plain)].sort()).toEqual(['bool'] satisfies PortType[]);
  });
});

describe('conversion to the NODEWEB schema-v1 nodeGraph', () => {
  it('produces exactly the app GraphNode keys and keeps params and edges', () => {
    const graph = EXAMPLES[0]!.build(library);
    const app = toAppNodeGraph(graph);
    expect(app.versionLoss).toEqual([]);
    for (const n of app.nodes) expect(Object.keys(n).sort()).toEqual(['category', 'collapsed', 'id', 'params', 'position', 'type']);
    expect(app.nodes.map((n) => n.params)).toEqual(graph.nodes.map((n) => n.params));
    expect(app.edges).toEqual(graph.edges);
  });
  it('reports nodes whose version would be lost', () => {
    const graph = EXAMPLES[0]!.build(library);
    graph.nodes[0]!.typeVersion = 2;
    expect(toAppNodeGraph(graph).versionLoss).toEqual([graph.nodes[0]!.id]);
  });
});

describe('compatibility check', () => {
  const appTypes = readFileSync(join(import.meta.dirname, '..', '..', '..', 'src', 'core', 'document', 'types.ts'), 'utf8');

  it('reads the real app schema: categories and GraphNode keys', () => {
    const profile = readAppProfile(appTypes, false);
    expect([...profile.categories].sort()).toEqual([...CATEGORIES].sort());
    expect(profile.graphNodeKeys).toEqual(['id', 'type', 'category', 'params', 'position', 'collapsed']);
  });

  it('the lab is compatible with the current app schema; host blockers are listed', () => {
    const report = checkCompatibility(ALL_NODES, readAppProfile(appTypes, false));
    expect(report.errors).toEqual([]);
    expect(report.hostBlockers.join('\n')).toMatch(/no node registry yet/);
    expect(report.hostBlockers.join('\n')).toMatch(/D7/);
  });

  it('fails on a category mismatch or duplicate ids', () => {
    const profile = { categories: ['logic', 'input'], graphNodeKeys: ['id'], hasRegistry: true };
    const report = checkCompatibility([...ALL_NODES, byType('logic.not')], profile);
    expect(report.errors.join('\n')).toMatch(/Category ids differ/);
    expect(report.errors.join('\n')).toMatch(/Duplicate type id logic.not/);
    expect(report.errors.join('\n')).toMatch(/app GraphNode has/);
  });

  it('interfaceKeys skips nested object members', () => {
    const src = 'export interface X {\n  a: number;\n  b: { c: string; d: { e: 1 } };\n  f?: boolean;\n}';
    expect(interfaceKeys(src, 'X')).toEqual(['a', 'b', 'f']);
    expect(interfaceKeys(src, 'Missing')).toEqual([]);
  });
});
