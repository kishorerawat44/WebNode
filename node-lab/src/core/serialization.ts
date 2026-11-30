/**
 * Graph serialization.
 *
 * The shape mirrors NODEWEB schema v1 `nodeGraph` (`src/core/document/types.ts`:
 * GraphNode / GraphEdge) plus the proposed per-node `typeVersion` (G7, ND-1).
 * A node without `typeVersion` is read as version 1. Unknown node types are
 * preserved untouched (NODE_SYSTEM §11.3 rule 3) — loading never loses data.
 */
import { defaultParams } from './params.ts';
import type { NodeRegistry } from './registry.ts';
import type { Category, Diagnostic, ParamValue } from './types.ts';
import { CATEGORIES } from './types.ts';

export interface GraphNode {
  id: string;
  type: string;
  typeVersion: number;
  category: Category;
  params: Record<string, unknown>;
  position: { x: number; y: number };
  collapsed: boolean;
}

export interface GraphEdge {
  id: string;
  source: string;
  sourcePort: string;
  target: string;
  targetPort: string;
}

export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export class GraphFormatError extends Error {
  readonly problems: readonly string[];
  constructor(problems: readonly string[]) {
    super(`The graph data is not valid:\n- ${problems.join('\n- ')}`);
    this.name = 'GraphFormatError';
    this.problems = problems;
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Create a node with default settings and inline values. */
export function createNode(
  registry: NodeRegistry,
  type: string,
  id: string,
  params: Record<string, ParamValue> = {},
  position = { x: 0, y: 0 },
): GraphNode {
  const def = registry.get(type);
  if (!def) throw new Error(`Unknown node type “${type}”.`);
  return {
    id,
    type,
    typeVersion: def.typeVersion,
    category: def.category,
    params: { ...defaultParams(def), ...params },
    position: { ...position },
    collapsed: false,
  };
}

export function connect(
  id: string,
  source: string,
  sourcePort: string,
  target: string,
  targetPort: string,
): GraphEdge {
  return { id, source, sourcePort, target, targetPort };
}

export function serializeGraph(graph: Graph): string {
  return JSON.stringify(
    {
      nodes: graph.nodes.map((n) => ({
        id: n.id,
        type: n.type,
        typeVersion: n.typeVersion,
        category: n.category,
        params: n.params,
        position: { x: n.position.x, y: n.position.y },
        collapsed: n.collapsed,
      })),
      edges: graph.edges.map((e) => ({
        id: e.id,
        source: e.source,
        sourcePort: e.sourcePort,
        target: e.target,
        targetPort: e.targetPort,
      })),
    },
    null,
    2,
  );
}

export interface ParsedGraph {
  readonly graph: Graph;
  readonly diagnostics: Diagnostic[];
}

/**
 * Parse and migrate a graph. Throws `GraphFormatError` only for structurally
 * broken data; semantic problems (unknown types, bad edges) are reported as
 * diagnostics by `compileGraph`.
 */
export function parseGraph(input: string | unknown, registry: NodeRegistry): ParsedGraph {
  let raw: unknown = input;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch (err) {
      throw new GraphFormatError([`not valid JSON (${(err as Error).message})`]);
    }
  }
  const problems: string[] = [];
  if (!isRecord(raw)) throw new GraphFormatError(['graph must be an object with “nodes” and “edges”']);
  if (!Array.isArray(raw.nodes)) problems.push('“nodes” must be an array');
  if (!Array.isArray(raw.edges)) problems.push('“edges” must be an array');
  if (problems.length) throw new GraphFormatError(problems);

  const diagnostics: Diagnostic[] = [];
  const nodes: GraphNode[] = [];
  const ids = new Set<string>();
  (raw.nodes as unknown[]).forEach((n, i) => {
    const p = `nodes[${i}]`;
    if (!isRecord(n)) return void problems.push(`${p} must be an object`);
    if (typeof n.id !== 'string' || n.id === '') problems.push(`${p}.id must be a non-empty string`);
    else if (ids.has(n.id)) problems.push(`${p}.id “${n.id}” is a duplicate`);
    else ids.add(n.id);
    if (typeof n.type !== 'string' || n.type === '') problems.push(`${p}.type must be a non-empty string`);
    if (typeof n.category !== 'string' || !CATEGORIES.includes(n.category as Category)) {
      problems.push(`${p}.category must be one of ${CATEGORIES.join(', ')}`);
    }
    if (n.typeVersion !== undefined && (!Number.isInteger(n.typeVersion) || (n.typeVersion as number) < 1)) {
      problems.push(`${p}.typeVersion must be an integer ≥ 1`);
    }
    if (n.params !== undefined && !isRecord(n.params)) problems.push(`${p}.params must be an object`);
    const pos = n.position;
    if (!isRecord(pos) || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) {
      problems.push(`${p}.position must be {x, y} with finite numbers`);
    }
    if (typeof n.collapsed !== 'boolean') problems.push(`${p}.collapsed must be a boolean`);
    if (problems.length) return;

    const node: GraphNode = {
      id: n.id as string,
      type: n.type as string,
      typeVersion: (n.typeVersion as number | undefined) ?? 1,
      category: n.category as Category,
      params: { ...((n.params as Record<string, unknown> | undefined) ?? {}) },
      position: { x: (pos as { x: number }).x, y: (pos as { y: number }).y },
      collapsed: n.collapsed as boolean,
    };

    const def = registry.get(node.type);
    if (def && node.typeVersion < def.typeVersion) {
      if (def.migrate) {
        node.params = def.migrate(node.typeVersion, node.params);
        diagnostics.push({
          severity: 'info',
          code: 'NODE_MIGRATED',
          message: `“${def.label}” was upgraded from version ${node.typeVersion} to ${def.typeVersion}.`,
          nodeId: node.id,
        });
        node.typeVersion = def.typeVersion;
      }
    }
    nodes.push(node);
  });

  const edges: GraphEdge[] = [];
  (raw.edges as unknown[]).forEach((e, i) => {
    const p = `edges[${i}]`;
    if (!isRecord(e)) return void problems.push(`${p} must be an object`);
    for (const key of ['id', 'source', 'sourcePort', 'target', 'targetPort'] as const) {
      if (typeof e[key] !== 'string' || e[key] === '') problems.push(`${p}.${key} must be a non-empty string`);
    }
    if (problems.length) return;
    edges.push({
      id: e.id as string,
      source: e.source as string,
      sourcePort: e.sourcePort as string,
      target: e.target as string,
      targetPort: e.targetPort as string,
    });
  });

  if (problems.length) throw new GraphFormatError(problems);
  return { graph: { nodes, edges }, diagnostics };
}
