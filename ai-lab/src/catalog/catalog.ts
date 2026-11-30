/**
 * Node catalog intelligence: a plain-data description of every node in the
 * registry, built dynamically (never hard-coded), plus the connection rules.
 * This is what the AI is allowed to use — nothing outside it.
 */
import { PORT_TYPES, canConnect, defaultParams, isParamTyped, portTypeLabel } from './nodeLab.ts';
import type { AnyNodeDefinition, NodeRegistry, ParamSpec, PortType, PortTypeSpec } from './nodeLab.ts';

/** A port type, or a type chosen by a setting (e.g. Blend's `valueType`). */
export type CatalogPortType =
  | { readonly kind: 'fixed'; readonly type: PortType }
  | { readonly kind: 'byParam'; readonly param: string; readonly map: Readonly<Record<string, PortType>> };

export interface CatalogPort {
  readonly id: string;
  readonly label: string;
  readonly type: CatalogPortType;
  readonly required: boolean;
  /** Inline value used while unconnected (optional inputs only). */
  readonly default?: unknown;
  readonly acceptsBroadcast?: boolean;
  /** Present when the port only exists for some settings. */
  readonly visibleWhen?: { readonly param: string; readonly in: readonly (string | number | boolean)[] };
}

export interface CatalogParam {
  readonly id: string;
  readonly label: string;
  readonly control: ParamSpec['control'];
  readonly default: unknown;
  readonly min?: number;
  readonly max?: number;
  readonly integer?: boolean;
  readonly options?: readonly (string | number)[];
  readonly pattern?: string;
  readonly description?: string;
  /**
   * The AI must state this setting explicitly: it chooses port types
   * (valueType / size), so leaving it to the default is a common cause of
   * type errors.
   */
  readonly requiredInAI: boolean;
}

export interface CatalogEntry {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly kind: string;
  readonly typeVersion: number;
  readonly description: string;
  readonly whenToUse: string;
  readonly example: string;
  readonly keywords: readonly string[];
  readonly provisional?: string;
  readonly inputs: readonly CatalogPort[];
  readonly outputs: readonly CatalogPort[];
  readonly params: readonly CatalogParam[];
}

export interface NodeCatalog {
  readonly entries: readonly CatalogEntry[];
  readonly registry: NodeRegistry;
  get(id: string): CatalogEntry | undefined;
  has(id: string): boolean;
  /** Connection rule between two concrete port types (same rule as the Node Lab compiler). */
  connection(from: PortType, to: PortType, acceptsBroadcast?: boolean): { ok: boolean; reason?: string };
}

function portType(spec: PortTypeSpec): CatalogPortType {
  return isParamTyped(spec) ? { kind: 'byParam', param: spec.param, map: { ...spec.map } } : { kind: 'fixed', type: spec as PortType };
}

function describeParam(p: ParamSpec, typeSelectors: ReadonlySet<string>): CatalogParam {
  const base = {
    id: p.id,
    label: p.label,
    control: p.control,
    default: p.default,
    requiredInAI: typeSelectors.has(p.id),
    ...(p.description ? { description: p.description } : {}),
  };
  switch (p.control) {
    case 'number':
    case 'slider':
      return {
        ...base,
        ...(p.min !== undefined ? { min: p.min } : {}),
        ...(p.max !== undefined ? { max: p.max } : {}),
        ...(p.integer ? { integer: true } : {}),
      };
    case 'select':
      return { ...base, options: p.options.map((o) => o.value) };
    case 'text':
      return { ...base, ...(p.pattern ? { pattern: p.pattern } : {}) };
    default:
      return base;
  }
}

export function describeNode(def: AnyNodeDefinition): CatalogEntry {
  const defaults = defaultParams(def);
  const typeSelectors = new Set<string>();
  for (const port of [...def.inputs, ...def.outputs]) if (isParamTyped(port.type)) typeSelectors.add((port.type as { param: string }).param);
  return {
    id: def.type,
    name: def.label,
    category: def.category,
    kind: def.kind,
    typeVersion: def.typeVersion,
    description: def.description,
    whenToUse: def.docs.whenToUse,
    example: def.docs.example,
    keywords: [...(def.keywords ?? [])],
    ...(def.provisional ? { provisional: def.provisional } : {}),
    inputs: def.inputs.map((p) => ({
      id: p.id,
      label: p.label,
      type: portType(p.type),
      required: !!p.required,
      ...(p.required ? {} : { default: defaults[p.id] }),
      ...(p.acceptsBroadcast ? { acceptsBroadcast: true } : {}),
      ...(p.visibleWhen ? { visibleWhen: { param: p.visibleWhen.param, in: [...p.visibleWhen.in] } } : {}),
    })),
    outputs: def.outputs.map((p) => ({
      id: p.id,
      label: p.label,
      type: portType(p.type),
      required: false,
      ...(p.visibleWhen ? { visibleWhen: { param: p.visibleWhen.param, in: [...p.visibleWhen.in] } } : {}),
    })),
    params: def.params.map((p) => describeParam(p, typeSelectors)),
  };
}

/** Build the catalog from a registry. Call again after the registry changes. */
export function buildCatalog(registry: NodeRegistry): NodeCatalog {
  const entries = registry.list().map(describeNode);
  const byId = new Map(entries.map((e) => [e.id, e]));
  return {
    entries,
    registry,
    get: (id) => byId.get(id),
    has: (id) => byId.has(id),
    connection: (from, to, acceptsBroadcast = false) => canConnect(from, to, acceptsBroadcast),
  };
}

/** Human-readable port type, e.g. "vec2" or "valueType: float|vec2|vec3|vec4". */
export function portTypeText(t: CatalogPortType): string {
  if (t.kind === 'fixed') return t.type;
  return `${t.param}: ${Object.entries(t.map).map(([k, v]) => (k === v ? v : `${k}→${v}`)).join('|')}`;
}

/** Every allowed implicit conversion between different types, from the Node Lab rule. */
export function conversionRules(): string[] {
  const rules: string[] = [];
  for (const from of PORT_TYPES) {
    for (const to of PORT_TYPES) {
      if (from === to) continue;
      if (canConnect(from, to, false).ok) rules.push(`${from} → ${to}`);
      else if (canConnect(from, to, true).ok) rules.push(`${from} → ${to} (only into inputs marked "broadcast")`);
    }
  }
  return rules;
}

export { portTypeLabel };
