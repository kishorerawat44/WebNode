/**
 * Port typing and connection rules (NODE_SYSTEM §5 + proposed §11.4).
 *
 * | From → To            | Rule                                              |
 * |----------------------|---------------------------------------------------|
 * | same type            | allowed                                           |
 * | bool → float         | implicit, true = 1 / false = 0                    |
 * | trigger → float      | 1 during the firing frame, else 0                 |
 * | trigger → bool       | true during the firing frame                      |
 * | float → vec2/3/4     | broadcast, only into ports flagged acceptsBroadcast |
 * | anything else        | rejected (use Compare, Split/Combine Vector …)    |
 */
import type {
  InputPortSpec,
  OutputPortSpec,
  ParamValues,
  PortType,
  PortTypeSpec,
  VisibleWhen,
} from './types.ts';
import { vectorSize } from './values.ts';

export interface ConnectionCheck {
  readonly ok: boolean;
  readonly reason?: string;
}

const TYPE_LABEL: Record<PortType, string> = {
  float: 'Number',
  bool: 'Boolean',
  vec2: 'Vector 2',
  vec3: 'Vector 3',
  vec4: 'Vector 4 / Colour',
  trigger: 'Trigger',
};

export function portTypeLabel(type: PortType): string {
  return TYPE_LABEL[type];
}

export function canConnect(from: PortType, to: PortType, acceptsBroadcast = false): ConnectionCheck {
  if (from === to) return { ok: true };
  if (to === 'float' && (from === 'bool' || from === 'trigger')) return { ok: true };
  if (from === 'trigger' && to === 'bool') return { ok: true };
  if (from === 'float' && vectorSize(to) > 0) {
    return acceptsBroadcast
      ? { ok: true }
      : {
          ok: false,
          reason: `A ${TYPE_LABEL.float} can't be connected to this ${TYPE_LABEL[to]} input. Use Combine Vector.`,
        };
  }
  if (from === 'float' && to === 'bool') {
    return { ok: false, reason: 'Numbers are not converted to Booleans automatically. Use Compare.' };
  }
  if (vectorSize(from) > 0 && (to === 'float' || vectorSize(to) > 0)) {
    return {
      ok: false,
      reason: `A ${TYPE_LABEL[from]} can't be connected to a ${TYPE_LABEL[to]} input. Use Split Vector or Combine Vector.`,
    };
  }
  return { ok: false, reason: `A ${TYPE_LABEL[from]} can't be connected to a ${TYPE_LABEL[to]} input.` };
}

export function isParamTyped(spec: PortTypeSpec): spec is Exclude<PortTypeSpec, PortType> {
  return typeof spec === 'object';
}

/** Resolve the concrete port type for the node's current params. */
export function resolvePortType(spec: PortTypeSpec, params: ParamValues): PortType | undefined {
  if (!isParamTyped(spec)) return spec;
  const selected = params[spec.param];
  return spec.map[String(selected)];
}

export function isVisible(rule: VisibleWhen | undefined, params: ParamValues): boolean {
  if (!rule) return true;
  const value = params[rule.param];
  return rule.in.some((v) => v === value || String(v) === String(value));
}

export interface ResolvedPort {
  readonly id: string;
  readonly label: string;
  readonly type: PortType;
  readonly required: boolean;
  readonly acceptsBroadcast: boolean;
}

export function resolveInputs(inputs: readonly InputPortSpec[], params: ParamValues): ResolvedPort[] {
  const out: ResolvedPort[] = [];
  for (const p of inputs) {
    if (!isVisible(p.visibleWhen, params)) continue;
    const type = resolvePortType(p.type, params);
    if (!type) continue;
    out.push({
      id: p.id,
      label: p.label,
      type,
      required: p.required === true,
      acceptsBroadcast: p.acceptsBroadcast === true,
    });
  }
  return out;
}

export function resolveOutputs(outputs: readonly OutputPortSpec[], params: ParamValues): ResolvedPort[] {
  const out: ResolvedPort[] = [];
  for (const p of outputs) {
    if (!isVisible(p.visibleWhen, params)) continue;
    const type = resolvePortType(p.type, params);
    if (!type) continue;
    out.push({ id: p.id, label: p.label, type, required: false, acceptsBroadcast: false });
  }
  return out;
}
