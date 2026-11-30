/**
 * Tiny graph builder used by the examples: nodes as [id, type, params],
 * edges as "source.port -> target.port". Every node is created through the
 * registry, so unknown types or bad params fail loudly.
 */
import type { NodeRegistry } from '../core/registry.ts';
import { connect, createNode } from '../core/serialization.ts';
import type { Graph } from '../core/serialization.ts';
import type { ParamValue } from '../core/types.ts';

export type NodeSpec = readonly [id: string, type: string, params?: Record<string, ParamValue>];

export function buildGraph(registry: NodeRegistry, nodes: readonly NodeSpec[], edges: readonly string[]): Graph {
  return {
    nodes: nodes.map(([id, type, params]) => createNode(registry, type, id, params ?? {})),
    edges: edges.map((spec, i) => {
      const m = /^(\w+)\.(\w+)\s*->\s*(\w+)\.(\w+)$/.exec(spec);
      if (!m) throw new Error(`Bad edge “${spec}”: expected "source.port -> target.port".`);
      return connect(`e${i + 1}`, m[1] as string, m[2] as string, m[3] as string, m[4] as string);
    }),
  };
}

export interface Example {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  /** Mermaid flowchart of the graph. */
  readonly mermaid: string;
  build(registry: NodeRegistry): Graph;
}
