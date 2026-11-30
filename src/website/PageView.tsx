/**
 * React renderer of a website page at a breakpoint (used by the Canvas).
 * Styles are resolved per breakpoint in JS because the canvas frame is a
 * simulated width; the exported site uses real media queries with the same
 * resolution rules (see src/export/siteHtml.ts).
 */
import { createElement as h, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { themeVars } from './themeVars';
import { Box } from 'lucide-react';
import type { BreakpointKey, Page, WebElement, WebsiteTheme } from '../core/document/types';
import { resolveStyle } from './styleKeys';
import { BASE_ELEMENT_STYLE, elementTag, elementText, safeMediaSrc } from './elements';

export interface PageViewProps {
  page: Page;
  theme: WebsiteTheme;
  breakpoint: BreakpointKey;
  assetUrl: (id: string) => string | undefined;
  selected?: readonly string[];
  onSelect?: (id: string, e: MouseEvent) => void;
}

export function PageView({ page, theme, breakpoint, assetUrl, selected = [], onSelect }: PageViewProps) {
  const byId = new Map(page.elements.map((e) => [e.id, e]));
  const render = (id: string): ReactNode => {
    const el = byId.get(id);
    if (!el || !el.visible) return null;
    const style = { ...BASE_ELEMENT_STYLE[el.type], ...resolveStyle(el, breakpoint) } as CSSProperties;
    const isSel = selected.includes(id);
    const common = {
      key: id,
      'data-element-id': id,
      'data-testid': 'canvas-element',
      style: { ...style, outline: isSel ? '2px solid var(--color-accent, #6c8cff)' : undefined, outlineOffset: isSel ? '-2px' : undefined },
      className: onSelect ? 'nw-el' : undefined,
      onClick: onSelect
        ? (e: MouseEvent) => {
            e.preventDefault();
            e.stopPropagation();
            onSelect(id, e);
          }
        : undefined,
    };
    const kids = el.children.map(render);
    return renderElement(el, common, kids, assetUrl);
  };
  return (
    <div
      style={{ ...themeVars(theme), background: theme.background, color: theme.text, fontFamily: theme.fontFamily, minHeight: '100%' }}
      data-testid="page-view"
    >
      {page.root.map(render)}
    </div>
  );
}

function renderElement(el: WebElement, common: Record<string, unknown>, kids: ReactNode[], assetUrl: (id: string) => string | undefined): ReactNode {
  const tag = elementTag(el);
  switch (el.type) {
    case 'heading':
    case 'text':
      return h(tag, common, elementText(el));
    case 'button':
    case 'link':
      return h('a', { ...common, href: '#', role: el.type === 'button' ? 'button' : undefined }, elementText(el));
    case 'image': {
      const url = el.props.assetId ? assetUrl(String(el.props.assetId)) : undefined;
      if (!url) {
        return h(
          'div',
          { ...common, style: { ...(common.style as CSSProperties), minHeight: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px dashed #4a5060', color: '#8a90a0', fontSize: 12 } },
          el.props.assetId ? 'Missing image asset' : 'Choose an image in Properties',
        );
      }
      return h('img', { ...common, src: url, alt: String(el.props.alt ?? '') });
    }
    case 'video': {
      const src = safeMediaSrc(el.props.src);
      if (!src) {
        return h(
          'div',
          { ...common, style: { ...(common.style as CSSProperties), minHeight: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px dashed #4a5060', color: '#8a90a0', fontSize: 12 } },
          'Set a video URL in Properties',
        );
      }
      return h('video', { ...common, src, controls: true, muted: true, playsInline: true });
    }
    case 'scene3d':
      return h(
        'div',
        {
          ...common,
          style: {
            minHeight: 160,
            ...(common.style as CSSProperties),
            background: 'radial-gradient(circle at 50% 40%, #252a3a, #0d0e12)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            color: '#8a90a0',
            fontSize: 12,
          },
        },
        h(Box, { size: 28, strokeWidth: 1.25 }),
        '3D scene — rendered live in Preview and the exported site',
      );
    case 'spacer':
      return h('div', common);
    default:
      return h(tag, common, ...kids, kids.length === 0 ? h('span', { key: '_empty', style: { fontSize: 12, color: '#6a7080', padding: 8 } }, `Empty ${el.type} — add elements`) : null);
  }
}
