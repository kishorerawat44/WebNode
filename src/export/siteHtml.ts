/**
 * Static site generation (Phase I) — also used by Preview (Phase H) so the
 * preview shows exactly the exported markup and CSS.
 *
 *  - one HTML file per page (`index.html` for the home page, `<slug>.html`)
 *  - one stylesheet: theme, per-element rules and real media queries for
 *    tablet / mobile (same resolution order as the canvas: desktop ← tablet ← mobile)
 *  - runtime data (scene, timeline, node graph, asset paths) embedded as JSON
 *    in pages that contain a 3D scene; the runtime script mounts on `.nw-scene`
 *  - element motion (entrance / loop / scroll animations) as pure CSS (website/motion.ts)
 */
import type { Page, ProjectDocument, WebElement } from '../core/document/types';
import { BREAKPOINT_WIDTHS } from '../core/document/types';
import { cleanStyle, kebab } from '../website/styleKeys';
import { BASE_ELEMENT_STYLE, elementTag, elementText, headingLevel, safeHref, safeMediaSrc } from '../website/elements';
import { buildMotionCss } from '../website/motion';
import { themeVars } from '../website/themeVars';

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** CSS-safe class for an element id. */
export function elementClass(id: string): string {
  return `nw-${id.replace(/[^A-Za-z0-9_-]/g, '_')}`;
}

export function pageFileName(page: Page): string {
  return page.slug ? `${page.slug}.html` : 'index.html';
}

/** Resolves links like "/about" or "about" to the exported page file. */
export function resolvePageLink(doc: ProjectDocument, href: string): string {
  const h = safeHref(href);
  const m = /^\/?([a-z0-9-]*)\/?$/.exec(h);
  if (m) {
    const page = doc.website.pages.find((p) => p.slug === m[1]);
    if (page) return pageFileName(page);
  }
  return h;
}

function declarations(style: Record<string, string | undefined>): string {
  return Object.entries(style)
    .filter((e): e is [string, string] => typeof e[1] === 'string')
    .map(([k, v]) => `${kebab(k)}:${v}`)
    .join(';');
}

export function buildStylesheet(doc: ProjectDocument): string {
  const t = doc.website.theme;
  const out: string[] = [
    '*,*::before,*::after{box-sizing:border-box}',
    `html,body{margin:0;padding:0}`,
    `:root{${Object.entries(themeVars(t)).map(([k, v]) => `${k}:${v}`).join(';')}}`,
    `body{background:${cleanStyle({ background: t.background }).background ?? '#0d0e12'};color:${cleanStyle({ color: t.text }).color ?? '#fff'};font-family:${cleanStyle({ fontFamily: t.fontFamily }).fontFamily ?? 'system-ui, sans-serif'};-webkit-font-smoothing:antialiased}`,
    'img,video{max-width:100%}',
    '.nw-scene{position:relative;overflow:hidden;min-height:160px}',
    '.nw-hidden{display:none!important}',
  ];
  const tablet: string[] = [];
  const mobile: string[] = [];
  for (const page of doc.website.pages) {
    for (const el of page.elements) {
      const cls = `.${elementClass(el.id)}`;
      const base = { ...BASE_ELEMENT_STYLE[el.type], ...cleanStyle(el.style) };
      out.push(`${cls}{${declarations(base)}}`);
      const tb = cleanStyle(el.responsive.tablet ?? {});
      if (Object.keys(tb).length) tablet.push(`${cls}{${declarations(tb)}}`);
      const mb = cleanStyle(el.responsive.mobile ?? {});
      if (Object.keys(mb).length) mobile.push(`${cls}{${declarations(mb)}}`);
    }
  }
  if (tablet.length) out.push(`@media (max-width:${BREAKPOINT_WIDTHS.tablet}px){${tablet.join('')}}`);
  if (mobile.length) out.push(`@media (max-width:${BREAKPOINT_WIDTHS.mobile}px){${mobile.join('')}}`);
  const motion = buildMotionCss(
    doc.website.pages.flatMap((p) => p.elements),
    (el) => `.${elementClass(el.id)}`,
  );
  if (motion) out.push(motion);
  return `${out.join('\n')}\n`;
}

export interface PageRenderOptions {
  /** URL for an image asset (exported path or object URL); undefined = missing. */
  assetHref: (assetId: string) => string | undefined;
}

function renderElement(doc: ProjectDocument, el: WebElement, byId: Map<string, WebElement>, opts: PageRenderOptions): string {
  if (!el.visible) return '';
  const cls = elementClass(el.id);
  const kids = () => el.children.map((c) => byId.get(c)).filter((c): c is WebElement => !!c).map((c) => renderElement(doc, c, byId, opts)).join('');
  const text = escapeHtml(elementText(el));
  switch (el.type) {
    case 'heading': {
      const n = headingLevel(el);
      return `<h${n} class="${cls}">${text}</h${n}>`;
    }
    case 'text':
      return `<p class="${cls}">${text}</p>`;
    case 'button':
    case 'link': {
      const href = escapeHtml(resolvePageLink(doc, String(el.props.href ?? '')));
      const ext = /^https?:/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `<a class="${cls}" href="${href}"${ext}${el.type === 'button' ? ' role="button"' : ''}>${text}</a>`;
    }
    case 'image': {
      const src = el.props.assetId ? opts.assetHref(String(el.props.assetId)) : undefined;
      if (!src) return '';
      return `<img class="${cls}" src="${escapeHtml(src)}" alt="${escapeHtml(String(el.props.alt ?? ''))}" loading="lazy">`;
    }
    case 'video': {
      const src = safeMediaSrc(el.props.src);
      if (!src) return '';
      const flags = (['autoplay', 'loop', 'muted', 'controls'] as const).filter((k) => el.props[k]).join(' ');
      return `<video class="${cls}" src="${escapeHtml(src)}" ${flags} playsinline></video>`;
    }
    case 'scene3d':
      return `<div class="${cls} nw-scene" data-interactive="${el.props.interactive === false ? 'false' : 'true'}" role="img" aria-label="${escapeHtml(el.name)}"></div>`;
    case 'spacer':
      return `<div class="${cls}" aria-hidden="true"></div>`;
    default: {
      const tag = elementTag(el);
      return `<${tag} class="${cls}">${kids()}</${tag}>`;
    }
  }
}

export function pageHasScene(page: Page): boolean {
  return page.elements.some((e) => e.type === 'scene3d' && e.visible);
}

/** The document subset the runtime needs (no website tree, no editor data). */
export function runtimeDocument(doc: ProjectDocument): ProjectDocument {
  return { ...doc, website: { pages: [], theme: doc.website.theme } };
}

/** JSON safe to embed inside a <script> element. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

export interface PageHtmlOptions extends PageRenderOptions {
  /** Inline CSS (Preview) or a stylesheet href (export). */
  css: { inline: string } | { href: string };
  /** Runtime data JSON (only for pages with a 3D scene). */
  runtimeData?: unknown;
  /** Runtime script src; omitted in Preview (the app mounts the player itself). */
  runtimeSrc?: string;
}

export function buildPageHtml(doc: ProjectDocument, page: Page, opts: PageHtmlOptions): string {
  const s = doc.exportSettings;
  const byId = new Map(page.elements.map((e) => [e.id, e]));
  const body = page.root.map((id) => byId.get(id)).filter((e): e is WebElement => !!e).map((e) => renderElement(doc, e, byId, opts)).join('\n');
  const title = page.slug ? `${page.title || page.name} — ${s.siteTitle || doc.meta.name}` : s.siteTitle || page.title || doc.meta.name;
  const head = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    s.description ? `<meta name="description" content="${escapeHtml(s.description)}">` : '',
    '<meta name="generator" content="NODEWEB">',
    'inline' in opts.css ? `<style>${opts.css.inline.replace(/<\/style/gi, '<\\/style')}</style>` : `<link rel="stylesheet" href="${escapeHtml(opts.css.href)}">`,
  ].filter(Boolean);
  const scripts: string[] = [];
  if (pageHasScene(page) && opts.runtimeData !== undefined) {
    scripts.push(`<script type="application/json" id="nodeweb-data">${scriptJson(opts.runtimeData)}</script>`);
    if (opts.runtimeSrc) scripts.push(`<script src="${escapeHtml(opts.runtimeSrc)}" defer></script>`);
  }
  return `<!doctype html>
<html lang="${escapeHtml(s.language || 'en')}">
<head>
${head.join('\n')}
</head>
<body>
${body}
${scripts.join('\n')}
</body>
</html>
`;
}
