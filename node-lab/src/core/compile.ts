/**
 * Graph validation + evaluation plan (NODE_SYSTEM §7, TD-004 rules 1–2).
 *
 * Problems are reported as diagnostics, never thrown. Invalid connections are
 * left in the stored graph (no silent data loss) but excluded from the plan.
 * Nodes that cannot run (unknown type, missing required input, part of a
 * cycle) are inactive: they emit zero values and say why.
 */
import { validateParams } from './params.ts';
import { canConnect, resolveInputs, resolveOutputs } from './ports.ts';
import type { ResolvedPort } from './ports.ts';
import type { NodeRegistry } from './registry.ts';
import type { Graph, GraphEdge } from './serialization.ts';
import type { AnyNodeDefinition, Diagnostic, ParamValues, PortType, Value } from './types.ts';
import { zeroOf } from './values.ts';

export interface IncomingEdge {
  readonly edge: GraphEdge;
  readonly fromType: PortType;
  readonly toType: PortType;
}

export interface CompiledNode {
  readonly id: string;
  readonly type: string;
  readonly def: AnyNodeDefinition | undefined;
  readonly params: ParamValues;
  readonly inputs: readonly ResolvedPort[];
  readonly outputs: readonly ResolvedPort[];
  readonly incoming: ReadonlyMap<string, IncomingEdge>;
  readonly zeroOutputs: Readonly<Record<string, Value>>;
  active: boolean;
}

export type RejectionCode =
  | 'DUPLICATE_EDGE_ID'
  | 'DANGLING_EDGE'
  | 'MISSING_TYPE_EDGE'
  | 'SELF_LOOP'
  | 'UNKNOWN_PORT'
  | 'TYPE_MISMATCH'
  | 'FAN_IN'
  | 'DUPLICATE_EDGE'
  | 'CYCLE';

export interface CompiledGraph {
  readonly nodes: ReadonlyMap<string, CompiledNode>;
  /** Deterministic topological order (ties broken by node id — TD-004 rule 2). */
  readonly order: readonly string[];
  readonly validEdges: readonly GraphEdge[];
  readonly rejected: readonly { edge: GraphEdge; code: RejectionCode }[];
  readonly diagnostics: readonly Diagnostic[];
}

const byId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Kahn's algorithm with a sorted ready list. Returns order + nodes left over. */
function kahn(ids: readonly string[], edges: readonly GraphEdge[]): { order: string[]; rest: string[] } {
  const indeg = new Map(ids.map((id) => [id, 0]));
  const out = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const e of edges) {
    indeg.set(e.target, (indeg.get(e.target) ?? 0) + 1);
    out.get(e.source)?.push(e.target);
  }
  const ready = ids.filter((id) => indeg.get(id) === 0).sort(byId);
  const order: string[] = [];
  while (ready.length > 0) {
    const id = ready.shift() as string;
    order.push(id);
    for (const t of out.get(id) ?? []) {
      const d = (indeg.get(t) ?? 0) - 1;
      indeg.set(t, d);
      if (d === 0) {
        const at = ready.findIndex((r) => byId(t, r) < 0);
        if (at === -1) ready.push(t);
        else ready.splice(at, 0, t);
      }
    }
  }
  const done = new Set(order);
  return { order, rest: ids.filter((id) => !done.has(id)) };
}

/** Nodes that lie on a cycle (Tarjan SCCs with more than one member). */
function nodesOnCycles(ids: readonly string[], edges: readonly GraphEdge[]): Set<string> {
  const adj = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const e of edges) adj.get(e.source)?.push(e.target);
  let index = 0;
  const idx = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const result = new Set<string>();
  const visit = (v: string): void => {
    idx.set(v, index);
    low.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);
    for (const w of adj.get(v) ?? []) {
      if (!idx.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v) as number, low.get(w) as number));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v) as number, idx.get(w) as number));
      }
    }
    if (low.get(v) === idx.get(v)) {
      const scc: string[] = [];
      let w: string;
      do {
        w = stack.pop() as string;
        onStack.delete(w);
        scc.push(w);
      } while (w !== v);
      if (scc.length > 1) scc.forEach((s) => result.add(s));
    }
  };
  for (const id of ids) if (!idx.has(id)) visit(id);
  return result;
}

export function compileGraph(graph: Graph, registry: NodeRegistry): CompiledGraph {
  const diagnostics: Diagnostic[] = [];
  const nodes = new Map<string, CompiledNode>();
  const incoming = new Map<string, Map<string, IncomingEdge>>();

  for (const n of graph.nodes) {
    const def = registry.get(n.type);
    const map = new Map<string, IncomingEdge>();
    incoming.set(n.id, map);
    if (!def) {
      diagnostics.push({
        severity: 'error',
        code: 'MISSING_NODE_TYPE',
        message: `Node type “${n.type}” is not available. The node is kept but does not run.`,
        nodeId: n.id,
      });
      nodes.set(n.id, {
        id: n.id, type: n.type, def: undefined, params: {}, inputs: [], outputs: [],
        incoming: map, zeroOutputs: {}, active: false,
      });
      continue;
    }
    let active = true;
    if (n.typeVersion > def.typeVersion) {
      active = false;
      diagnostics.push({
        severity: 'error',
        code: 'FUTURE_NODE_VERSION',
        message: `“${def.label}” was saved by a newer version (v${n.typeVersion}; this library has v${def.typeVersion}). It does not run.`,
        nodeId: n.id,
      });
    }
    const { params, diagnostics: pd } = validateParams(def, n.params);
    pd.forEach((d) => diagnostics.push({ ...d, nodeId: n.id }));
    const outputs = resolveOutputs(def.outputs, params);
    nodes.set(n.id, {
      id: n.id,
      type: n.type,
      def,
      params,
      inputs: resolveInputs(def.inputs, params),
      outputs,
      incoming: map,
      zeroOutputs: Object.fromEntries(outputs.map((o) => [o.id, zeroOf(o.type)])),
      active,
    });
  }

  const rejected: { edge: GraphEdge; code: RejectionCode }[] = [];
  const reject = (edge: GraphEdge, code: RejectionCode, message: string, severity: Diagnostic['severity'] = 'error') => {
    rejected.push({ edge, code });
    diagnostics.push({ severity, code, message, edgeId: edge.id, nodeId: edge.target });
  };

  const seenEdgeIds = new Set<string>();
  const seenPairs = new Set<string>();
  let valid: GraphEdge[] = [];
  for (const e of graph.edges) {
    const src = nodes.get(e.source);
    const dst = nodes.get(e.target);
    if (seenEdgeIds.has(e.id)) {
      reject(e, 'DUPLICATE_EDGE_ID', `Connection id “${e.id}” is used twice.`);
      continue;
    }
    seenEdgeIds.add(e.id);
    if (!src || !dst) {
      reject(e, 'DANGLING_EDGE', `Connection “${e.id}” points to a node that does not exist.`);
      continue;
    }
    if (!src.def || !dst.def) {
      reject(e, 'MISSING_TYPE_EDGE', `Connection “${e.id}” is ignored because one of its nodes is unavailable.`, 'warning');
      continue;
    }
    if (e.source === e.target) {
      reject(e, 'SELF_LOOP', `“${dst.def.label}” can't be connected to itself.`);
      continue;
    }
    const out = src.outputs.find((p) => p.id === e.sourcePort);
    const inp = dst.inputs.find((p) => p.id === e.targetPort);
    if (!out || !inp) {
      const which = !out ? `output “${e.sourcePort}” on “${src.def.label}”` : `input “${e.targetPort}” on “${dst.def.label}”`;
      reject(e, 'UNKNOWN_PORT', `Connection “${e.id}” uses ${which}, which does not exist with the current settings.`);
      continue;
    }
    const check = canConnect(out.type, inp.type, inp.acceptsBroadcast);
    if (!check.ok) {
      reject(e, 'TYPE_MISMATCH', `${src.def.label} → ${dst.def.label} (${inp.label}): ${check.reason ?? 'incompatible types.'}`);
      continue;
    }
    const pair = `${e.source}\u0000${e.sourcePort}\u0000${e.target}\u0000${e.targetPort}`;
    if (seenPairs.has(pair)) {
      reject(e, 'DUPLICATE_EDGE', `Connection “${e.id}” duplicates an existing connection.`);
      continue;
    }
    seenPairs.add(pair);
    const map = incoming.get(e.target) as Map<string, IncomingEdge>;
    if (map.has(e.targetPort)) {
      reject(
        e,
        'FAN_IN',
        `“${inp.label}” on “${dst.def.label}” already has a connection. One input accepts one connection — use Blend or Switch to combine.`,
      );
      continue;
    }
    map.set(e.targetPort, { edge: e, fromType: out.type, toType: inp.type });
    valid.push(e);
  }

  // Cycles (unsupported in v1, §3): nodes on a cycle are inactive and their incoming edges dropped.
  const ids = graph.nodes.map((n) => n.id);
  let { order, rest } = kahn(ids, valid);
  if (rest.length > 0) {
    const cyclic = nodesOnCycles(rest, valid.filter((e) => rest.includes(e.source) && rest.includes(e.target)));
    const keep: GraphEdge[] = [];
    for (const e of valid) {
      if (cyclic.has(e.target)) {
        incoming.get(e.target)?.delete(e.targetPort);
        reject(e, 'CYCLE', `Connection “${e.id}” creates a loop. Feedback loops are not supported.`);
      } else keep.push(e);
    }
    valid = keep;
    for (const id of cyclic) {
      const node = nodes.get(id) as CompiledNode;
      node.active = false;
      diagnostics.push({
        severity: 'error',
        code: 'CYCLE',
        message: `“${node.def?.label ?? node.type}” is part of a loop and does not run.`,
        nodeId: id,
      });
    }
    ({ order, rest } = kahn(ids, valid));
  }

  // Required inputs.
  for (const node of nodes.values()) {
    if (!node.def) continue;
    for (const p of node.inputs) {
      if (p.required && !node.incoming.has(p.id)) {
        node.active = false;
        diagnostics.push({
          severity: 'error',
          code: 'REQUIRED_INPUT',
          message: `“${node.def.label}” needs a connection on “${p.label}”.`,
          nodeId: node.id,
          portId: p.id,
        });
      }
    }
  }

  // Tell downstream nodes when a connected source is not running.
  for (const node of nodes.values()) {
    for (const [portId, inc] of node.incoming) {
      const src = nodes.get(inc.edge.source);
      if (src && !src.active && node.def) {
        diagnostics.push({
          severity: 'warning',
          code: 'UPSTREAM_INACTIVE',
          message: `“${node.def.label}” receives a default value on “${portId}” because “${src.def?.label ?? src.type}” is not running.`,
          nodeId: node.id,
          portId,
        });
      }
    }
  }

  return { nodes, order: [...order, ...rest], validEdges: valid, rejected, diagnostics };
}

/**
 * Remove connections that became invalid after a settings change
 * (e.g. Blend `valueType` float → vec3). Pure: returns a new graph and the
 * removed edges so an editor can apply both in one undo step (§11.6).
 */
export function pruneIncompatibleEdges(
  graph: Graph,
  registry: NodeRegistry,
): { graph: Graph; removed: GraphEdge[] } {
  const compiled = compileGraph(graph, registry);
  const drop = new Set(
    compiled.rejected.filter((r) => r.code === 'TYPE_MISMATCH' || r.code === 'UNKNOWN_PORT').map((r) => r.edge.id),
  );
  const removed = graph.edges.filter((e) => drop.has(e.id));
  return { graph: { nodes: graph.nodes, edges: graph.edges.filter((e) => !drop.has(e.id)) }, removed };
}
