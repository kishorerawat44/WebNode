/**
 * The NODEWEB node registry: every Node Lab node plus the app nodes, in one
 * Node Lab registry. Definitions are wrapped (not changed) to measure
 * per-node evaluation time for the editor's debug overlay.
 */
import { ALL_NODES, createRegistry, type AnyNodeDefinition, type NodeRegistry } from './lab';
import { APP_NODES } from './nodes';

/** Every node definition available in NODEWEB (lab nodes first). */
export const NODEWEB_NODES: readonly AnyNodeDefinition[] = [...ALL_NODES, ...APP_NODES];

/** Receives the duration (ms) of every evaluate() call, in evaluation order. */
export type TimingSink = (ms: number) => void;

function timed(def: AnyNodeDefinition, sink: () => TimingSink | null): AnyNodeDefinition {
  return {
    ...def,
    evaluate(ctx, inputs, params, state) {
      const record = sink();
      if (!record) return def.evaluate(ctx, inputs, params, state);
      const t0 = performance.now();
      try {
        return def.evaluate(ctx, inputs, params, state);
      } finally {
        record(performance.now() - t0);
      }
    },
  };
}

/** A registry with timing hooks. `timing()` returns the current sink (or null). */
export function createAppRegistry(timing: () => TimingSink | null = () => null): NodeRegistry {
  return createRegistry(NODEWEB_NODES.map((def) => timed(def, timing)));
}

let shared: NodeRegistry | null = null;

/** Untimed registry for metadata lookups (palette, inspector, AI catalog). */
export function nodeRegistry(): NodeRegistry {
  if (!shared) shared = createRegistry(NODEWEB_NODES);
  return shared;
}

export const CATEGORY_LABELS: Readonly<Record<string, string>> = {
  input: 'Input',
  d3: '3D',
  animation: 'Animation',
  effects: 'Effects',
  logic: 'Logic & Math',
  output: 'Output',
};

export const CATEGORY_COLORS: Readonly<Record<string, string>> = {
  input: '#3fb6a8',
  d3: '#6c8cff',
  animation: '#e0a43b',
  effects: '#c86bd8',
  logic: '#8a93a6',
  output: '#e2604f',
};

export const PORT_COLORS: Readonly<Record<string, string>> = {
  float: '#9aa3b5',
  bool: '#e2604f',
  vec2: '#3fb6a8',
  vec3: '#6c8cff',
  vec4: '#c86bd8',
  trigger: '#e0a43b',
};
