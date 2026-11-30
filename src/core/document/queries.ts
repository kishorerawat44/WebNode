/**
 * Read-only document queries shared by panels, runtime and export.
 * Every lookup treats references as possibly dangling (validate.ts).
 */
import type { Page, ProjectDocument, SceneObject, WebElement } from './types';

export function countElements(doc: ProjectDocument): number {
  return doc.website.pages.reduce((n, page) => n + page.elements.length, 0);
}

export function findObject(doc: ProjectDocument, id: string | null | undefined): SceneObject | undefined {
  if (!id) return undefined;
  return doc.scene.objects.find((o) => o.id === id);
}

export function findPage(doc: ProjectDocument, id: string | null | undefined): Page | undefined {
  return doc.website.pages.find((p) => p.id === id);
}

/** Find an element and the page that owns it. */
export function findElement(doc: ProjectDocument, id: string | null | undefined): { page: Page; element: WebElement } | undefined {
  if (!id) return undefined;
  for (const page of doc.website.pages) {
    const element = page.elements.find((e) => e.id === id);
    if (element) return { page, element };
  }
  return undefined;
}

/** Direct children of a scene object (null = scene roots), in document order. */
export function childObjects(doc: ProjectDocument, parent: string | null): SceneObject[] {
  const ids = new Set(doc.scene.objects.map((o) => o.id));
  return doc.scene.objects.filter((o) => (parent === null ? o.parent === null || !ids.has(o.parent) : o.parent === parent));
}

/** All descendant ids of a scene object (excluding itself). Cycle-safe. */
export function descendantIds(doc: ProjectDocument, id: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>([id]);
  const queue = [id];
  while (queue.length > 0) {
    const current = queue.shift() as string;
    for (const o of doc.scene.objects) {
      if (o.parent === current && !seen.has(o.id)) {
        seen.add(o.id);
        out.push(o.id);
        queue.push(o.id);
      }
    }
  }
  return out;
}

/** Parent element id of an element within its page (null = page root). */
export function parentElementId(page: Page, id: string): string | null {
  const parent = page.elements.find((e) => e.children.includes(id));
  return parent ? parent.id : null;
}

/** Element ids of a subtree (including the root), depth-first. Cycle-safe. */
export function elementSubtree(page: Page, id: string): string[] {
  const byId = new Map(page.elements.map((e) => [e.id, e]));
  const out: string[] = [];
  const seen = new Set<string>();
  const walk = (current: string) => {
    if (seen.has(current)) return;
    seen.add(current);
    out.push(current);
    for (const child of byId.get(current)?.children ?? []) walk(child);
  };
  walk(id);
  return out;
}
