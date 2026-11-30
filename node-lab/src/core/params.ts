/**
 * Parameter validation.
 *
 * A node's stored `params` hold two kinds of values (NODE_SYSTEM §11.3, G5):
 *  1. declared settings (`definition.params`), and
 *  2. inline values for optional inputs, keyed by input port id, used while
 *     that input is unconnected.
 *
 * Invalid values never throw: they fall back to the default (or are clamped
 * into range) and produce a readable diagnostic.
 */
import { isValueOfType, defaultForType, sanitizeFinite } from './values.ts';
import { isParamTyped, resolvePortType } from './ports.ts';
import type { AnyNodeDefinition, NodeDiagnostic, ParamSpec, ParamValue, ParamValues } from './types.ts';

function isAnyPortValue(v: unknown): boolean {
  return (
    (typeof v === 'number' && Number.isFinite(v)) ||
    typeof v === 'boolean' ||
    (Array.isArray(v) && v.length >= 2 && v.length <= 4 && v.every((c) => Number.isFinite(c)))
  );
}

export const HEX_COLOR = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

export interface ParamValidation {
  readonly params: ParamValues;
  readonly diagnostics: NodeDiagnostic[];
}

function warn(paramId: string, code: string, message: string): NodeDiagnostic {
  return { severity: 'warning', code, message, paramId };
}

function validateOne(spec: ParamSpec, raw: unknown, diags: NodeDiagnostic[]): ParamValue {
  if (raw === undefined) return spec.default;
  switch (spec.control) {
    case 'number':
    case 'slider': {
      if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        diags.push(warn(spec.id, 'INVALID_PARAM', `“${spec.label}” must be a finite number; using ${spec.default}.`));
        return spec.default;
      }
      let v = raw;
      if (spec.integer && !Number.isInteger(v)) {
        v = Math.round(v);
        diags.push(warn(spec.id, 'PARAM_NOT_INTEGER', `“${spec.label}” must be a whole number; rounded to ${v}.`));
      }
      if (spec.min !== undefined && v < spec.min) {
        diags.push(warn(spec.id, 'PARAM_OUT_OF_RANGE', `“${spec.label}” is below ${spec.min}; clamped.`));
        v = spec.min;
      }
      if (spec.max !== undefined && v > spec.max) {
        diags.push(warn(spec.id, 'PARAM_OUT_OF_RANGE', `“${spec.label}” is above ${spec.max}; clamped.`));
        v = spec.max;
      }
      return v;
    }
    case 'toggle':
      if (typeof raw === 'boolean') return raw;
      diags.push(warn(spec.id, 'INVALID_PARAM', `“${spec.label}” must be on or off; using ${String(spec.default)}.`));
      return spec.default;
    case 'select': {
      const match = spec.options.find((o) => o.value === raw);
      if (match) return match.value;
      diags.push(
        warn(spec.id, 'INVALID_PARAM', `“${String(raw)}” is not a valid choice for “${spec.label}”; using “${String(spec.default)}”.`),
      );
      return spec.default;
    }
    case 'color':
      if (typeof raw === 'string' && HEX_COLOR.test(raw)) return raw.toLowerCase();
      diags.push(
        warn(spec.id, 'INVALID_PARAM', `“${spec.label}” must be a hex colour like #ff8800 or #ff8800cc; using ${spec.default}.`),
      );
      return spec.default;
    case 'text': {
      const ok =
        typeof raw === 'string' &&
        (spec.maxLength === undefined || raw.length <= spec.maxLength) &&
        (spec.pattern === undefined || new RegExp(`^(?:${spec.pattern})$`).test(raw));
      if (ok) return raw;
      diags.push(warn(spec.id, 'INVALID_PARAM', `“${String(raw)}” is not valid for “${spec.label}”; using “${spec.default}”.`));
      return spec.default;
    }
  }
}

/** Default stored params for a new node: settings + inline input values. */
export function defaultParams(def: AnyNodeDefinition): Record<string, ParamValue> {
  return { ...validateParams(def, {}).params };
}

export function validateParams(def: AnyNodeDefinition, raw: Readonly<Record<string, unknown>>): ParamValidation {
  const diagnostics: NodeDiagnostic[] = [];
  const params: Record<string, ParamValue> = {};

  for (const spec of def.params) params[spec.id] = validateOne(spec, raw[spec.id], diagnostics);

  // Inline values for optional inputs — typed by the (already validated) settings.
  for (const port of def.inputs) {
    if (port.required) continue;
    const type = resolvePortType(port.type, params);
    if (!type) continue;
    const fallback = defaultForType(port.default, type);
    const value = raw[port.id];
    if (value === undefined) {
      params[port.id] = fallback;
      continue;
    }
    if (isValueOfType(value, type) && !sanitizeFinite(value).replaced) {
      params[port.id] = value;
      continue;
    }
    if (isParamTyped(port.type) && isAnyPortValue(value)) {
      // The port's type was changed by a setting (e.g. Blend float → vec3):
      // the old inline value no longer fits, so it is reset without a warning.
      params[port.id] = fallback;
      continue;
    }
    diagnostics.push(
      warn(port.id, 'INVALID_INLINE_VALUE', `The value typed into “${port.label}” is not a valid ${type}; using the default.`),
    );
    params[port.id] = fallback;
  }

  const known = new Set<string>([...def.params.map((p) => p.id), ...def.inputs.map((p) => p.id)]);
  for (const key of Object.keys(raw)) {
    if (!known.has(key)) {
      diagnostics.push({
        severity: 'info',
        code: 'UNKNOWN_PARAM',
        message: `Ignored unknown setting “${key}”.`,
        paramId: key,
      });
    }
  }
  return { params, diagnostics };
}
