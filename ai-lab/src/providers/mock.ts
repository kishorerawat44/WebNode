/**
 * Mock AI provider — deterministic, offline, no API key.
 *
 * It behaves like a well-behaved LLM that follows the engine's graph plan:
 * it reads the "## Graph plan" JSON block from the prompt it receives (the
 * same text a real model gets) and answers with that graph in the response
 * format. When there is no plan it answers `unsupported`.
 *
 * Test controls:
 * - `faults`: deliberate mistakes injected into the first `faultyResponses`
 *   answers (default 1), so validation and repair can be exercised;
 * - `stubborn: true`: inject the faults into every answer (repair failure);
 * - `script`: fixed answers returned in order (the last one repeats).
 *
 * Repair requests ("## Validation feedback" in the last message) are
 * answered by re-reading the plan and answering again; faults only apply to
 * the faulty responses. The mock does not reason about the errors — that is
 * what a real model is for. It exists so the engine's loop can be tested.
 */
import { PLAN_HEADING, REPAIR_HEADING } from '../prompts/markers.ts';
import type { AIProvider, ChatMessage, CompletionRequest, CompletionResponse } from './types.ts';

export type MockFault =
  | 'unknown-node'
  | 'wrong-port'
  | 'type-mismatch'
  | 'missing-required'
  | 'duplicate-id'
  | 'cycle'
  | 'bad-param'
  | 'extra-node'
  | 'malformed-json'
  | 'prose'
  | 'script-injection'
  | 'too-many-nodes'
  | 'no-outputs';

export const MOCK_FAULTS: readonly MockFault[] = [
  'unknown-node', 'wrong-port', 'type-mismatch', 'missing-required', 'duplicate-id', 'cycle', 'bad-param',
  'extra-node', 'malformed-json', 'prose', 'script-injection', 'too-many-nodes', 'no-outputs',
];

export interface MockOptions {
  readonly faults?: readonly MockFault[];
  readonly faultyResponses?: number;
  readonly stubborn?: boolean;
  readonly script?: readonly string[];
}

export interface MockProvider extends AIProvider {
  /** Requests received, for assertions in tests. */
  readonly requests: CompletionRequest[];
}

interface DraftNode {
  id: string;
  type: string;
  params: Record<string, unknown>;
}
interface DraftEdge {
  id: string;
  source: string;
  sourcePort: string;
  target: string;
  targetPort: string;
}
interface PlanShape {
  title: string;
  graph: { nodes: DraftNode[]; edges: DraftEdge[] };
  outputs: { nodeId: string; port: string; label: string }[];
  notes: string[];
}

/** Read the plan JSON block the engine put in the first user message. */
export function readPlanFromMessages(messages: readonly ChatMessage[]): PlanShape | null {
  const first = messages.find((m) => m.role === 'user');
  if (!first) return null;
  const at = first.content.indexOf(PLAN_HEADING);
  if (at < 0) return null;
  const block = /```json\n([\s\S]*?)\n```/.exec(first.content.slice(at));
  if (!block) return null;
  try {
    const parsed = JSON.parse(block[1] as string) as PlanShape | { none: true };
    return 'graph' in parsed ? parsed : null;
  } catch {
    return null;
  }
}

function applyFault(fault: MockFault, draft: { graph: PlanShape['graph']; outputs: PlanShape['outputs'] }): string | null {
  const { nodes, edges } = draft.graph;
  const first = edges[0];
  switch (fault) {
    case 'unknown-node': {
      const target = nodes.find((n) => edges.some((e) => e.target === n.id));
      if (target) target.type = 'logic.magicBlend';
      return null;
    }
    case 'wrong-port':
      if (first) first.targetPort = `${first.targetPort}Value`;
      return null;
    case 'type-mismatch':
      if (first) {
        nodes.push({ id: 'gate', type: 'logic.not', params: {} });
        edges.push({ id: 'eGate', source: first.source, sourcePort: first.sourcePort, target: 'gate', targetPort: 'value' });
        draft.outputs.push({ nodeId: 'gate', port: 'result', label: 'gate' });
      }
      return null;
    case 'missing-required':
      edges.shift();
      return null;
    case 'duplicate-id':
      if (nodes[1] && nodes[0]) nodes[1].id = nodes[0].id;
      return null;
    case 'cycle': {
      const last = edges[edges.length - 1];
      if (first && last && edges.length > 1) {
        edges.push({ id: 'eLoop', source: last.target, sourcePort: 'value', target: first.target, targetPort: first.targetPort });
        const lastEdge = edges[edges.length - 1] as DraftEdge;
        // feed back into the first processing node's input to close a loop
        lastEdge.targetPort = first.targetPort;
        edges.splice(0, 1);
      }
      return null;
    }
    case 'bad-param':
      if (nodes[0]) nodes[0].params = { ...nodes[0].params, speedFactor: 3 };
      return null;
    case 'extra-node':
      nodes.push({ id: 'unused', type: 'logic.number', params: { value: 7 } });
      return null;
    case 'script-injection':
      if (nodes[0]) nodes[0].params = { ...nodes[0].params, label: '<script>alert(1)</script>' };
      return null;
    case 'too-many-nodes':
      for (let i = 0; i < 60; i++) nodes.push({ id: `n${i}`, type: 'logic.number', params: {} });
      return null;
    case 'no-outputs':
      draft.outputs.length = 0;
      return null;
    case 'malformed-json':
      return '{"version": 1, "graph": {"nodes": [';
    case 'prose':
      return 'PROSE';
  }
}

function respond(plan: PlanShape | null, faults: readonly MockFault[]): string {
  if (!plan) {
    return JSON.stringify({
      version: 1,
      unsupported: true,
      explanation: 'No graph plan was provided and the mock provider does not invent graphs. The request may need nodes that are not in the catalog.',
    });
  }
  const draft = structuredClone({ graph: plan.graph, outputs: plan.outputs });
  let raw: string | null = null;
  for (const f of faults) raw = applyFault(f, draft) ?? raw;
  const body = JSON.stringify({ version: 1, graph: draft.graph, outputs: draft.outputs, explanation: `${plan.title}. ${plan.notes.join(' ')}`.trim() }, null, 2);
  if (raw === 'PROSE') return `Sure! Here is the graph you asked for:\n${body}\nLet me know if you need anything else.`;
  return raw ?? body;
}

export function createMockProvider(options: MockOptions = {}): MockProvider {
  const requests: CompletionRequest[] = [];
  const faulty = options.faultyResponses ?? 1;
  return {
    id: 'mock',
    label: 'Mock (deterministic, offline)',
    requests,
    async complete(req: CompletionRequest): Promise<CompletionResponse> {
      if (req.signal?.aborted) throw new Error('aborted');
      const index = requests.length;
      requests.push(req);
      if (options.script?.length) {
        return { text: options.script[Math.min(index, options.script.length - 1)] as string, model: 'mock-script' };
      }
      const isRepair = req.messages[req.messages.length - 1]?.content.includes(REPAIR_HEADING) ?? false;
      const useFaults = options.stubborn || index < faulty ? (options.faults ?? []) : [];
      return { text: respond(readPlanFromMessages(req.messages), useFaults), model: isRepair ? 'mock-repair' : 'mock-plan' };
    },
  };
}
