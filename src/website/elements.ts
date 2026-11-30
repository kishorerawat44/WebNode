/**
 * Element semantics shared by the canvas renderer, Preview and export:
 * HTML tag per type and safe link/text handling.
 */
import type { WebElement } from '../core/document/types';

export function headingLevel(el: WebElement): 1 | 2 | 3 | 4 | 5 | 6 {
  const n = Math.round(Number(el.props.level ?? 2));
  return (Number.isFinite(n) ? Math.min(6, Math.max(1, n)) : 2) as 1 | 2 | 3 | 4 | 5 | 6;
}

export function elementTag(el: WebElement): string {
  switch (el.type) {
    case 'section':
      return 'section';
    case 'navigation':
      return 'nav';
    case 'card':
      return 'article';
    case 'heading':
      return `h${headingLevel(el)}`;
    case 'text':
      return 'p';
    case 'image':
      return 'img';
    case 'button':
    case 'link':
      return 'a';
    case 'video':
      return 'video';
    default:
      return 'div';
  }
}

/** http(s), mailto, tel, in-page anchors and relative paths; everything else becomes '#'. */
export function safeHref(value: unknown): string {
  const v = String(value ?? '').trim();
  if (!v) return '#';
  if (/^(https?:|mailto:|tel:)/i.test(v)) return v;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return '#';
  return v;
}

/** Video sources: http(s) or relative only. */
export function safeMediaSrc(value: unknown): string {
  const v = String(value ?? '').trim();
  if (!v) return '';
  if (/^https?:/i.test(v)) return v;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return '';
  return v;
}

export function elementText(el: WebElement): string {
  return String(el.props.text ?? '');
}

/** Structural defaults applied before the element's own style (camelCase CSS). */
export const BASE_ELEMENT_STYLE: Readonly<Partial<Record<string, Record<string, string>>>> = {
  section: { boxSizing: 'border-box', width: '100%' },
  container: { boxSizing: 'border-box' },
  card: { boxSizing: 'border-box' },
  navigation: { boxSizing: 'border-box', width: '100%' },
  image: { display: 'block', maxWidth: '100%' },
  button: { display: 'inline-block', textDecoration: 'none', cursor: 'pointer' },
  link: { textDecoration: 'none' },
  scene3d: { position: 'relative', display: 'block', overflow: 'hidden' },
  video: { display: 'block', maxWidth: '100%' },
};
