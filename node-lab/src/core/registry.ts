/**
 * Node registry: the single source of truth for node definitions
 * (NODE_SYSTEM §11.3 rule 1). Registration validates the definition, so an
 * incomplete node can never reach a palette.
 */
import { CATEGORIES, NODE_KINDS, PORT_TYPES } from './types.ts';
import type {
  AnyNodeDefinition,
  Category,
  InputPortSpec,
  OutputPortSpec,
  ParamSpec,
  PortTypeSpec,
} from './types.ts';
import { HEX_COLOR } from './params.ts';
import { isParamTyped } from './ports.ts';
import { isValueOfType } from './values.ts';

export class DuplicateNodeTypeError extends Error {
  readonly nodeType: string;
  constructor(nodeType: string) {
    super(`A node with type “${nodeType}” is already registered.`);
    this.name = 'DuplicateNodeTypeError';
    this.nodeType = nodeType;
  }
}

export class InvalidNodeDefinitionError extends Error {
  readonly problems: readonly string[];
  constructor(nodeType: string, problems: readonly string[]) {
    super(`Invalid node definition “${nodeType}”:\n- ${problems.join('\n- ')}`);
    this.name = 'InvalidNodeDefinitionError';
    this.problems = problems;
  }
}

const TYPE_ID = /^(input|d3|animation|effects|logic|output)\.[a-z][A-Za-z0-9]*$/;
const PORT_ID = /^[a-z][A-Za-z0-9]*$/;

function checkPortType(
  spec: PortTypeSpec,
  where: string,
  params: readonly ParamSpec[],
  problems: string[],
): void {
  if (!isParamTyped(spec)) {
    if (!PORT_TYPES.includes(spec)) problems.push(`${where}: unknown port type “${String(spec)}”`);
    return;
  }
  const param = params.find((p) => p.id === spec.param);
  if (!param || param.control !== 'select') {
    problems.push(`${where}: type depends on “${spec.param}”, which is not a select param`);
    return;
  }
  for (const opt of param.options) {
    const t = spec.map[String(opt.value)];
    if (!t || !PORT_TYPES.includes(t)) problems.push(`${where}: no valid port type for option “${String(opt.value)}”`);
  }
}

function checkPorts(
  ports: readonly (InputPortSpec | OutputPortSpec)[],
  kind: 'input' | 'output',
  def: AnyNodeDefinition,
  problems: string[],
): void {
  const seen = new Set<string>();
  for (const p of ports) {
    const where = `${kind} “${p.id}”`;
    if (!PORT_ID.test(p.id)) problems.push(`${where}: id must be camelCase letters/digits`);
    if (seen.has(p.id)) problems.push(`${where}: duplicate ${kind} id`);
    seen.add(p.id);
    if (!p.label) problems.push(`${where}: missing label`);
    checkPortType(p.type, where, def.params, problems);
    if (p.visibleWhen && !def.params.some((q) => q.id === p.visibleWhen?.param)) {
      problems.push(`${where}: visibleWhen refers to unknown param “${p.visibleWhen.param}”`);
    }
    if (kind === 'input') {
      const ip = p as InputPortSpec;
      if (ip.required && ip.default !== undefined) problems.push(`${where}: required inputs cannot have an inline default`);
      if (!ip.required && ip.default !== undefined && !isParamTyped(ip.type)) {
        const ok =
          isValueOfType(ip.default, ip.type) ||
          (typeof ip.default === 'number' && ['vec2', 'vec3', 'vec4'].includes(ip.type));
        if (!ok) problems.push(`${where}: default does not match type ${ip.type}`);
      }
    }
  }
}

function checkParam(p: ParamSpec, problems: string[]): void {
  const where = `param “${p.id}”`;
  if (!PORT_ID.test(p.id)) problems.push(`${where}: id must be camelCase letters/digits`);
  if (!p.label) problems.push(`${where}: missing label`);
  switch (p.control) {
    case 'number':
    case 'slider':
      if (!Number.isFinite(p.default)) problems.push(`${where}: default must be finite`);
      if (p.min !== undefined && p.max !== undefined && p.min > p.max) problems.push(`${where}: min > max`);
      if (p.min !== undefined && p.default < p.min) problems.push(`${where}: default below min`);
      if (p.max !== undefined && p.default > p.max) problems.push(`${where}: default above max`);
      if (p.integer && !Number.isInteger(p.default)) problems.push(`${where}: default must be an integer`);
      break;
    case 'select':
      if (p.options.length === 0) problems.push(`${where}: select needs options`);
      if (!p.options.some((o) => o.value === p.default)) problems.push(`${where}: default is not one of the options`);
      if (new Set(p.options.map((o) => o.value)).size !== p.options.length) problems.push(`${where}: duplicate options`);
      break;
    case 'color':
      if (!HEX_COLOR.test(p.default)) problems.push(`${where}: default must be #rrggbb or #rrggbbaa`);
      break;
    case 'text':
      if (p.pattern !== undefined && !new RegExp(`^(?:${p.pattern})$`).test(p.default)) {
        problems.push(`${where}: default does not match pattern`);
      }
      break;
    case 'toggle':
      break;
  }
}

/** Return every problem with a definition (empty = valid). */
export function validateDefinition(def: AnyNodeDefinition): string[] {
  const problems: string[] = [];
  if (!TYPE_ID.test(def.type)) problems.push('type must look like “<category>.<camelCaseName>”');
  if (!CATEGORIES.includes(def.category)) problems.push(`unknown category “${String(def.category)}”`);
  else if (!def.type.startsWith(`${def.category}.`)) problems.push(`type must start with its category “${def.category}.”`);
  if (!NODE_KINDS.includes(def.kind)) problems.push(`unknown kind “${String(def.kind)}”`);
  if (!Number.isInteger(def.typeVersion) || def.typeVersion < 1) problems.push('typeVersion must be an integer ≥ 1');
  if (def.typeVersion > 1 && !def.migrate) problems.push('typeVersion > 1 requires migrate()');
  if (!def.label) problems.push('missing label');
  if (!def.description) problems.push('missing description');
  if (!def.icon) problems.push('missing icon');
  if (typeof def.evaluate !== 'function') problems.push('missing evaluate()');
  if (!def.docs?.whenToUse || !def.docs?.example) problems.push('docs.whenToUse and docs.example are required');
  if (def.category === 'input' && def.inputs.length > 0) problems.push('input nodes have no inputs (NODE_SYSTEM §3)');
  if (def.kind === 'sink' && def.outputs.length > 0) problems.push('sink nodes have no outputs (NODE_SYSTEM §3)');
  if (def.kind !== 'sink' && def.outputs.length === 0) problems.push('a non-sink node needs at least one output');

  const paramIds = new Set<string>();
  for (const p of def.params) {
    if (paramIds.has(p.id)) problems.push(`param “${p.id}”: duplicate id`);
    paramIds.add(p.id);
    checkParam(p, problems);
  }
  checkPorts(def.inputs, 'input', def, problems);
  checkPorts(def.outputs, 'output', def, problems);
  for (const ip of def.inputs) {
    if (paramIds.has(ip.id)) problems.push(`input “${ip.id}”: id collides with a param (inline values share params)`);
  }
  return problems;
}

/** Data-only description of a node (no functions) — used by the manifest. */
export interface NodeMetadata {
  readonly type: string;
  readonly typeVersion: number;
  readonly category: Category;
  readonly kind: string;
  readonly label: string;
  readonly description: string;
  readonly icon: string;
  readonly keywords: readonly string[];
  readonly provisional?: string;
  readonly inputs: readonly InputPortSpec[];
  readonly outputs: readonly OutputPortSpec[];
  readonly params: readonly ParamSpec[];
}

export function toMetadata(def: AnyNodeDefinition): NodeMetadata {
  const meta: NodeMetadata = {
    type: def.type,
    typeVersion: def.typeVersion,
    category: def.category,
    kind: def.kind,
    label: def.label,
    description: def.description,
    icon: def.icon,
    keywords: def.keywords ?? [],
    inputs: def.inputs,
    outputs: def.outputs,
    params: def.params,
    ...(def.provisional ? { provisional: def.provisional } : {}),
  };
  // Round-trip through JSON so the metadata is guaranteed function-free.
  return JSON.parse(JSON.stringify(meta)) as NodeMetadata;
}

export interface NodeRegistry {
  register(def: AnyNodeDefinition): void;
  get(type: string): AnyNodeDefinition | undefined;
  has(type: string): boolean;
  list(): AnyNodeDefinition[];
  byCategory(category: Category): AnyNodeDefinition[];
  search(query: string): AnyNodeDefinition[];
  versionOf(type: string): number | undefined;
  exportMetadata(): NodeMetadata[];
}

function searchText(def: AnyNodeDefinition): string {
  const ports = [...def.inputs, ...def.outputs].map((p) => p.label);
  return [def.type, def.label, def.description, ...(def.keywords ?? []), ...ports].join(' ').toLowerCase();
}

export function createRegistry(defs: readonly AnyNodeDefinition[] = []): NodeRegistry {
  const map = new Map<string, AnyNodeDefinition>();
  const sorted = (): AnyNodeDefinition[] => [...map.values()].sort((a, b) => a.type.localeCompare(b.type));

  const registry: NodeRegistry = {
    register(def) {
      if (map.has(def.type)) throw new DuplicateNodeTypeError(def.type);
      const problems = validateDefinition(def);
      if (problems.length > 0) throw new InvalidNodeDefinitionError(def.type, problems);
      map.set(def.type, def);
    },
    get: (type) => map.get(type),
    has: (type) => map.has(type),
    list: sorted,
    byCategory: (category) => sorted().filter((d) => d.category === category),
    search(query) {
      const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
      if (terms.length === 0) return sorted();
      return sorted().filter((d) => {
        const text = searchText(d);
        return terms.every((t) => text.includes(t));
      });
    },
    versionOf: (type) => map.get(type)?.typeVersion,
    exportMetadata: () => sorted().map(toMetadata),
  };
  for (const def of defs) registry.register(def);
  return registry;
}
