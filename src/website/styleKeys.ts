/**
 * Website element styles: the whitelist of editable CSS properties, value
 * sanitizing (no `url(`, `expression(`, `;`, braces or angle brackets —
 * styles are emitted into exported CSS), breakpoint resolution, and
 * camelCase → kebab-case conversion for CSS output.
 */
import type { BreakpointKey, ElementStyle, WebElement } from '../core/document/types';

export const STYLE_KEYS = [
  // layout
  'display',
  'flexDirection',
  'flexWrap',
  'justifyContent',
  'alignItems',
  'gap',
  'gridTemplateColumns',
  // spacing
  'padding',
  'margin',
  // size
  'width',
  'height',
  'minHeight',
  'maxWidth',
  // typography
  'fontFamily',
  'fontSize',
  'fontWeight',
  'lineHeight',
  'letterSpacing',
  'textAlign',
  'color',
  // appearance
  'background',
  'border',
  'borderRadius',
  'opacity',
  'boxShadow',
  'objectFit',
] as const;

export type StyleKey = (typeof STYLE_KEYS)[number];
const KEY_SET: ReadonlySet<string> = new Set(STYLE_KEYS);

export function isStyleKey(key: string): key is StyleKey {
  return KEY_SET.has(key);
}

const UNSAFE = /[;{}<>\\]|url\s*\(|expression\s*\(|@import|javascript:/i;

/** Returns the trimmed value, or null when it is not safe to emit as CSS. */
export function sanitizeStyleValue(value: string): string | null {
  const v = value.trim();
  if (!v || v.length > 200 || UNSAFE.test(v)) return null;
  return v;
}

/** Effective style at a breakpoint: desktop base ← tablet ← mobile. */
export function resolveStyle(el: WebElement, bp: BreakpointKey): ElementStyle {
  const out: ElementStyle = { ...el.style };
  if (bp === 'tablet' || bp === 'mobile') Object.assign(out, el.responsive.tablet ?? {});
  if (bp === 'mobile') Object.assign(out, el.responsive.mobile ?? {});
  return cleanStyle(out);
}

/** Only whitelisted keys with safe values. */
export function cleanStyle(style: ElementStyle): ElementStyle {
  const out: ElementStyle = {};
  for (const [k, v] of Object.entries(style)) {
    if (!isStyleKey(k) || typeof v !== 'string') continue;
    const safe = sanitizeStyleValue(v);
    if (safe !== null) out[k] = safe;
  }
  return out;
}

/** Where a style value at a breakpoint comes from (for the inspector). */
export function styleSource(el: WebElement, key: StyleKey, bp: BreakpointKey): BreakpointKey | null {
  if (bp === 'mobile' && el.responsive.mobile?.[key] !== undefined) return 'mobile';
  if (bp !== 'desktop' && el.responsive.tablet?.[key] !== undefined) return 'tablet';
  return el.style[key] !== undefined ? 'desktop' : null;
}

export function kebab(key: string): string {
  return key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

export function cssDeclarations(style: ElementStyle): string {
  return Object.entries(cleanStyle(style))
    .map(([k, v]) => `${kebab(k)}:${v}`)
    .join(';');
}
