/**
 * Port value helpers: zero values, type checks, conversions (§11.4),
 * equality for change cut-off, and the non-finite guard.
 */
import type { PortType, Value } from './types.ts';

export function vectorSize(type: PortType): number {
  switch (type) {
    case 'vec2':
      return 2;
    case 'vec3':
      return 3;
    case 'vec4':
      return 4;
    default:
      return 0;
  }
}

export function zeroOf(type: PortType): Value {
  switch (type) {
    case 'float':
      return 0;
    case 'bool':
    case 'trigger':
      return false;
    default:
      return new Array<number>(vectorSize(type)).fill(0);
  }
}

export function isValueOfType(value: unknown, type: PortType): value is Value {
  switch (type) {
    case 'float':
      return typeof value === 'number';
    case 'bool':
    case 'trigger':
      return typeof value === 'boolean';
    default:
      return (
        Array.isArray(value) &&
        value.length === vectorSize(type) &&
        value.every((c) => typeof c === 'number')
      );
  }
}

/**
 * Normalize a port default to a value of `type`.
 * A number default is broadcast to vector types (e.g. `0` → `[0, 0, 0]`).
 */
export function defaultForType(def: Value | undefined, type: PortType): Value {
  if (def === undefined) return zeroOf(type);
  if (isValueOfType(def, type)) return def;
  const size = vectorSize(type);
  if (size > 0 && typeof def === 'number') return new Array<number>(size).fill(def);
  if ((type === 'bool' || type === 'trigger') && typeof def === 'number') return def !== 0;
  return zeroOf(type);
}

/**
 * Convert a value flowing over a legal connection from `from` to `to`.
 * Legality is decided by `canConnect` (ports.ts); this function only maps values.
 */
export function convertValue(value: Value, from: PortType, to: PortType): Value {
  if (from === to) return value;
  if ((from === 'bool' || from === 'trigger') && to === 'float') return value === true ? 1 : 0;
  if (from === 'trigger' && to === 'bool') return value === true;
  if (from === 'float' && vectorSize(to) > 0) {
    return new Array<number>(vectorSize(to)).fill(typeof value === 'number' ? value : 0);
  }
  return zeroOf(to);
}

export function valuesEqual(a: Value | undefined, b: Value | undefined): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
    return true;
  }
  return typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b);
}

export function recordsEqual(
  a: Readonly<Record<string, Value>> | undefined,
  b: Readonly<Record<string, Value>> | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((k) => valuesEqual(a[k], b[k]));
}

/** Replace non-finite numbers by 0 (§11.4). Returns whether anything was replaced. */
export function sanitizeFinite(value: Value): { value: Value; replaced: boolean } {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? { value, replaced: false } : { value: 0, replaced: true };
  }
  if (Array.isArray(value)) {
    let replaced = false;
    const out = value.map((c: number) => {
      if (Number.isFinite(c)) return c;
      replaced = true;
      return 0;
    });
    return { value: replaced ? out : value, replaced };
  }
  return { value, replaced: false };
}
