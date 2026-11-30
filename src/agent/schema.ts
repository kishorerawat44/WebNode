/**
 * Minimal JSON-Schema subset used to describe and check tool arguments
 * (shared by the in-app chat and the MCP server). Supported keywords:
 * type (object/array/string/number/integer/boolean), properties, required,
 * additionalProperties:false, items, enum, minimum, maximum, minItems,
 * maxItems, maxLength, description. Anything unknown is rejected loudly.
 */
export interface JsonSchema {
  type: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean';
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: false;
  items?: JsonSchema;
  enum?: readonly (string | number)[];
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  maxLength?: number;
}

export class ArgumentError extends Error {}

function typeOf(v: unknown): string {
  if (Array.isArray(v)) return 'array';
  if (v === null) return 'null';
  return typeof v;
}

/** Throws ArgumentError describing the first problem (with its path). */
export function checkArgs(schema: JsonSchema, value: unknown, path = 'arguments'): void {
  const t = typeOf(value);
  switch (schema.type) {
    case 'object': {
      if (t !== 'object') throw new ArgumentError(`${path} must be an object, got ${t}`);
      const obj = value as Record<string, unknown>;
      for (const key of schema.required ?? []) {
        if (obj[key] === undefined) throw new ArgumentError(`${path}.${key} is required`);
      }
      for (const [key, v] of Object.entries(obj)) {
        const sub = schema.properties?.[key];
        if (!sub) {
          if (schema.additionalProperties === false) throw new ArgumentError(`${path}.${key} is not a known field`);
          continue;
        }
        if (v !== undefined) checkArgs(sub, v, `${path}.${key}`);
      }
      return;
    }
    case 'array': {
      if (t !== 'array') throw new ArgumentError(`${path} must be an array, got ${t}`);
      const arr = value as unknown[];
      if (schema.minItems !== undefined && arr.length < schema.minItems) throw new ArgumentError(`${path} needs at least ${schema.minItems} item(s)`);
      if (schema.maxItems !== undefined && arr.length > schema.maxItems) throw new ArgumentError(`${path} allows at most ${schema.maxItems} items`);
      if (schema.items) arr.forEach((v, i) => checkArgs(schema.items!, v, `${path}[${i}]`));
      return;
    }
    case 'string':
      if (t !== 'string') throw new ArgumentError(`${path} must be a string, got ${t}`);
      if (schema.maxLength !== undefined && (value as string).length > schema.maxLength) throw new ArgumentError(`${path} is longer than ${schema.maxLength} characters`);
      break;
    case 'number':
    case 'integer':
      if (t !== 'number' || !Number.isFinite(value)) throw new ArgumentError(`${path} must be a finite number`);
      if (schema.type === 'integer' && !Number.isInteger(value)) throw new ArgumentError(`${path} must be an integer`);
      if (schema.minimum !== undefined && (value as number) < schema.minimum) throw new ArgumentError(`${path} must be ≥ ${schema.minimum}`);
      if (schema.maximum !== undefined && (value as number) > schema.maximum) throw new ArgumentError(`${path} must be ≤ ${schema.maximum}`);
      break;
    case 'boolean':
      if (t !== 'boolean') throw new ArgumentError(`${path} must be true or false`);
      break;
  }
  if (schema.enum && !schema.enum.includes(value as string | number)) {
    throw new ArgumentError(`${path} must be one of: ${schema.enum.join(', ')}`);
  }
}
