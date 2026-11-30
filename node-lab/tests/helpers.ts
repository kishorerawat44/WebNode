/**
 * Test helpers. `runNode` evaluates one definition the way the runtime does
 * (validated params, inline values for unconnected inputs); `graphOf` builds
 * graphs from the real library for integration tests.
 */
import { createInput } from '../src/core/input.ts';
import type { InputOverrides } from '../src/core/input.ts';
import { validateParams } from '../src/core/params.ts';
import { resolveInputs } from '../src/core/ports.ts';
import { createNode, connect } from '../src/core/serialization.ts';
import type { Graph, GraphEdge, GraphNode } from '../src/core/serialization.ts';
import { createNodeLibrary } from '../src/nodes/index.ts';
import type { EvalContext, EvalResult, NodeDefinition, NodeDiagnostic, ParamValue, Value } from '../src/core/types.ts';
import { zeroOf } from '../src/core/values.ts';

export const library = createNodeLibrary();

export interface RunOptions<S> {
  params?: Record<string, unknown>;
  inputs?: Record<string, Value>;
  ctx?: Partial<Omit<EvalContext, 'input'>> & { input?: InputOverrides };
  state?: S;
}

export interface RunResult extends EvalResult {
  readonly paramDiagnostics: NodeDiagnostic[];
}

export function runNode<S>(def: NodeDefinition<S>, opts: RunOptions<S> = {}): RunResult {
  const { params, diagnostics } = validateParams(def, opts.params ?? {});
  const values: Record<string, Value> = {};
  for (const port of resolveInputs(def.inputs, params)) {
    const provided = opts.inputs?.[port.id];
    const inline = params[port.id] as Value | undefined;
    values[port.id] = provided ?? inline ?? zeroOf(port.type);
  }
  const state = opts.state ?? (def.createState ? def.createState() : (undefined as S));
  const ctx: EvalContext = {
    time: opts.ctx?.time ?? 0,
    delta: opts.ctx?.delta ?? 1 / 60,
    frame: opts.ctx?.frame ?? 0,
    input: createInput(opts.ctx?.input),
  };
  return { ...def.evaluate(ctx, values, params, state), paramDiagnostics: diagnostics };
}

/** Build a graph: nodes as [id, type, params]; edges as "src.port -> dst.port". */
export function graphOf(
  nodes: [string, string, Record<string, ParamValue>?][],
  edges: string[] = [],
): Graph {
  const gn: GraphNode[] = nodes.map(([id, type, params]) => createNode(library, type, id, params ?? {}));
  const ge: GraphEdge[] = edges.map((spec, i) => {
    const m = /^(\w+)\.(\w+)\s*->\s*(\w+)\.(\w+)$/.exec(spec);
    if (!m) throw new Error(`bad edge spec ${spec}`);
    return connect(`e${i + 1}`, m[1] as string, m[2] as string, m[3] as string, m[4] as string);
  });
  return { nodes: gn, edges: ge };
}

export const codes = (diags: readonly { code: string }[]): string[] => diags.map((d) => d.code);
