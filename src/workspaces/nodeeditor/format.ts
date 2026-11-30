import type { Value } from '../../engine/lab';

/** Compact display of a runtime value for the debug overlay. */
export function formatValue(value: Value | undefined): string {
  if (value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return formatNumber(value);
  return `(${value.map(formatNumber).join(', ')})`;
}

export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  const abs = Math.abs(n);
  if (abs !== 0 && (abs >= 1e5 || abs < 1e-3)) return n.toExponential(2);
  return String(Math.round(n * 1000) / 1000);
}

export function formatMs(ms: number | undefined): string {
  if (ms === undefined) return '—';
  return ms < 0.01 ? '<0.01 ms' : `${ms.toFixed(2)} ms`;
}
