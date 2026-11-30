/**
 * AI assistant pipeline on top of the AI Lab:
 *
 *   intent → plan → generate → validate → repair (AI Lab, ≤ 3 rounds)
 *   → app checks (NODEWEB registry + graph controller dry run)
 *   → preview (proposal: nodes, wires, object bindings, simulated values)
 *   → user approval → apply (one undo step; add, or replace only when the
 *     user explicitly chose it — never a silent overwrite)
 *
 * The AI only chooses catalog node types (validated against the live
 * registry), params and wires. Scene object references are never invented:
 * every `object` parameter is bound by the user in the review step.
 */
import type { GraphEdge, GraphNode, NodeGraph, ProjectDocument, Vec2 } from '../core/document/types';
import { createId } from '../core/document/ids';
import { nodeRegistry } from '../engine/registry';
import { GraphController, toLabGraph } from '../engine/graphController';
import { createAppInput } from '../engine/appInput';
import { createGraphNode } from '../engine/graphOps';
import { buildCatalog, generateGraph, type AIProvider, type GenerateGraphResult, type GraphEnvelope, type NodeCatalog } from './aiLab';

let catalog: NodeCatalog | null = null;
/** The AI catalog is built from the app registry (Node Lab + app nodes). */
export function appCatalog(): NodeCatalog {
  catalog ??= buildCatalog(nodeRegistry() as unknown as Parameters<typeof buildCatalog>[0]);
  return catalog;
}

export type StageId = 'intent' | 'plan' | 'generate' | 'validate' | 'repair' | 'preview';
export interface Stage {
  id: StageId;
  label: string;
  status: 'done' | 'failed' | 'skipped';
  detail: string;
}

export interface Binding {
  nodeId: string;
  paramId: string;
  label: string;
  /** What the param accepts. */
  kind: 'object' | 'camera' | 'mesh';
}

/** One proposed output wiring: drive an object property from a graph output. */
export interface OutputSink {
  outputIndex: number;
  label: string;
  portType: string;
  /** Proposal node id and port producing the value. */
  nodeId: string;
  port: string;
}

export interface Proposal {
  envelope: GraphEnvelope;
  nodes: GraphNode[];
  edges: GraphEdge[];
  bindings: Binding[];
  sinks: OutputSink[];
  title: string;
}

export interface AssistantRun {
  result: GenerateGraphResult;
  stages: Stage[];
  proposal: Proposal | null;
  errors: string[];
  warnings: string[];
}

/** Graph context for the AI: the current project graph in Node Lab shape. */
function currentGraph(doc: ProjectDocument) {
  return toLabGraph(doc.nodeGraph);
}

export function bindingsFor(nodes: readonly GraphNode[]): Binding[] {
  const out: Binding[] = [];
  for (const n of nodes) {
    const def = nodeRegistry().get(n.type);
    for (const p of def?.params ?? []) {
      if (p.id !== 'object') continue;
      const kind: Binding['kind'] = n.type === 'output.setColor' ? 'mesh' : 'object';
      out.push({ nodeId: n.id, paramId: p.id, label: `${def!.label} → ${p.label}`, kind });
    }
  }
  return out;
}

export async function runAssistant(prompt: string, doc: ProjectDocument, provider: AIProvider, signal?: AbortSignal): Promise<AssistantRun> {
  const result = await generateGraph({ prompt, catalog: appCatalog(), currentGraph: doc.nodeGraph.nodes.length ? currentGraph(doc) : undefined, provider, signal });
  const d = result.details;
  const stages: Stage[] = [];
  const concepts = d.intent.concepts?.length ? d.intent.concepts.join(', ') : 'none detected';
  stages.push({ id: 'intent', label: 'Understand the request', status: 'done', detail: `Concepts: ${concepts}` });
  stages.push({ id: 'plan', label: 'Plan the graph', status: d.plan ? 'done' : 'skipped', detail: d.plan ? d.plan.title : 'No built-in recipe; the model designs the graph from the catalog.' });
  const attempts = d.attempts.length;
  stages.push({
    id: 'generate',
    label: 'Generate',
    status: d.providerError && attempts === 0 ? 'failed' : 'done',
    detail: d.providerError ? d.providerError : `${d.provider} · ${attempts} attempt${attempts === 1 ? '' : 's'} · ${d.relevantNodes.length} catalog nodes in context`,
  });
  stages.push({ id: 'repair', label: 'Repair', status: d.repaired ? 'done' : 'skipped', detail: d.repaired ? 'Validation errors were sent back and fixed.' : 'Not needed.' });
  const errors = result.validation.valid ? [] : result.validation.errors.map((e) => e.message);
  stages.push({ id: 'validate', label: 'Validate', status: result.graph ? 'done' : 'failed', detail: result.graph ? 'Schema, catalog, ports, types and cycles checked.' : `${errors.length} problem(s).` });

  let proposal: Proposal | null = null;
  if (result.graph) {
    proposal = toProposal(result.graph);
    const check = dryRun(proposal);
    if (check) errors.push(check);
    stages.push({ id: 'preview', label: 'Preview', status: check ? 'failed' : 'done', detail: check ?? `${proposal.nodes.length} nodes, ${proposal.edges.length} wires ready for review.` });
    if (check) proposal = null;
  }
  return { result, stages, proposal, errors, warnings: [...result.warnings] };
}

/** Convert the envelope into document nodes with fresh, collision-free ids. */
export function toProposal(envelope: GraphEnvelope): Proposal {
  const map = new Map<string, string>();
  const nodes: GraphNode[] = envelope.graph.nodes.map((n) => {
    if (!nodeRegistry().has(n.type)) throw new Error(`Unknown node type “${n.type}”.`);
    const id = createId('node');
    map.set(n.id, id);
    const fresh = createGraphNode(n.type, n.params as never, { x: n.position.x, y: n.position.y }, id);
    return { ...fresh, collapsed: false };
  });
  const edges: GraphEdge[] = envelope.graph.edges.map((e) => ({
    id: createId('edge'),
    source: map.get(e.source)!,
    sourcePort: e.sourcePort,
    target: map.get(e.target)!,
    targetPort: e.targetPort,
  }));
  const sinks: OutputSink[] = envelope.outputs.map((o, i) => {
    const node = envelope.graph.nodes.find((n) => n.id === o.nodeId);
    const def = node ? nodeRegistry().get(node.type) : undefined;
    const port = def?.outputs.find((p) => p.id === o.port);
    return {
      outputIndex: i,
      label: o.label || `${def?.label ?? o.nodeId}.${o.port}`,
      portType: typeof port?.type === 'string' ? port.type : 'float',
      nodeId: map.get(o.nodeId)!,
      port: o.port,
    };
  });
  return { envelope, nodes, edges, bindings: bindingsFor(nodes), sinks, title: envelope.meta.title };
}

/** Run the proposal in the app's graph controller for one second (no scene). */
export function dryRun(p: Pick<Proposal, 'nodes' | 'edges'>): string | null {
  try {
    const c = new GraphController({ nodes: p.nodes, edges: p.edges, comments: [] });
    for (let i = 0; i < 30; i++) c.step(1 / 30, createAppInput());
    if (c.rejectedEdges().size) return `The engine rejected ${c.rejectedEdges().size} wire(s).`;
    const err = c.diagnostics().find((d) => d.severity === 'error');
    return err ? `Engine error: ${err.message}` : null;
  } catch (error) {
    return `Engine error: ${(error as Error).message}`;
  }
}

/** Simulated output values after one second, for the review screen. */
export function previewValues(p: Proposal): { label: string; value: string }[] {
  const c = new GraphController({ nodes: p.nodes, edges: p.edges, comments: [] });
  for (let i = 0; i < 30; i++) c.step(1 / 30, createAppInput());
  return p.sinks.map((sink) => ({ label: sink.label, value: formatValue(c.outputs(sink.nodeId)?.[sink.port]) }));
}

function formatValue(v: unknown): string {
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(3);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (Array.isArray(v)) return `(${v.map((x) => (typeof x === 'number' ? x.toFixed(2) : String(x))).join(', ')})`;
  return v === undefined ? '—' : String(v);
}

export interface ApplyChoices {
  mode: 'add' | 'replace';
  /** nodeId → scene object id for every binding. */
  bindings: Record<string, string>;
  /** outputIndex → { object, property } — adds a Set Property sink. */
  sinks: Record<number, { object: string; property: string } | undefined>;
  origin: Vec2;
}

/** Apply an approved proposal to a draft document. Returns the new node ids. */
export function applyProposal(doc: ProjectDocument, p: Proposal, choices: ApplyChoices): string[] {
  const objects = new Set(doc.scene.objects.map((o) => o.id));
  for (const b of p.bindings) {
    const target = choices.bindings[b.nodeId];
    if (!target || !objects.has(target)) throw new Error(`Choose a scene object for “${b.label}”.`);
  }
  const minX = Math.min(0, ...p.nodes.map((n) => n.position.x));
  const minY = Math.min(0, ...p.nodes.map((n) => n.position.y));
  const nodes = p.nodes.map((n) => ({
    ...structuredClone(n),
    position: { x: Math.round(choices.origin.x + n.position.x - minX), y: Math.round(choices.origin.y + n.position.y - minY) },
    params: choices.bindings[n.id] !== undefined && 'object' in n.params ? { ...n.params, object: choices.bindings[n.id] } : { ...n.params },
  }));
  const edges = p.edges.map((e) => ({ ...e }));
  const maxX = Math.max(...nodes.map((n) => n.position.x), choices.origin.x);
  p.sinks.forEach((s, i) => {
    const pick = choices.sinks[i];
    if (!pick) return;
    if (!objects.has(pick.object)) throw new Error(`Unknown object for output “${s.label}”.`);
    const type = s.portType === 'vec4' ? 'output.setColor' : s.portType === 'bool' ? 'output.setVisible' : 'output.setProperty';
    const params: Record<string, string> = type === 'output.setProperty' ? { object: pick.object, property: pick.property } : { object: pick.object };
    const sink = createGraphNode(type, params, { x: maxX + 260, y: choices.origin.y + i * 140 });
    nodes.push(sink);
    edges.push({ id: createId('edge'), source: s.nodeId, sourcePort: s.port, target: sink.id, targetPort: type === 'output.setColor' ? 'color' : type === 'output.setVisible' ? 'visible' : 'value' });
  });
  const graph: NodeGraph = doc.nodeGraph;
  if (choices.mode === 'replace') {
    graph.nodes = nodes;
    graph.edges = edges;
    graph.comments = [];
  } else {
    graph.nodes.push(...nodes);
    graph.edges.push(...edges);
  }
  const check = dryRun({ nodes: graph.nodes, edges: graph.edges });
  if (check) throw new Error(check);
  return nodes.map((n) => n.id);
}
