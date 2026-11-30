/**
 * Pure website-structure operations on a draft document (call inside
 * `updateDocument`). Pages own a flat element list; the tree is `root` +
 * `children`. Only container types may hold children.
 */
import type { BreakpointKey, ElementType, Page, ProjectDocument, WebElement } from '../core/document/types';
import { CONTAINER_TYPES, createElement, createPage } from '../core/document/factory';
import { createId } from '../core/document/ids';
import { isStyleKey, sanitizeStyleValue } from './styleKeys';

export function findPage(doc: ProjectDocument, pageId: string | null | undefined): Page | undefined {
  return doc.website.pages.find((p) => p.id === pageId) ?? undefined;
}

export function parentOf(page: Page, id: string): WebElement | null {
  return page.elements.find((e) => e.children.includes(id)) ?? null;
}

function siblings(page: Page, parent: WebElement | null): string[] {
  return parent ? parent.children : page.root;
}

export function isContainer(el: WebElement | undefined): boolean {
  return !!el && CONTAINER_TYPES.has(el.type);
}

export function descendantElementIds(page: Page, id: string): string[] {
  const byId = new Map(page.elements.map((e) => [e.id, e]));
  const out: string[] = [];
  const walk = (eid: string) => {
    for (const c of byId.get(eid)?.children ?? []) {
      out.push(c);
      walk(c);
    }
  };
  walk(id);
  return out;
}

/**
 * Where a new element goes: inside the selected container, after the
 * selected leaf, or at the end of the page. Sections always go to the root.
 */
export function insertionPoint(page: Page, type: ElementType, selectedId: string | null): { parent: string | null; index: number } {
  const sel = selectedId ? page.elements.find((e) => e.id === selectedId) : undefined;
  if (!sel || type === 'section') {
    if (sel && type === 'section') {
      let top: WebElement = sel;
      for (let p = parentOf(page, top.id); p; p = parentOf(page, p.id)) top = p;
      return { parent: null, index: page.root.indexOf(top.id) + 1 };
    }
    return { parent: null, index: page.root.length };
  }
  if (isContainer(sel)) return { parent: sel.id, index: sel.children.length };
  const parent = parentOf(page, sel.id);
  return { parent: parent?.id ?? null, index: siblings(page, parent).indexOf(sel.id) + 1 };
}

export function addElement(page: Page, type: ElementType, parentId: string | null, index?: number, id?: string): WebElement {
  const el = createElement(type, id);
  const parent = parentId ? page.elements.find((e) => e.id === parentId) : null;
  if (parentId && !isContainer(parent ?? undefined)) throw new Error('Elements can only be placed inside sections, containers, cards or navigation.');
  page.elements.push(el);
  const list = siblings(page, parent ?? null);
  list.splice(index === undefined ? list.length : Math.max(0, Math.min(index, list.length)), 0, el.id);
  return el;
}

export function removeElements(page: Page, ids: readonly string[]): void {
  const doomed = new Set<string>();
  for (const id of ids) {
    if (!page.elements.some((e) => e.id === id)) continue;
    doomed.add(id);
    for (const d of descendantElementIds(page, id)) doomed.add(d);
  }
  page.elements = page.elements.filter((e) => !doomed.has(e.id));
  page.root = page.root.filter((id) => !doomed.has(id));
  for (const e of page.elements) e.children = e.children.filter((id) => !doomed.has(id));
}

/** Move an element under `parentId` (null = page root) at `index`. */
export function moveElement(page: Page, id: string, parentId: string | null, index: number): boolean {
  const el = page.elements.find((e) => e.id === id);
  if (!el) return false;
  const target = parentId ? page.elements.find((e) => e.id === parentId) : null;
  if (parentId && (!target || !isContainer(target))) return false;
  if (parentId && (parentId === id || descendantElementIds(page, id).includes(parentId))) return false;
  const from = siblings(page, parentOf(page, id));
  const oldIndex = from.indexOf(id);
  from.splice(oldIndex, 1);
  const to = siblings(page, target ?? null);
  let i = index;
  if (from === to && oldIndex < index) i -= 1;
  to.splice(Math.max(0, Math.min(i, to.length)), 0, id);
  return true;
}

/** Up/down among siblings. */
export function shiftElement(page: Page, id: string, delta: -1 | 1): boolean {
  const parent = parentOf(page, id);
  const list = siblings(page, parent);
  const i = list.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return false;
  [list[i], list[j]] = [list[j], list[i]];
  return true;
}

/** Deep copy placed right after the original; returns the new root id. */
export function duplicateElement(page: Page, id: string): string | null {
  const src = page.elements.find((e) => e.id === id);
  if (!src) return null;
  const map = new Map<string, string>();
  const ids = [id, ...descendantElementIds(page, id)];
  for (const old of ids) map.set(old, createId('el'));
  for (const old of ids) {
    const e = structuredClone(page.elements.find((x) => x.id === old)!);
    e.id = map.get(old)!;
    e.children = e.children.map((c) => map.get(c)!);
    if (old === id) e.name = `${e.name} copy`;
    page.elements.push(e);
  }
  const parent = parentOf(page, id);
  const list = siblings(page, parent);
  list.splice(list.indexOf(id) + 1, 0, map.get(id)!);
  return map.get(id)!;
}

/** Set (or with `undefined`, clear) a style value at a breakpoint. */
export function setElementStyle(el: WebElement, bp: BreakpointKey, key: string, value: string | undefined): boolean {
  if (!isStyleKey(key)) return false;
  const clean = value === undefined || value.trim() === '' ? undefined : sanitizeStyleValue(value);
  if (clean === null) return false;
  if (bp === 'desktop') {
    if (clean === undefined) delete el.style[key];
    else el.style[key] = clean;
  } else {
    const o = { ...(el.responsive[bp] ?? {}) };
    if (clean === undefined) delete o[key];
    else o[key] = clean;
    if (Object.keys(o).length) el.responsive[bp] = o;
    else delete el.responsive[bp];
  }
  return true;
}

export function addPage(doc: ProjectDocument, name: string): Page {
  const base = slugify(name) || 'page';
  let slug = base;
  for (let n = 2; doc.website.pages.some((p) => p.slug === slug); n++) slug = `${base}-${n}`;
  const page = createPage(name.trim() || 'Page', slug);
  doc.website.pages.push(page);
  return page;
}

export function removePage(doc: ProjectDocument, id: string): boolean {
  if (doc.website.pages.length <= 1) return false;
  doc.website.pages = doc.website.pages.filter((p) => p.id !== id);
  return true;
}

export function slugify(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/** Starter content: a nav, a hero with heading/text/button, and a 3D section. */
export function addStarterLayout(page: Page): void {
  const nav = addElement(page, 'navigation', null);
  const brand = addElement(page, 'heading', nav.id);
  brand.props = { text: 'Brand', level: 3 };
  brand.style = { ...brand.style, fontSize: '20px', margin: '0px' };
  for (const label of ['Work', 'About', 'Contact']) {
    const l = addElement(page, 'link', nav.id);
    l.props = { text: label, href: '#' };
  }
  const hero = addElement(page, 'section', null);
  hero.name = 'Hero';
  hero.style = { ...hero.style, alignItems: 'flex-start', justifyContent: 'center', minHeight: '480px' };
  const h = addElement(page, 'heading', hero.id);
  h.props = { text: 'A cinematic 3D experience', level: 1 };
  h.style = { ...h.style, fontSize: '56px' };
  h.responsive = { mobile: { fontSize: '34px' } };
  addElement(page, 'text', hero.id).props = { text: 'Built visually with NODEWEB.' };
  addElement(page, 'button', hero.id).props = { text: 'Get started', href: '#' };
  const s3 = addElement(page, 'section', null);
  s3.name = '3D Section';
  addElement(page, 'scene3d', s3.id);
}
