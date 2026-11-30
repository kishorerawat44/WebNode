/**
 * Graph validation. Runs every check on an untrusted provider response and
 * returns structured errors. Nothing is "fixed" silently: a graph is valid
 * only when there are zero errors.
 *
 * Stages (later stages run only when earlier ones leave usable data):
 *   1. strict JSON extraction            → MALFORMED_JSON / LIMIT_EXCEEDED
 *   2. envelope schema + version         → INVALID_SCHEMA / UNSUPPORTED_VERSION / UNSUPPORTED_REQUEST
 *   3. security scan + limits            → UNSAFE_CONTENT / LIMIT_EXCEEDED
 *   4. node + edge shape, ids            → INVALID_SCHEMA / INVALID_ID / DUPLICATE_NODE_ID / DUPLICATE_EDGE_ID
 *   5. catalog whitelist + params        → UNKNOWN_NODE_TYPE / INVALID_PARAM / UNKNOWN_PARAM / MISSING_REQUIRED_PARAM
 *   6. Node Lab parseGraph + compileGraph (the real engine rules)
 *                                        → MISSING_NODE / UNKNOWN_PORT / TYPE_MISMATCH / INVALID_CONNECTION /
 *                                          CYCLE / MISSING_REQUIRED_INPUT / UNSUPPORTED_VERSION
 *   7. graph quality                     → INVALID_OUTPUT / NO_OUTPUT / UNUSED_NODE / DEAD_END / LIMIT_EXCEEDED (depth)
 */
import type { CatalogEntry, NodeCatalog } from '../catalog/catalog.ts';
import { compileGraph, parseGraph, resolveInputs, resolveOutputs, validateParams } from '../catalog/nodeLab.ts';
import type { Graph } from '../catalog/nodeLab.ts';
import { graphDepth } from '../layout/layout.ts';
import { DEFAULT_LIMITS, ID_PATTERN, markupReason, scanUnsafe } from '../security/limits.ts';
import type { Limits } from '../security/limits.ts';
import { JsonExtractionError, SUPPORTED_VERSIONS, draftToGraph, extractJson } from '../serialization/format.ts';
import type { Draft, DraftEdge, DraftNode, GraphOutput } from '../serialization/format.ts';
import { closestTypes } from './suggest.ts';

export type ValidationErrorType =
  | 'MALFORMED_JSON'
  | 'INVALID_SCHEMA'
  | 'UNSUPPORTED_VERSION'
  | 'UNSUPPORTED_REQUEST'
  | 'UNSAFE_CONTENT'
  | 'LIMIT_EXCEEDED'
  | 'EMPTY_GRAPH'
  | 'INVALID_ID'
  | 'DUPLICATE_NODE_ID'
  | 'DUPLICATE_EDGE_ID'
  | 'UNKNOWN_NODE_TYPE'
  | 'MISSING_NODE'
  | 'UNKNOWN_PORT'
  | 'TYPE_MISMATCH'
  | 'INVALID_CONNECTION'
  | 'CYCLE'
  | 'MISSING_REQUIRED_INPUT'
  | 'INVALID_PARAM'
  | 'UNKNOWN_PARAM'
  | 'MISSING_REQUIRED_PARAM'
  | 'INVALID_OUTPUT'
  | 'NO_OUTPUT'
  | 'UNUSED_NODE'
  | 'DEAD_END';

export interface ValidationError {
  readonly type: ValidationErrorType;
  readonly message: string;
  readonly nodeId?: string;
  readonly edgeId?: string;
  readonly port?: string;
  readonly param?: string;
  /** JSON path for schema problems, e.g. `$.graph.nodes[2].type`. */
  readonly path?: string;
  /** How to fix it, in catalog terms. */
  readonly hint?: string;
}

export interface ValidationResult {
  readonly valid: boolean;
  readonly errors: readonly ValidationError[];
  readonly warnings: readonly string[];
  /** The parsed draft (present once the schema stage passed). */
  readonly draft?: Draft;
  /** The Node Lab graph (present once the draft could be converted). */
  readonly graph?: Graph;
  /** The provider said the request cannot be built with the catalog. */
  readonly unsupported?: { readonly explanation: string };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const TOP_KEYS = new Set(['version', 'graph', 'outputs', 'explanation', 'unsupported']);
const NODE_KEYS = new Set(['id', 'type', 'params', 'typeVersion', 'category', 'position', 'collapsed', 'label']);
const EDGE_KEYS = new Set(['id', 'source', 'sourcePort', 'target', 'targetPort']);
const OUTPUT_KEYS = new Set(['nodeId', 'port', 'label']);

function result(errors: ValidationError[], warnings: string[], extra: Partial<ValidationResult> = {}): ValidationResult {
  return { valid: errors.length === 0 && !extra.unsupported, errors, warnings, ...extra };
}

/** Validate a raw provider response (string) or an already-parsed object. */
export function validateResponse(input: string | unknown, catalog: NodeCatalog, limits: Limits = DEFAULT_LIMITS): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: string[] = [];

  // 1. Strict JSON
  let raw: unknown = input;
  if (typeof input === 'string') {
    try {
      const extracted = extractJson(input, limits.maxResponseChars);
      raw = extracted.value;
      if (extracted.fenced) warnings.push('The response was wrapped in a Markdown code fence; the fence was removed.');
    } catch (err) {
      const message = err instanceof JsonExtractionError ? err.message : String(err);
      const type = message.includes('limit is') ? 'LIMIT_EXCEEDED' : 'MALFORMED_JSON';
      return result([{ type, message: `Malformed response: ${message}.`, path: '$', hint: 'Return exactly one JSON object and nothing else.' }], warnings);
    }
  }

  // 2. Envelope schema + version
  if (!isRecord(raw)) return result([{ type: 'INVALID_SCHEMA', message: 'The response must be a JSON object.', path: '$' }], warnings);
  for (const key of Object.keys(raw)) {
    if (!TOP_KEYS.has(key)) errors.push({ type: 'INVALID_SCHEMA', message: `Unknown top-level field “${key}”.`, path: `$.${key}`, hint: `Allowed fields: ${[...TOP_KEYS].join(', ')}.` });
  }
  if (raw.version === undefined) {
    errors.push({ type: 'INVALID_SCHEMA', message: 'Missing “version”.', path: '$.version', hint: `Set "version": ${SUPPORTED_VERSIONS[0]}.` });
  } else if (typeof raw.version !== 'number' || !SUPPORTED_VERSIONS.includes(raw.version)) {
    return result(
      [{ type: 'UNSUPPORTED_VERSION', message: `Graph version ${JSON.stringify(raw.version)} is not supported (supported: ${SUPPORTED_VERSIONS.join(', ')}).`, path: '$.version' }],
      warnings,
    );
  }
  const explanation = typeof raw.explanation === 'string' ? raw.explanation : '';
  if (raw.explanation !== undefined && typeof raw.explanation !== 'string') {
    errors.push({ type: 'INVALID_SCHEMA', message: '“explanation” must be a string.', path: '$.explanation' });
  }
  if (explanation.length > limits.maxExplanationLength) {
    errors.push({ type: 'LIMIT_EXCEEDED', message: `The explanation is longer than ${limits.maxExplanationLength} characters.`, path: '$.explanation' });
  }
  const markup = markupReason(explanation);
  if (markup) errors.push({ type: 'UNSAFE_CONTENT', message: `The explanation contains ${markup}.`, path: '$.explanation', hint: 'Use plain text only.' });

  if (raw.unsupported === true) {
    if (errors.length) return result(errors, warnings);
    return result(
      [{ type: 'UNSUPPORTED_REQUEST', message: explanation || 'The provider reported that the request cannot be built with the available nodes.' }],
      warnings,
      { unsupported: { explanation } },
    );
  }
  if (raw.unsupported !== undefined && raw.unsupported !== false) {
    errors.push({ type: 'INVALID_SCHEMA', message: '“unsupported” must be true or omitted.', path: '$.unsupported' });
  }
  if (!isRecord(raw.graph)) {
    errors.push({ type: 'INVALID_SCHEMA', message: 'Missing “graph” object with “nodes” and “edges”.', path: '$.graph' });
    return result(errors, warnings);
  }
  const g = raw.graph;
  for (const key of Object.keys(g)) {
    if (key !== 'nodes' && key !== 'edges') errors.push({ type: 'INVALID_SCHEMA', message: `Unknown field “graph.${key}”.`, path: `$.graph.${key}` });
  }
  if (!Array.isArray(g.nodes)) errors.push({ type: 'INVALID_SCHEMA', message: '“graph.nodes” must be an array.', path: '$.graph.nodes' });
  if (!Array.isArray(g.edges)) errors.push({ type: 'INVALID_SCHEMA', message: '“graph.edges” must be an array.', path: '$.graph.edges' });
  if (raw.outputs !== undefined && !Array.isArray(raw.outputs)) errors.push({ type: 'INVALID_SCHEMA', message: '“outputs” must be an array.', path: '$.outputs' });
  if (!Array.isArray(g.nodes) || !Array.isArray(g.edges)) return result(errors, warnings);
  const rawNodes = g.nodes as unknown[];
  const rawEdges = g.edges as unknown[];
  const rawOutputs = Array.isArray(raw.outputs) ? (raw.outputs as unknown[]) : [];

  // 3. Security + size limits (before looking at contents)
  for (const f of scanUnsafe({ graph: g, outputs: rawOutputs })) {
    errors.push({ type: 'UNSAFE_CONTENT', message: `Rejected ${f.reason} at ${f.path}.`, path: f.path.replace(/^\$/, '$'), hint: 'Graph data may only contain node ids, catalog types, numbers, booleans, colours and option names.' });
  }
  if (rawNodes.length > limits.maxNodes) errors.push({ type: 'LIMIT_EXCEEDED', message: `${rawNodes.length} nodes; the limit is ${limits.maxNodes}.`, path: '$.graph.nodes', hint: 'Use the simplest graph that does the job.' });
  if (rawEdges.length > limits.maxEdges) errors.push({ type: 'LIMIT_EXCEEDED', message: `${rawEdges.length} connections; the limit is ${limits.maxEdges}.`, path: '$.graph.edges' });
  if (rawOutputs.length > limits.maxOutputs) errors.push({ type: 'LIMIT_EXCEEDED', message: `${rawOutputs.length} outputs; the limit is ${limits.maxOutputs}.`, path: '$.outputs' });
  if (rawNodes.length === 0) errors.push({ type: 'EMPTY_GRAPH', message: 'The graph has no nodes.', path: '$.graph.nodes' });
  if (errors.some((e) => e.type === 'UNSAFE_CONTENT' || e.type === 'LIMIT_EXCEEDED' || e.type === 'EMPTY_GRAPH')) return result(errors, warnings);

  // 4. Node / edge / output shape and ids
  const longString = (v: unknown): boolean => typeof v === 'string' && v.length > limits.maxStringLength;
  const nodes: DraftNode[] = [];
  const nodeIds = new Set<string>();
  rawNodes.forEach((n, i) => {
    const p = `$.graph.nodes[${i}]`;
    if (!isRecord(n)) return void errors.push({ type: 'INVALID_SCHEMA', message: `Node ${i} must be an object.`, path: p });
    for (const key of Object.keys(n)) if (!NODE_KEYS.has(key)) errors.push({ type: 'INVALID_SCHEMA', message: `Unknown node field “${key}”.`, path: `${p}.${key}`, nodeId: typeof n.id === 'string' ? n.id : undefined, hint: 'Nodes have only "id", "type" and "params".' } as ValidationError);
    const id = n.id;
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
      errors.push({ type: 'INVALID_ID', message: `Node ${i} has an invalid id ${JSON.stringify(id)}.`, path: `${p}.id`, hint: 'Ids are 1–64 characters: a letter, then letters, digits, _ or -.' });
      return;
    }
    if (nodeIds.has(id)) {
      errors.push({ type: 'DUPLICATE_NODE_ID', message: `Node id “${id}” is used more than once.`, nodeId: id, path: `${p}.id`, hint: 'Give every node a unique id.' });
      return;
    }
    nodeIds.add(id);
    if (typeof n.type !== 'string' || n.type === '' || longString(n.type)) {
      errors.push({ type: 'INVALID_SCHEMA', message: `Node “${id}” needs a "type" string.`, nodeId: id, path: `${p}.type` });
      return;
    }
    if (n.params !== undefined && !isRecord(n.params)) {
      errors.push({ type: 'INVALID_SCHEMA', message: `Node “${id}”: "params" must be an object.`, nodeId: id, path: `${p}.params` });
      return;
    }
    const params = (n.params as Record<string, unknown> | undefined) ?? {};
    for (const [k, v] of Object.entries(params)) {
      const ok =
        (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean' || (typeof v === 'string' && !longString(v)) ||
        (Array.isArray(v) && v.length <= 4 && v.every((c) => typeof c === 'number' && Number.isFinite(c)));
      if (!ok) errors.push({ type: 'INVALID_PARAM', message: `Node “${id}”: setting “${k}” must be a finite number, boolean, short string or number array (≤ 4).`, nodeId: id, param: k, path: `${p}.params.${k}` });
    }
    nodes.push({ id, type: n.type, params });
  });

  const edges: DraftEdge[] = [];
  const edgeIds = new Set<string>();
  rawEdges.forEach((e, i) => {
    const p = `$.graph.edges[${i}]`;
    if (!isRecord(e)) return void errors.push({ type: 'INVALID_SCHEMA', message: `Connection ${i} must be an object.`, path: p });
    for (const key of Object.keys(e)) if (!EDGE_KEYS.has(key)) errors.push({ type: 'INVALID_SCHEMA', message: `Unknown connection field “${key}”.`, path: `${p}.${key}` });
    const missing = [...EDGE_KEYS].filter((k) => typeof e[k] !== 'string' || e[k] === '' || longString(e[k]));
    if (missing.length) return void errors.push({ type: 'INVALID_SCHEMA', message: `Connection ${i} needs non-empty strings for ${missing.join(', ')}.`, path: p });
    const edge = { id: e.id as string, source: e.source as string, sourcePort: e.sourcePort as string, target: e.target as string, targetPort: e.targetPort as string };
    if (!ID_PATTERN.test(edge.id)) return void errors.push({ type: 'INVALID_ID', message: `Connection ${i} has an invalid id ${JSON.stringify(edge.id)}.`, path: `${p}.id` });
    if (edgeIds.has(edge.id)) return void errors.push({ type: 'DUPLICATE_EDGE_ID', message: `Connection id “${edge.id}” is used more than once.`, edgeId: edge.id, path: `${p}.id` });
    edgeIds.add(edge.id);
    edges.push(edge);
  });

  const outputs: GraphOutput[] = [];
  rawOutputs.forEach((o, i) => {
    const p = `$.outputs[${i}]`;
    if (!isRecord(o)) return void errors.push({ type: 'INVALID_SCHEMA', message: `Output ${i} must be an object.`, path: p });
    for (const key of Object.keys(o)) if (!OUTPUT_KEYS.has(key)) errors.push({ type: 'INVALID_SCHEMA', message: `Unknown output field “${key}”.`, path: `${p}.${key}` });
    if (typeof o.nodeId !== 'string' || typeof o.port !== 'string') return void errors.push({ type: 'INVALID_SCHEMA', message: `Output ${i} needs "nodeId" and "port" strings.`, path: p });
    const label = typeof o.label === 'string' && o.label.trim() ? o.label.trim() : o.port;
    outputs.push({ nodeId: o.nodeId, port: o.port, label });
  });
  if (errors.some((e) => e.type === 'INVALID_SCHEMA' || e.type === 'INVALID_ID' || e.type === 'DUPLICATE_NODE_ID')) return result(errors, warnings);

  const draft: Draft = { version: raw.version as number, graph: { nodes, edges }, outputs, explanation };

  // 5. Catalog whitelist + params
  const entries = new Map<string, CatalogEntry>();
  for (const n of nodes) {
    const entry = catalog.get(n.type);
    if (!entry) {
      const near = closestTypes(n.type, catalog);
      errors.push({
        type: 'UNKNOWN_NODE_TYPE',
        message: `Node “${n.id}” uses type “${n.type}”, which is not in the catalog.`,
        nodeId: n.id,
        hint: near.length ? `Use a catalog type, e.g. ${near.join(', ')}.` : 'Use only types from the catalog.',
      });
      continue;
    }
    entries.set(n.id, entry);
    const def = catalog.registry.get(n.type);
    if (!def) continue;
    const { diagnostics } = validateParams(def, n.params);
    for (const d of diagnostics) {
      const key = d.paramId ?? d.portId ?? '?';
      if (d.code === 'UNKNOWN_PARAM') {
        errors.push({
          type: 'UNKNOWN_PARAM',
          message: `Node “${n.id}” (${n.type}) has no setting “${key}”.`,
          nodeId: n.id,
          param: key,
          hint: `Valid settings: ${[...entry.params.map((p) => p.id), ...entry.inputs.filter((p) => !p.required).map((p) => p.id)].join(', ') || 'none'}.`,
        });
      } else {
        const spec = entry.params.find((p) => p.id === key);
        errors.push({
          type: 'INVALID_PARAM',
          message: `Node “${n.id}” (${n.type}): ${d.message}`,
          nodeId: n.id,
          param: key,
          ...(spec
            ? { hint: spec.options ? `One of ${JSON.stringify(spec.options)}.` : spec.min !== undefined || spec.max !== undefined ? `Range ${spec.min ?? '-∞'}..${spec.max ?? '∞'}${spec.integer ? ', integer' : ''}.` : `Default ${JSON.stringify(spec.default)}.` }
            : {}),
        });
      }
    }
    // Type-selecting settings must be explicit whenever a port they control is connected.
    for (const spec of entry.params.filter((p) => p.requiredInAI)) {
      if (n.params[spec.id] !== undefined) continue;
      const controlled = [...entry.inputs, ...entry.outputs].filter((p) => p.type.kind === 'byParam' && p.type.param === spec.id).map((p) => p.id);
      const used = edges.some((e) => (e.target === n.id && controlled.includes(e.targetPort)) || (e.source === n.id && controlled.includes(e.sourcePort)));
      if (used) {
        errors.push({
          type: 'MISSING_REQUIRED_PARAM',
          message: `Node “${n.id}” (${n.type}) must set “${spec.id}” explicitly: it decides the type of ${controlled.join(', ')}.`,
          nodeId: n.id,
          param: spec.id,
          hint: `One of ${JSON.stringify(spec.options)}.`,
        });
      }
    }
  }

  // 6. The real Node Lab rules
  const graph = draftToGraph(draft, catalog);
  try {
    parseGraph(graph, catalog.registry);
  } catch (err) {
    errors.push({ type: 'INVALID_SCHEMA', message: `Node Lab rejected the graph: ${(err as Error).message}` });
    return result(errors, warnings, { draft });
  }
  const compiled = compileGraph(graph, catalog.registry);
  const unknownIds = new Set(nodes.filter((n) => !entries.has(n.id)).map((n) => n.id));
  for (const { edge, code } of compiled.rejected) {
    const src = compiled.nodes.get(edge.source);
    const dst = compiled.nodes.get(edge.target);
    const label = `${edge.source}.${edge.sourcePort} → ${edge.target}.${edge.targetPort}`;
    switch (code) {
      case 'DANGLING_EDGE': {
        const missing = [edge.source, edge.target].filter((id) => !nodeIds.has(id));
        errors.push({ type: 'MISSING_NODE', message: `Connection “${edge.id}” (${label}) refers to node ${missing.map((m) => `“${m}”`).join(' and ')}, which does not exist.`, edgeId: edge.id, hint: 'Add the node or remove the connection.' });
        break;
      }
      case 'MISSING_TYPE_EDGE':
        if (!unknownIds.has(edge.source) && !unknownIds.has(edge.target)) {
          errors.push({ type: 'INVALID_CONNECTION', message: `Connection “${edge.id}” (${label}) touches a node that cannot run.`, edgeId: edge.id });
        }
        break;
      case 'UNKNOWN_PORT': {
        const srcPort = src?.outputs.find((p) => p.id === edge.sourcePort);
        const bad = !srcPort ? { node: src, port: edge.sourcePort, dir: 'output', list: src?.outputs } : { node: dst, port: edge.targetPort, dir: 'input', list: dst?.inputs };
        errors.push({
          type: 'UNKNOWN_PORT',
          message: `Connection “${edge.id}” (${label}): “${bad.node?.type}” has no ${bad.dir} “${bad.port}” with its current settings.`,
          edgeId: edge.id,
          nodeId: bad.node?.id,
          port: bad.port,
          hint: `Valid ${bad.dir}s of ${bad.node?.id}: ${(bad.list ?? []).map((p) => `${p.id} (${p.type})`).join(', ') || 'none'}.`,
        });
        break;
      }
      case 'TYPE_MISMATCH': {
        const from = src?.outputs.find((p) => p.id === edge.sourcePort);
        const to = dst?.inputs.find((p) => p.id === edge.targetPort);
        const check = from && to ? catalog.connection(from.type, to.type, to.acceptsBroadcast) : undefined;
        errors.push({
          type: 'TYPE_MISMATCH',
          message: `Connection “${edge.id}” (${label}) connects ${from?.type ?? '?'} to ${to?.type ?? '?'}.${check?.reason ? ` ${check.reason}` : ''}`,
          edgeId: edge.id,
          nodeId: edge.target,
          port: edge.targetPort,
          hint: 'Connect matching types, insert a converter node from the catalog, or change a type-selecting setting.',
        });
        break;
      }
      case 'SELF_LOOP':
      case 'CYCLE':
        errors.push({ type: 'CYCLE', message: `Connection “${edge.id}” (${label}) creates a loop. Graphs must not contain cycles.`, edgeId: edge.id, nodeId: edge.target, hint: 'Remove the connection that feeds back.' });
        break;
      case 'FAN_IN':
        errors.push({ type: 'INVALID_CONNECTION', message: `Connection “${edge.id}” (${label}): input “${edge.targetPort}” of “${edge.target}” already has a connection. Each input accepts one connection.`, edgeId: edge.id, nodeId: edge.target, port: edge.targetPort });
        break;
      case 'DUPLICATE_EDGE':
        errors.push({ type: 'INVALID_CONNECTION', message: `Connection “${edge.id}” (${label}) duplicates another connection.`, edgeId: edge.id });
        break;
      case 'DUPLICATE_EDGE_ID':
        errors.push({ type: 'DUPLICATE_EDGE_ID', message: `Connection id “${edge.id}” is used more than once.`, edgeId: edge.id });
        break;
    }
  }
  for (const d of compiled.diagnostics) {
    if (d.code === 'REQUIRED_INPUT') {
      const node = compiled.nodes.get(d.nodeId as string);
      errors.push({
        type: 'MISSING_REQUIRED_INPUT',
        message: `Node “${d.nodeId}” (${node?.type}): required input “${d.portId}” is not connected.`,
        nodeId: d.nodeId,
        port: d.portId,
        hint: `Connect an output of type ${node?.inputs.find((p) => p.id === d.portId)?.type ?? '?'} to ${d.nodeId}.${d.portId}.`,
      });
    } else if (d.code === 'FUTURE_NODE_VERSION') {
      errors.push({ type: 'UNSUPPORTED_VERSION', message: d.message, nodeId: d.nodeId });
    }
  }

  // 7. Outputs and graph quality
  const connected = new Set<string>();
  const feeds = new Set<string>();
  for (const e of compiled.validEdges) {
    connected.add(e.source);
    connected.add(e.target);
    feeds.add(e.source);
  }
  const outputNodes = new Set<string>();
  outputs.forEach((o, i) => {
    const node = compiled.nodes.get(o.nodeId);
    if (!node) return void errors.push({ type: 'INVALID_OUTPUT', message: `Output “${o.label}” refers to node “${o.nodeId}”, which does not exist.`, path: `$.outputs[${i}]`, nodeId: o.nodeId });
    outputNodes.add(o.nodeId);
    if (node.def && !node.outputs.some((p) => p.id === o.port)) {
      errors.push({ type: 'INVALID_OUTPUT', message: `Output “${o.label}”: “${node.type}” has no output “${o.port}”.`, path: `$.outputs[${i}]`, nodeId: o.nodeId, port: o.port, hint: `Valid outputs: ${node.outputs.map((p) => p.id).join(', ')}.` });
    }
  });
  if (outputs.length === 0) {
    errors.push({ type: 'NO_OUTPUT', message: 'The graph declares no outputs, so its result cannot be used.', path: '$.outputs', hint: 'List the final value in "outputs": [{"nodeId": …, "port": …, "label": …}].' });
  }
  for (const n of nodes) {
    if (unknownIds.has(n.id)) continue;
    if (!connected.has(n.id) && !outputNodes.has(n.id) && nodes.length > 1) {
      errors.push({ type: 'UNUSED_NODE', message: `Node “${n.id}” (${n.type}) is not connected to anything.`, nodeId: n.id, hint: 'Remove it or connect it.' });
    } else if (connected.has(n.id) && !feeds.has(n.id) && !outputNodes.has(n.id)) {
      errors.push({ type: 'DEAD_END', message: `Node “${n.id}” (${n.type}) computes a value nobody uses (no outgoing connection and not an output).`, nodeId: n.id, hint: 'Remove it, connect it onward, or list it in "outputs".' });
    }
  }
  const depth = graphDepth(nodes.map((n) => n.id), compiled.validEdges);
  if (Number.isFinite(depth) && depth > limits.maxDepth) {
    errors.push({ type: 'LIMIT_EXCEEDED', message: `The longest chain has ${depth} nodes; the limit is ${limits.maxDepth}.` });
  }
  for (const d of compiled.diagnostics) {
    if (d.severity === 'warning' && d.code !== 'UPSTREAM_INACTIVE' && d.code !== 'MISSING_TYPE_EDGE' && !d.paramId) warnings.push(d.message);
  }

  return result(dedupe(errors), warnings, { draft, graph });
}

function dedupe(errors: ValidationError[]): ValidationError[] {
  const seen = new Set<string>();
  return errors.filter((e) => {
    const key = `${e.type}|${e.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Validate a Node Lab graph (e.g. `currentGraph`) with the same rules. */
export function validateGraph(graph: Graph, outputs: readonly GraphOutput[], catalog: NodeCatalog, limits: Limits = DEFAULT_LIMITS): ValidationResult {
  return validateResponse(
    {
      version: SUPPORTED_VERSIONS[0],
      graph: { nodes: graph.nodes.map((n) => ({ id: n.id, type: n.type, params: n.params })), edges: graph.edges },
      outputs,
    },
    catalog,
    limits,
  );
}

/** Resolve the ports a node has with given settings (used by prompts and the UI). */
export function portsOf(entry: CatalogEntry, catalog: NodeCatalog, params: Readonly<Record<string, unknown>>): { inputs: string[]; outputs: string[] } {
  const def = catalog.registry.get(entry.id);
  if (!def) return { inputs: [], outputs: [] };
  const p = validateParams(def, params).params;
  return { inputs: resolveInputs(def.inputs, p).map((x) => `${x.id}:${x.type}`), outputs: resolveOutputs(def.outputs, p).map((x) => `${x.id}:${x.type}`) };
}

/** One line per error, for prompts, CLIs and logs. */
export function formatErrors(errors: readonly ValidationError[]): string {
  return errors
    .map((e, i) => {
      const where = [e.nodeId && `node ${e.nodeId}`, e.edgeId && `connection ${e.edgeId}`, e.path].filter(Boolean).join(', ');
      return `${i + 1}. [${e.type}] ${e.message}${where ? ` (${where})` : ''}${e.hint ? ` Fix: ${e.hint}` : ''}`;
    })
    .join('\n');
}
