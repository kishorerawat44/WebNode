/**
 * Serialization formats.
 *
 * 1. AI response ("draft"): what a provider must return — compact, no
 *    layout data, versioned:
 *      { "version": 1, "graph": { "nodes": [{id,type,params}], "edges": [{id,source,sourcePort,target,targetPort}] },
 *        "outputs": [{nodeId, port, label}], "explanation": "…" }
 *    or { "version": 1, "unsupported": true, "explanation": "…" }.
 *
 * 2. Final graph envelope: the Node Lab graph (exact `parseGraph` schema,
 *    with category / typeVersion / position / collapsed filled in from the
 *    catalog) wrapped with a format id and version, because the Node Lab
 *    graph itself has no graph-level version field.
 */
import type { NodeCatalog } from '../catalog/catalog.ts';
import type { Category, Graph, GraphNode } from '../catalog/nodeLab.ts';
import { layoutGraph } from '../layout/layout.ts';

/** Version of the AI response format and of the envelope. */
export const GRAPH_VERSION = 1;
export const SUPPORTED_VERSIONS: readonly number[] = [1];
export const ENVELOPE_FORMAT = 'nodeweb-ai-lab/graph';

export interface DraftNode {
  readonly id: string;
  readonly type: string;
  readonly params: Readonly<Record<string, unknown>>;
}

export interface DraftEdge {
  readonly id: string;
  readonly source: string;
  readonly sourcePort: string;
  readonly target: string;
  readonly targetPort: string;
}

/** A value the graph exposes for binding later (the Node Lab has no sink nodes yet). */
export interface GraphOutput {
  readonly nodeId: string;
  readonly port: string;
  readonly label: string;
}

export interface Draft {
  readonly version: number;
  readonly graph: { readonly nodes: readonly DraftNode[]; readonly edges: readonly DraftEdge[] };
  readonly outputs: readonly GraphOutput[];
  readonly explanation: string;
}

export interface GraphEnvelope {
  readonly format: typeof ENVELOPE_FORMAT;
  readonly version: number;
  /** Exactly the Node Lab graph schema (`parseGraph` input). */
  readonly graph: Graph;
  readonly outputs: readonly GraphOutput[];
  readonly meta: {
    readonly title: string;
    readonly prompt: string;
    readonly provider: string;
    readonly recipe: string | null;
  };
}

export class JsonExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JsonExtractionError';
  }
}

/**
 * Strict JSON extraction. Accepted: a bare JSON object, or a bare JSON object
 * wrapped in ONE Markdown code fence (many models add it even when told not
 * to). Rejected: anything else, including JSON surrounded by prose — the
 * model is asked to repair instead of us guessing which part is the graph.
 */
export function extractJson(text: string, maxChars: number): { value: unknown; fenced: boolean } {
  if (text.length > maxChars) throw new JsonExtractionError(`response is ${text.length} characters; the limit is ${maxChars}`);
  let body = text.trim();
  let fenced = false;
  const fence = /^```(?:json|JSON)?[ \t]*\n([\s\S]*?)\n?```$/.exec(body);
  if (fence) {
    body = (fence[1] as string).trim();
    fenced = true;
  }
  if (!body.startsWith('{') || !body.endsWith('}')) {
    throw new JsonExtractionError(
      body.includes('{') ? 'the response contains text outside the JSON object; return only the JSON object' : 'the response is not a JSON object',
    );
  }
  try {
    return { value: JSON.parse(body) as unknown, fenced };
  } catch (err) {
    throw new JsonExtractionError(`not valid JSON (${(err as Error).message})`);
  }
}

/**
 * Turn a validated draft into a Node Lab graph: category and typeVersion come
 * from the catalog (never from the AI), positions from the layered layout.
 * Unknown types (only possible for invalid drafts being diagnosed) get the
 * `logic` category so the Node Lab compiler can report them.
 */
export function draftToGraph(draft: Pick<Draft, 'graph'>, catalog: NodeCatalog): Graph {
  const positions = layoutGraph(
    draft.graph.nodes.map((n) => n.id),
    draft.graph.edges,
  );
  const nodes: GraphNode[] = draft.graph.nodes.map((n) => {
    const entry = catalog.get(n.type);
    return {
      id: n.id,
      type: n.type,
      typeVersion: entry?.typeVersion ?? 1,
      category: (entry?.category ?? 'logic') as Category,
      params: { ...n.params },
      position: positions.get(n.id) ?? { x: 0, y: 0 },
      collapsed: false,
    };
  });
  return {
    nodes,
    edges: draft.graph.edges.map((e) => ({ id: e.id, source: e.source, sourcePort: e.sourcePort, target: e.target, targetPort: e.targetPort })),
  };
}

export function createEnvelope(graph: Graph, outputs: readonly GraphOutput[], meta: GraphEnvelope['meta']): GraphEnvelope {
  return { format: ENVELOPE_FORMAT, version: GRAPH_VERSION, graph, outputs: outputs.map((o) => ({ ...o })), meta: { ...meta } };
}

/** Stable, pretty JSON for files and the demo UI. */
export function serializeEnvelope(envelope: GraphEnvelope): string {
  return `${JSON.stringify(envelope, null, 2)}\n`;
}

/** Compact draft JSON of an existing Node Lab graph (used for "current graph" context and examples). */
export function graphToDraftJson(graph: Graph, outputs: readonly GraphOutput[] = []): string {
  return JSON.stringify({
    version: GRAPH_VERSION,
    graph: {
      nodes: graph.nodes.map((n) => ({ id: n.id, type: n.type, params: n.params })),
      edges: graph.edges.map((e) => ({ id: e.id, source: e.source, sourcePort: e.sourcePort, target: e.target, targetPort: e.targetPort })),
    },
    outputs,
  });
}
