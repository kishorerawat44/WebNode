/**
 * Import contract — what a future NODEWEB node registry (Phase 6) must
 * provide to import Node Lab nodes, and how an import is planned and applied.
 *
 * Nothing here touches the NODEWEB application. `HostRegistry` is the
 * interface the app's registry would implement; tests use a mock.
 * Future command: `pnpm nodeweb:import-nodes` (see NODEWEB_IMPORT_GUIDE.md).
 */
import type { AnyNodeDefinition, Category, NodeKind, PortType } from '../src/core/types.ts';
import type { Graph, GraphNode as LabGraphNode } from '../src/core/serialization.ts';
import { resolveInputs, resolveOutputs } from '../src/core/ports.ts';
import { defaultParams } from '../src/core/params.ts';

/** Version of this contract. Bump when the shape of HostRegistry or ImportPlan changes. */
export const IMPORT_CONTRACT_VERSION = 1;

/** What the host already has registered for a type id. */
export interface HostNodeInfo {
  readonly type: string;
  readonly typeVersion: number;
  /** Stable signature of the ports/params (see `signatureOf`); lets the host detect silent changes. */
  readonly signature: string;
}

/** Capabilities and contents of the NODEWEB registry that receives nodes. */
export interface HostRegistry {
  readonly contractVersion: number;
  readonly categories: readonly Category[];
  readonly portTypes: readonly PortType[];
  readonly kinds: readonly NodeKind[];
  /** Host features the lab nodes rely on (see REQUIRED_FEATURES). */
  readonly features: readonly string[];
  get(type: string): HostNodeInfo | undefined;
  register(def: AnyNodeDefinition): void;
}

/**
 * Host features every lab node relies on, mapped to the catalog decision that introduces them.
 * Hosts must list these in `features` to receive any node.
 */
export const REQUIRED_FEATURES: Readonly<Record<string, string>> = {
  typeVersion: 'ND-1 / G7: nodes store typeVersion and the host runs migrate() on load',
  inlineInputValues: 'G5: unconnected input values are stored in params[inputId]',
  paramTypedPorts: 'Blend/Switch/Split/Combine/Distance: port types chosen by a setting',
  diagnostics: 'Nodes return readable diagnostics that the host shows on the node',
};

export type ImportAction =
  | { kind: 'add'; type: string }
  | { kind: 'skip'; type: string; reason: string }
  | { kind: 'upgrade'; type: string; from: number; to: number }
  | { kind: 'conflict'; type: string; reason: string }
  | { kind: 'reject'; type: string; reason: string };

export interface ImportPlan {
  readonly contractVersion: number;
  readonly actions: readonly ImportAction[];
  /** Problems that block the whole import (host too old, features missing). */
  readonly blockers: readonly string[];
  readonly ok: boolean;
}

/** Ports, params and kind as a stable string — two definitions with the same signature are interchangeable. */
export function signatureOf(def: AnyNodeDefinition): string {
  return JSON.stringify({
    kind: def.kind,
    category: def.category,
    inputs: def.inputs.map((p) => [p.id, p.type, !!p.required, p.default ?? null, !!p.acceptsBroadcast]),
    outputs: def.outputs.map((p) => [p.id, p.type]),
    params: def.params.map((p) => [p.id, p.control, p.default]),
  });
}

/** Every concrete port type a definition can produce, over all values of its type-choosing settings. */
export function portTypesUsed(def: AnyNodeDefinition): Set<PortType> {
  const used = new Set<PortType>();
  const base = defaultParams(def);
  const variants: Record<string, unknown>[] = [base];
  for (const p of def.params) {
    if (p.control === 'select') for (const o of p.options) variants.push({ ...base, [p.id]: o.value });
  }
  for (const params of variants) {
    for (const port of [...resolveInputs(def.inputs, params as never), ...resolveOutputs(def.outputs, params as never)]) {
      used.add(port.type);
    }
  }
  return used;
}

export function planImport(defs: readonly AnyNodeDefinition[], host: HostRegistry): ImportPlan {
  const blockers: string[] = [];
  if (host.contractVersion !== IMPORT_CONTRACT_VERSION) {
    blockers.push(`Host speaks import contract v${host.contractVersion}; this package needs v${IMPORT_CONTRACT_VERSION}.`);
  }
  for (const [feature, why] of Object.entries(REQUIRED_FEATURES)) {
    if (!host.features.includes(feature)) blockers.push(`Host is missing feature “${feature}” (${why}).`);
  }

  const seen = new Set<string>();
  const actions: ImportAction[] = defs.map((def): ImportAction => {
    const type = def.type;
    if (seen.has(type)) return { kind: 'reject', type, reason: 'Duplicate type id in the package.' };
    seen.add(type);
    if (!host.categories.includes(def.category)) {
      return { kind: 'reject', type, reason: `Host has no category “${def.category}”.` };
    }
    if (!host.kinds.includes(def.kind)) return { kind: 'reject', type, reason: `Host cannot evaluate kind “${def.kind}”.` };
    const missing = [...portTypesUsed(def)].filter((t) => !host.portTypes.includes(t));
    if (missing.length) return { kind: 'reject', type, reason: `Host lacks port type(s): ${missing.join(', ')}.` };

    const existing = host.get(type);
    if (!existing) return { kind: 'add', type };
    if (existing.typeVersion > def.typeVersion) {
      return { kind: 'conflict', type, reason: `Host has newer v${existing.typeVersion}; package has v${def.typeVersion}. Never downgrade.` };
    }
    if (existing.typeVersion === def.typeVersion) {
      return existing.signature === signatureOf(def)
        ? { kind: 'skip', type, reason: 'Already registered (identical).' }
        : {
            kind: 'conflict',
            type,
            reason: `Same version v${def.typeVersion} but different ports/settings. Bump typeVersion and add migrate().`,
          };
    }
    if (!def.migrate) {
      return { kind: 'conflict', type, reason: `Upgrade v${existing.typeVersion} → v${def.typeVersion} needs migrate().` };
    }
    return { kind: 'upgrade', type, from: existing.typeVersion, to: def.typeVersion };
  });

  const ok = blockers.length === 0 && actions.every((a) => a.kind === 'add' || a.kind === 'skip' || a.kind === 'upgrade');
  return { contractVersion: IMPORT_CONTRACT_VERSION, actions, blockers, ok };
}

export interface ImportResult {
  readonly registered: readonly string[];
  readonly skipped: readonly string[];
}

/**
 * Apply a plan. All-or-nothing: refuses to register anything when the plan
 * is not ok, so a partial import can never leave the host half-updated.
 */
export function applyImport(plan: ImportPlan, defs: readonly AnyNodeDefinition[], host: HostRegistry): ImportResult {
  if (!plan.ok) {
    const problems = [...plan.blockers, ...plan.actions.filter((a) => 'reason' in a && a.kind !== 'skip').map((a) => `${a.type}: ${'reason' in a ? a.reason : ''}`)];
    throw new Error(`Import refused:\n- ${problems.join('\n- ')}`);
  }
  const registered: string[] = [];
  const skipped: string[] = [];
  for (const action of plan.actions) {
    const def = defs.find((d) => d.type === action.type);
    if (!def) throw new Error(`Import plan references unknown type ${action.type}.`);
    if (action.kind === 'skip') {
      skipped.push(action.type);
      continue;
    }
    host.register(def);
    registered.push(action.type);
  }
  return { registered, skipped };
}

/** NODEWEB schema-v1 graph node shape (src/core/document/types.ts). */
export interface AppGraphNode {
  id: string;
  type: string;
  category: Category;
  params: Record<string, unknown>;
  position: { x: number; y: number };
  collapsed: boolean;
}

/**
 * Convert a lab graph to the NODEWEB schema-v1 `nodeGraph` shape. Until ND-1
 * adds `typeVersion` to the app schema it is dropped; nodes above version 1
 * are reported so the caller can refuse instead of losing data.
 */
export function toAppNodeGraph(graph: Graph): { nodes: AppGraphNode[]; edges: Graph['edges']; versionLoss: string[] } {
  const versionLoss = graph.nodes.filter((n) => n.typeVersion > 1).map((n) => n.id);
  const nodes = graph.nodes.map(({ typeVersion: _typeVersion, ...rest }: LabGraphNode) => ({
    ...rest,
    params: { ...rest.params },
    position: { ...rest.position },
  }));
  return { nodes, edges: graph.edges.map((e) => ({ ...e })), versionLoss };
}
