import type { Value } from '../../engine/lab';
import { formatNumber } from '../../ui/fields';

export { formatNumber };

/** Compact display of a runtime value for the debug overlay. */
export function formatValue(value: Value | undefined): string {
  if (value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return formatNumber(value);
  return `(${value.map(formatNumber).join(', ')})`;
}


export function formatMs(ms: number | undefined): string {
  if (ms === undefined) return '—';
  return ms < 0.01 ? '<0.01 ms' : `${ms.toFixed(2)} ms`;
}
