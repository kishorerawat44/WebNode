/**
 * Number + unit parsing for the website style inspector, so single-number
 * CSS values ("24px", "1.5", "50%") can be drag-scrubbed, and the
 * padding / margin shorthand can be edited as four sides. Values stay plain
 * CSS strings in the document (no new style keys, no migration).
 */
import type { StyleKey } from './styleKeys';

export interface CssNumber {
  n: number;
  unit: string;
}

const NUMBER = /^(-?(?:\d+\.?\d*|\.\d+))(px|%|em|rem|vh|vw|vmin|vmax|ch)?$/i;

/** "24px" → {24,'px'}, "1.5" → {1.5,''}. Anything else (auto, calc(…), "1px solid") → null. */
export function parseCssNumber(value: string): CssNumber | null {
  const m = NUMBER.exec(value.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? { n, unit: (m[2] ?? '').toLowerCase() } : null;
}

export function formatCssNumber(n: number, unit: string): string {
  const r = Math.round(n * 1000) / 1000;
  return `${Object.is(r, -0) ? 0 : r}${unit}`;
}

/** Keys whose values are a single number (and so can be scrubbed). */
const UNITLESS: ReadonlySet<StyleKey> = new Set(['opacity', 'lineHeight']);
const SIGNED: ReadonlySet<StyleKey> = new Set(['margin', 'letterSpacing']);
export const SCRUBBABLE_KEYS: ReadonlySet<StyleKey> = new Set([
  'gap',
  'padding',
  'margin',
  'width',
  'height',
  'minHeight',
  'maxWidth',
  'fontSize',
  'lineHeight',
  'letterSpacing',
  'borderRadius',
  'opacity',
]);

export interface CssScrub {
  start: number;
  unit: string;
  step: number;
  min?: number;
  max?: number;
}

/**
 * How to scrub `value` for `key`, or null when it is not a single number
 * (empty values start at 0 in the key's natural unit).
 */
export function cssScrub(key: StyleKey, value: string): CssScrub | null {
  if (!SCRUBBABLE_KEYS.has(key)) return null;
  const parsed = value.trim() === '' ? { n: 0, unit: UNITLESS.has(key) ? '' : key === 'letterSpacing' ? 'em' : 'px' } : parseCssNumber(value);
  if (!parsed) return null;
  const n = parsed.n;
  // A bare number on a length key is only valid as 0 ("0 auto"): scrub it in px.
  const unit = parsed.unit === '' && !UNITLESS.has(key) ? 'px' : parsed.unit;
  // Change per dragged pixel: px 1, %/viewport units 0.5, ch 0.1, em/rem/unitless 0.01.
  const step = unit === 'px' ? 1 : unit === '' || unit === 'em' || unit === 'rem' ? 0.01 : unit === 'ch' ? 0.1 : 0.5;
  return { start: n, unit, step, min: SIGNED.has(key) ? undefined : 0, max: key === 'opacity' ? 1 : undefined };
}

export type BoxSides = [top: string, right: string, bottom: string, left: string];

/** Split a padding/margin shorthand into four sides; null when it can't be split (calc(), var(), 5+ parts). */
export function parseBox(value: string): BoxSides | null {
  const v = value.trim();
  if (v === '') return ['', '', '', ''];
  if (/[()]/.test(v)) return null;
  const p = v.split(/\s+/);
  switch (p.length) {
    case 1:
      return [p[0], p[0], p[0], p[0]];
    case 2:
      return [p[0], p[1], p[0], p[1]];
    case 3:
      return [p[0], p[1], p[2], p[1]];
    case 4:
      return [p[0], p[1], p[2], p[3]];
    default:
      return null;
  }
}

/** Shortest shorthand for four sides (empty sides become 0); '' when all are empty. */
export function formatBox(sides: BoxSides): string {
  if (sides.every((s) => s.trim() === '')) return '';
  const [t, r, b, l] = sides.map((s) => s.trim() || '0') as BoxSides;
  if (t === r && t === b && t === l) return t;
  if (t === b && r === l) return `${t} ${r}`;
  if (r === l) return `${t} ${r} ${b}`;
  return `${t} ${r} ${b} ${l}`;
}

export const BOX_SIDE_LABELS = ['Top', 'Right', 'Bottom', 'Left'] as const;
