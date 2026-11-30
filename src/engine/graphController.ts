/**
 * GraphController — runs the document's node graph on the Node Lab runtime
 * and turns sink nodes into scene property overrides.
 *
 *  - Evaluation (topological order, cycle rejection, dirty-checking cache,
 *    triggers, time, per-node state) is the Node Lab runtime, unchanged.
 *  - Sinks: after each step, the inputs of every active sink node are
 *    gathered exactly like the runtime does (connected output, converted,
 *    or the inline value) and applied through SINK_APPLY.
 *  - Debug: per-node outputs, diagnostics, per-node evaluate time and the
 *    whole-frame time, for the editor overlay.
 */
import type { NodeGraph } from '../core/document/types';
import {
  convertValue,
  createRuntime,
  isValueOfType,
  zeroOf,
  type CompiledNode,
  type Diagnostic,
  type Graph,
  type GraphRuntime,
  type Value,
  type Values,
} from './lab';
import { createAppRegistry } from './registry';
import { SINK_APPLY } from './nodes';
import type { AppInput } from './appInput';
import type { Overrides } from '../runtime/properties';

export function toLabGraph(graph: NodeGraph): Graph {
  return {
    nodes: graph.nodes.map((n) => ({ ...n, params: { ...n.params } })),
    edges: graph.edges.map((e) => ({ ...e })),
  };
}

export interface FrameStats {
  frame: number;
  /** Whole step time (ms). */
  ms: number;
  evaluated: readonly string[];
}

export class GraphController {
  private recording: number[] | null = null;
  private readonly registry = createAppRegistry(() => {
    const rec = this.recording;
    return rec ? (ms) => rec.push(ms) : null;
  });
  private runtime: GraphRuntime;
  private source: NodeGraph | null = null;
  private readonly nodeMs = new Map<string, number>();
  private stats: FrameStats = { frame: 0, ms: 0, evaluated: [] };

  constructor(graph: NodeGraph = { nodes: [], edges: [], comments: [] }) {
    this.source = graph;
    this.runtime = createRuntime(this.registry, toLabGraph(graph));
  }

  /** Follow the document graph. Same object → no work; node state survives edits. */
  setGraph(graph: NodeGraph): void {
    if (graph === this.source) return;
    this.source = graph;
    this.runtime.setGraph(toLabGraph(graph));
  }

  /** Restart every node's state (Stop / reload). */
  reset(): void {
    this.runtime = createRuntime(this.registry, toLabGraph(this.source ?? { nodes: [], edges: [], comments: [] }));
    this.nodeMs.clear();
  }

  /** Advance one frame; returns the overrides produced by sink nodes. */
  step(delta: number, input: AppInput): Overrides {
    this.recording = [];
    const t0 = performance.now();
    const report = this.runtime.step({ delta, input });
    const ms = performance.now() - t0;
    const durations = this.recording;
    this.recording = null;
    report.evaluated.forEach((id, i) => this.nodeMs.set(id, durations[i] ?? 0));
    this.stats = { frame: report.frame, ms, evaluated: report.evaluated };
    return this.applySinks();
  }

  private gather(node: CompiledNode): Values {
    const compiled = this.runtime.compiled();
    const values: Record<string, Value> = {};
    for (const port of node.inputs) {
      const inc = node.incoming.get(port.id);
      if (inc) {
        const src = compiled.nodes.get(inc.edge.source);
        const raw = src?.active ? this.runtime.getOutput(inc.edge.source, inc.edge.sourcePort) : undefined;
        values[port.id] = raw === undefined ? zeroOf(inc.toType) : convertValue(raw, inc.fromType, inc.toType);
      } else {
        const inline = node.params[port.id];
        values[port.id] = isValueOfType(inline, port.type) ? inline : zeroOf(port.type);
      }
    }
    return values;
  }

  private applySinks(): Overrides {
    const out: Overrides = new Map();
    const compiled = this.runtime.compiled();
    for (const id of compiled.order) {
      const node = compiled.nodes.get(id);
      if (!node?.active || node.def?.kind !== 'sink') continue;
      const apply = SINK_APPLY.get(node.type);
      if (apply) apply(this.gather(node), node.params, out);
    }
    return out;
  }

  outputs(nodeId: string): Values | undefined {
    return this.runtime.getOutputs(nodeId);
  }

  /** Inputs a node currently receives (for sinks and the inspector). */
  inputs(nodeId: string): Values | undefined {
    const node = this.runtime.compiled().nodes.get(nodeId);
    return node?.active ? this.gather(node) : undefined;
  }

  diagnostics(): Diagnostic[] {
    return this.runtime.diagnostics();
  }

  nodeTime(nodeId: string): number | undefined {
    return this.nodeMs.get(nodeId);
  }

  frameStats(): FrameStats {
    return this.stats;
  }

  /** Ids of edges the compiler rejected, with the reason code. */
  rejectedEdges(): ReadonlyMap<string, string> {
    return new Map(this.runtime.compiled().rejected.map((r) => [r.edge.id, r.code]));
  }

  isActive(nodeId: string): boolean {
    return this.runtime.compiled().nodes.get(nodeId)?.active ?? false;
  }
}
