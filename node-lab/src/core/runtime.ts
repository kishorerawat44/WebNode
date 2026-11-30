/**
 * Graph runtime (TD-004 rules 3–6, NODE_SYSTEM §11.5).
 *
 * Each `step()` walks the compiled order once:
 * - `source` nodes evaluate every step (they read the input snapshot);
 * - `frame` nodes evaluate every step until they report `settled` and their
 *   inputs stop changing;
 * - `value` / `event` nodes evaluate only when an input value changed
 *   (change cut-off: an unchanged upstream output does not propagate);
 * - a node that fired a trigger is re-evaluated on the next step so its
 *   trigger output returns to false (one-frame pulse, G9).
 *
 * No globals, no randomness, no timers: the same graph with the same inputs
 * and deltas produces the same outputs.
 */
import { compileGraph } from './compile.ts';
import type { CompiledGraph, CompiledNode } from './compile.ts';
import { createEmptyInput } from './input.ts';
import type { NodeRegistry } from './registry.ts';
import type { Graph } from './serialization.ts';
import type { Diagnostic, InputSnapshot, ParamValue, Value, Values } from './types.ts';
import { convertValue, isValueOfType, recordsEqual, sanitizeFinite, zeroOf } from './values.ts';

export interface StepOptions {
  /** Seconds since the previous step. Negative or non-finite values count as 0. */
  readonly delta: number;
  readonly input?: InputSnapshot;
}

export interface StepReport {
  readonly frame: number;
  /** Node ids evaluated during this step, in order. */
  readonly evaluated: readonly string[];
}

export interface GraphRuntime {
  step(options: StepOptions): StepReport;
  getOutputs(nodeId: string): Values | undefined;
  getOutput(nodeId: string, portId: string): Value | undefined;
  /** Compile-time + latest evaluation diagnostics. */
  diagnostics(): Diagnostic[];
  /** Update stored params (settings or inline values) and recompile. */
  setParams(nodeId: string, patch: Readonly<Record<string, ParamValue>>): void;
  /** Replace the whole graph, keeping per-node state for nodes whose type is unchanged. */
  setGraph(graph: Graph): void;
  graph(): Graph;
  compiled(): CompiledGraph;
}

interface NodeRuntimeState {
  type: string;
  state: unknown;
  lastInputs: Values | undefined;
  outputs: Values;
  settled: boolean;
  pulse: boolean;
  diagnostics: Diagnostic[];
}

function gatherInputs(node: CompiledNode, states: Map<string, NodeRuntimeState>, compiled: CompiledGraph): Values {
  const values: Record<string, Value> = {};
  for (const port of node.inputs) {
    const inc = node.incoming.get(port.id);
    if (inc) {
      const src = compiled.nodes.get(inc.edge.source);
      const srcState = states.get(inc.edge.source);
      const raw = src?.active ? srcState?.outputs[inc.edge.sourcePort] : undefined;
      values[port.id] = raw === undefined ? zeroOf(inc.toType) : convertValue(raw, inc.fromType, inc.toType);
    } else {
      const inline = node.params[port.id];
      values[port.id] = isValueOfType(inline, port.type) ? inline : zeroOf(port.type);
    }
  }
  return values;
}

export function createRuntime(registry: NodeRegistry, initial: Graph): GraphRuntime {
  let graph: Graph = structuredClone(initial);
  let compiled = compileGraph(graph, registry);
  const states = new Map<string, NodeRuntimeState>();
  let time = 0;
  let frame = 0;
  let forceAll = true;

  const syncStates = (): void => {
    const live = new Set(graph.nodes.map((n) => n.id));
    for (const id of states.keys()) if (!live.has(id)) states.delete(id);
    for (const n of graph.nodes) {
      const existing = states.get(n.id);
      if (existing && existing.type === n.type) continue;
      const node = compiled.nodes.get(n.id);
      states.set(n.id, {
        type: n.type,
        state: node?.def?.createState ? node.def.createState() : undefined,
        lastInputs: undefined,
        outputs: node?.zeroOutputs ?? {},
        settled: false,
        pulse: false,
        diagnostics: [],
      });
    }
  };
  syncStates();

  const recompile = (): void => {
    compiled = compileGraph(graph, registry);
    syncStates();
    forceAll = true;
  };

  const runtime: GraphRuntime = {
    step({ delta, input }) {
      const dt = Number.isFinite(delta) && delta > 0 ? delta : 0;
      time += dt;
      const ctx = { time, delta: dt, frame, input: input ?? createEmptyInput() };
      const evaluated: string[] = [];

      for (const id of compiled.order) {
        const node = compiled.nodes.get(id) as CompiledNode;
        const st = states.get(id) as NodeRuntimeState;
        if (!node.active || !node.def) {
          st.outputs = node.zeroOutputs;
          st.diagnostics = [];
          continue;
        }
        const inputs = gatherInputs(node, states, compiled);
        const inputsChanged = !recordsEqual(st.lastInputs, inputs);
        const kind = node.def.kind;
        const dirty =
          forceAll ||
          st.pulse ||
          inputsChanged ||
          // Input sources read the snapshot every step; constant sources evaluate once (§11.5).
          (kind === 'source' && node.def.category === 'input') ||
          (kind === 'frame' && !st.settled);
        if (!dirty) continue;

        let result;
        try {
          result = node.def.evaluate(ctx, inputs, node.params, st.state);
        } catch (err) {
          // Evaluators must not throw; if one does, keep the app alive and report it.
          st.outputs = node.zeroOutputs;
          st.lastInputs = inputs;
          st.pulse = false;
          st.diagnostics = [
            {
              severity: 'error',
              code: 'EVALUATION_FAILED',
              message: `“${node.def.label}” failed: ${(err as Error).message}`,
              nodeId: id,
            },
          ];
          evaluated.push(id);
          continue;
        }

        const outputs: Record<string, Value> = {};
        const diags: Diagnostic[] = (result.diagnostics ?? []).map((d) => ({ ...d, nodeId: id }));
        let pulse = false;
        for (const port of node.outputs) {
          let v = result.outputs[port.id];
          if (!isValueOfType(v, port.type)) {
            diags.push({
              severity: 'error',
              code: 'BAD_OUTPUT',
              message: `“${node.def.label}” produced an invalid value on “${port.label}”; using 0.`,
              nodeId: id,
              portId: port.id,
            });
            v = zeroOf(port.type);
          }
          const clean = sanitizeFinite(v);
          if (clean.replaced) {
            diags.push({
              severity: 'warning',
              code: 'NON_FINITE',
              message: `“${node.def.label}” produced a value that is not a finite number on “${port.label}”; using 0.`,
              nodeId: id,
              portId: port.id,
            });
          }
          outputs[port.id] = clean.value;
          if (port.type === 'trigger' && clean.value === true) pulse = true;
        }
        st.outputs = outputs;
        st.lastInputs = inputs;
        st.settled = result.settled === true;
        st.pulse = pulse;
        st.diagnostics = diags;
        evaluated.push(id);
      }

      forceAll = false;
      frame++;
      return { frame: frame - 1, evaluated };
    },
    getOutputs: (nodeId) => states.get(nodeId)?.outputs,
    getOutput: (nodeId, portId) => states.get(nodeId)?.outputs[portId],
    diagnostics: () => [...compiled.diagnostics, ...[...states.values()].flatMap((s) => s.diagnostics)],
    setParams(nodeId, patch) {
      const node = graph.nodes.find((n) => n.id === nodeId);
      if (!node) throw new Error(`No node with id “${nodeId}”.`);
      node.params = { ...node.params, ...patch };
      recompile();
    },
    setGraph(next) {
      graph = structuredClone(next);
      recompile();
    },
    graph: () => structuredClone(graph),
    compiled: () => compiled,
  };
  return runtime;
}

