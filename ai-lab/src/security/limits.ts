/**
 * Security limits. Everything an AI returns is untrusted data: it is parsed
 * as strict JSON (never evaluated), checked against these limits and the
 * catalog whitelist, and rejected when it contains anything that looks like
 * code. The AI Lab never executes, imports, writes or runs anything it gets
 * from a provider.
 */

export interface Limits {
  /** Characters accepted from a provider response. */
  readonly maxResponseChars: number;
  readonly maxNodes: number;
  readonly maxEdges: number;
  /** Longest source → sink path, in nodes. */
  readonly maxDepth: number;
  readonly maxOutputs: number;
  /** Longest string anywhere in the response (ids, params, labels). */
  readonly maxStringLength: number;
  readonly maxExplanationLength: number;
  /** Repair attempts after the first generation (hard upper bound 3). */
  readonly maxRepairAttempts: number;
}

export const DEFAULT_LIMITS: Limits = Object.freeze({
  maxResponseChars: 60_000,
  maxNodes: 40,
  maxEdges: 80,
  maxDepth: 16,
  maxOutputs: 8,
  maxStringLength: 200,
  maxExplanationLength: 2_000,
  maxRepairAttempts: 3,
});

/** Absolute ceiling for repair attempts, whatever the caller asks for. */
export const MAX_REPAIR_ATTEMPTS = 3;

export function resolveLimits(overrides: Partial<Limits> = {}): Limits {
  const merged = { ...DEFAULT_LIMITS, ...overrides };
  const intIn = (v: number, lo: number, hi: number, fallback: number): number =>
    Number.isInteger(v) && v >= lo && v <= hi ? v : fallback;
  return Object.freeze({
    maxResponseChars: intIn(merged.maxResponseChars, 100, 1_000_000, DEFAULT_LIMITS.maxResponseChars),
    maxNodes: intIn(merged.maxNodes, 1, 500, DEFAULT_LIMITS.maxNodes),
    maxEdges: intIn(merged.maxEdges, 0, 2_000, DEFAULT_LIMITS.maxEdges),
    maxDepth: intIn(merged.maxDepth, 1, 200, DEFAULT_LIMITS.maxDepth),
    maxOutputs: intIn(merged.maxOutputs, 1, 64, DEFAULT_LIMITS.maxOutputs),
    maxStringLength: intIn(merged.maxStringLength, 8, 10_000, DEFAULT_LIMITS.maxStringLength),
    maxExplanationLength: intIn(merged.maxExplanationLength, 0, 20_000, DEFAULT_LIMITS.maxExplanationLength),
    maxRepairAttempts: intIn(merged.maxRepairAttempts, 0, MAX_REPAIR_ATTEMPTS, MAX_REPAIR_ATTEMPTS),
  });
}

/** Node and edge ids: short, identifier-like, no paths/markup/whitespace. */
export const ID_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

/** Keys that could poison objects if anything ever merged them. */
export const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'prototype', 'constructor']);

/**
 * Patterns that indicate code, markup or shell content. Graph values are
 * numbers, booleans, colours, enum names and key codes — none of them can
 * legitimately contain these.
 */
const UNSAFE_PATTERNS: readonly (readonly [RegExp, string])[] = [
  [/<\s*\/?\s*(script|iframe|object|embed|style|svg|img|link|meta)\b/i, 'HTML markup'],
  [/\bon[a-z]+\s*=/i, 'HTML event handler'],
  [/\b(javascript|vbscript|data)\s*:/i, 'script URL'],
  [/=>|\bfunction\s*[\w$]*\s*\(/, 'function definition'],
  [/\b(eval|Function|require|import|setTimeout|setInterval|fetch|XMLHttpRequest)\s*\(/, 'code call'],
  [/\bimport\s+[\w{*]|\bexport\s+(default|const|function)\b/, 'module syntax'],
  [/\b(process|globalThis|window|document|Deno|Bun)\s*\.\s*\w/, 'runtime global access'],
  [/\$\(|`|\$\{/, 'shell/template substitution'],
  [/(^|[\s;|&])(rm|curl|wget|bash|sh|powershell|cmd|chmod|sudo)\s+-?\w/i, 'shell command'],
  [/(\.\.[\\/])|(^|[\s"'])\/(etc|usr|bin|home|root|proc)\//, 'filesystem path'],
];

/** Return the reason a string is unsafe, or null. */
export function unsafeReason(text: string): string | null {
  for (const [re, reason] of UNSAFE_PATTERNS) if (re.test(text)) return reason;
  return null;
}

export interface UnsafeFinding {
  readonly path: string;
  readonly reason: string;
}

/**
 * Markup-only check for free text (the explanation). It is prose shown as
 * plain text, so words like "function" or back-ticks are fine there, but
 * HTML or script URLs are not.
 */
export function markupReason(text: string): string | null {
  for (const [re, reason] of UNSAFE_PATTERNS.slice(0, 3)) if (re.test(text)) return reason;
  return null;
}

/** Walk a parsed JSON value (graph data) and report unsafe strings or keys. */
export function scanUnsafe(value: unknown, path = '$', findings: UnsafeFinding[] = [], depth = 0): UnsafeFinding[] {
  if (depth > 12) {
    findings.push({ path, reason: 'nesting too deep' });
    return findings;
  }
  if (typeof value === 'string') {
    const reason = unsafeReason(value);
    if (reason) findings.push({ path, reason });
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => scanUnsafe(v, `${path}[${i}]`, findings, depth + 1));
  } else if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) findings.push({ path: `${path}.${key}`, reason: `forbidden key “${key}”` });
      else {
        const reason = unsafeReason(key);
        if (reason) findings.push({ path: `${path}.${key}`, reason: `key: ${reason}` });
      }
      scanUnsafe((value as Record<string, unknown>)[key], `${path}.${key}`, findings, depth + 1);
    }
  }
  return findings;
}
