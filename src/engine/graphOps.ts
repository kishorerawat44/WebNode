/**
 * Graph editing operations on the document's node graph — used by the node
 * editor, the AI apply step and tests. All functions are pure helpers that
 * mutate the draft passed in (call them inside `updateDocument`).
 */
import type { GraphComment, GraphEdge, GraphNode, NodeGraph, Vec2 } from '../core/document/types';
import { createId } from '../core/document/ids';
import { canConnect, createNode, resolveInputs, resolveOutputs, validateParams, type ParamValue } from './lab';
import { nodeRegistry } from './registry';

export function createGraphNode(
  type: string,
  params: Record<string, ParamValue> = {},
  position: Vec2 = { x: 0, y: 0 },
  id = createId('node'),
): GraphNode {
  const node = createNode(nodeRegistry(), type, id, params, position);
  return { ...node, params: { ...node.params }, position: { ...node.position } };
}

/** Resolved (current-param) input and output ports of a document node. */
export function nodePorts(node: GraphNode) {
  const def = nodeRegistry().get(node.type);
  if (!def) return { inputs: [], outputs: [], def: undefined };
  const params = validateParams(def, node.params).params;
  return { inputs: resolveInputs(def.inputs, params), outputs: resolveOutputs(def.outputs, params), def };
}

export type ConnectionProblem =
  | 'missing-node'
  | 'unknown-port'
  | 'self'
  | 'type-mismatch'
  | 'cycle';

export interface ConnectionCheck {
  ok: boolean;
  problem?: ConnectionProblem;
  message?: string;
}

/** True when an edge source → target would close a cycle. */
export function wouldCreateCycle(graph: NodeGraph, source: string, target: string): boolean {
  if (source === target) return true;
  const out = new Map<string, string[]>();
  for (const e of graph.edges) out.set(e.source, [...(out.get(e.source) ?? []), e.target]);
  const stack = [target];
  const seen = new Set<string>();
  while (stack.length) {
    const id = stack.pop() as string;
    if (id === source) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(out.get(id) ?? []));
  }
  return false;
}

/** Validate a prospective connection (typed ports, no self loop, no cycle). */
export function checkConnection(
  graph: NodeGraph,
  source: string,
  sourcePort: string,
  target: string,
  targetPort: string,
): ConnectionCheck {
  const s = graph.nodes.find((n) => n.id === source);
  const t = graph.nodes.find((n) => n.id === target);
  if (!s || !t) return { ok: false, problem: 'missing-node', message: 'Node not found' };
  if (source === target) return { ok: false, problem: 'self', message: 'A node cannot connect to itself' };
  const out = nodePorts(s).outputs.find((p) => p.id === sourcePort);
  const inp = nodePorts(t).inputs.find((p) => p.id === targetPort);
  if (!out || !inp) return { ok: false, problem: 'unknown-port', message: 'Unknown port' };
  const types = canConnect(out.type, inp.type, inp.acceptsBroadcast);
  if (!types.ok) return { ok: false, problem: 'type-mismatch', message: types.reason ?? `${out.type} cannot connect to ${inp.type}` };
  if (wouldCreateCycle(graph, source, target)) return { ok: false, problem: 'cycle', message: 'This connection would create a loop' };
  return { ok: true };
}

/**
 * Connect two ports. An input accepts one connection: an existing edge into
 * the same input is replaced. Returns the new edge, or the problem.
 */
export function connectPorts(
  graph: NodeGraph,
  source: string,
  sourcePort: string,
  target: string,
  targetPort: string,
  id = createId('edge'),
): GraphEdge | ConnectionCheck {
  // Validate against the graph without the edge being replaced.
  const without: NodeGraph = { ...graph, edges: graph.edges.filter((e) => !(e.target === target && e.targetPort === targetPort)) };
  const check = checkConnection(without, source, sourcePort, target, targetPort);
  if (!check.ok) return check;
  graph.edges = without.edges;
  const edge: GraphEdge = { id, source, sourcePort, target, targetPort };
  graph.edges.push(edge);
  return edge;
}

/** Remove nodes (and their edges) and comments by id. */
export function removeGraphItems(graph: NodeGraph, ids: Iterable<string>): void {
  const set = new Set(ids);
  graph.nodes = graph.nodes.filter((n) => !set.has(n.id));
  graph.comments = graph.comments.filter((c) => !set.has(c.id));
  graph.edges = graph.edges.filter((e) => !set.has(e.id) && !set.has(e.source) && !set.has(e.target));
}

/** Drop edges whose ports no longer exist or no longer type-check (after a param change). */
export function pruneInvalidEdges(graph: NodeGraph): void {
  graph.edges = graph.edges.filter((e) => {
    const s = graph.nodes.find((n) => n.id === e.source);
    const t = graph.nodes.find((n) => n.id === e.target);
    if (!s || !t) return true; // dangling edges are reported, not silently dropped
    const out = nodePorts(s).outputs.find((p) => p.id === e.sourcePort);
    const inp = nodePorts(t).inputs.find((p) => p.id === e.targetPort);
    return !!out && !!inp && canConnect(out.type, inp.type, inp.acceptsBroadcast).ok;
  });
}

export interface GraphClipboard {
  nodes: GraphNode[];
  edges: GraphEdge[];
  comments: GraphComment[];
}

/** Copy the selected items, with only the edges between copied nodes. */
export function copyGraphItems(graph: NodeGraph, ids: Iterable<string>): GraphClipboard {
  const set = new Set(ids);
  const nodes = graph.nodes.filter((n) => set.has(n.id));
  const nodeIds = new Set(nodes.map((n) => n.id));
  return structuredClone({
    nodes,
    edges: graph.edges.filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target)),
    comments: graph.comments.filter((c) => set.has(c.id)),
  });
}

/** Paste clipboard items with fresh ids, offset. Returns the new ids. */
export function pasteGraphItems(graph: NodeGraph, clip: GraphClipboard, offset: Vec2 = { x: 40, y: 40 }): string[] {
  const map = new Map<string, string>();
  const created: string[] = [];
  for (const n of clip.nodes) {
    const id = createId('node');
    map.set(n.id, id);
    graph.nodes.push({ ...structuredClone(n), id, position: { x: n.position.x + offset.x, y: n.position.y + offset.y } });
    created.push(id);
  }
  for (const e of clip.edges) {
    const source = map.get(e.source);
    const target = map.get(e.target);
    if (source && target) graph.edges.push({ ...e, id: createId('edge'), source, target });
  }
  for (const c of clip.comments) {
    const id = createId('comment');
    graph.comments.push({ ...structuredClone(c), id, position: { x: c.position.x + offset.x, y: c.position.y + offset.y } });
    created.push(id);
  }
  return created;
}

export function createComment(position: Vec2, text = 'Comment'): GraphComment {
  return { id: createId('comment'), text, position: { ...position }, width: 280, height: 160, color: '#e0a43b' };
}
