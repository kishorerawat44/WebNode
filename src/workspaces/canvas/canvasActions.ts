/** Website builder commands (undoable document edits + selection). */
import type { BreakpointKey, ElementType, Page, ProjectDocument } from '../../core/document/types';
import { useDocumentStore } from '../../core/store/documentStore';
import { useEditorStore } from '../../core/store/editorStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { useToastStore } from '../../core/store/toastStore';
import { findElement } from '../../core/document/queries';
import {
  addElement,
  addPage,
  addStarterLayout,
  duplicateElement,
  insertionPoint,
  moveElement,
  parentOf,
  removeElements,
  removePage,
  setElementStyle,
  shiftElement,
} from '../../website/elementOps';

export function activePage(doc: ProjectDocument): Page | undefined {
  const id = useEditorStore.getState().activePageId;
  return doc.website.pages.find((p) => p.id === id) ?? doc.website.pages[0];
}

function selectedElementIds(): string[] {
  const s = useSessionStore.getState();
  return s.selection?.kind === 'section' ? s.selected : [];
}

function edit(fn: (doc: ProjectDocument, page: Page) => void): void {
  const doc = useDocumentStore.getState().document;
  if (!doc) return;
  const page = activePage(doc);
  if (!page) return;
  const pageId = page.id;
  useDocumentStore.getState().updateDocument((d) => {
    const p = d.website.pages.find((x) => x.id === pageId);
    if (p) fn(d, p);
  });
}

export function addElementOfType(type: ElementType): string | null {
  const doc = useDocumentStore.getState().document;
  if (!doc) return null;
  const page = activePage(doc);
  if (!page) return null;
  const sel = selectedElementIds()[0] ?? null;
  const at = insertionPoint(page, type, page.elements.some((e) => e.id === sel) ? sel : null);
  let id: string | null = null;
  try {
    edit((_d, p) => {
      id = addElement(p, type, at.parent, at.index).id;
    });
  } catch (error) {
    useToastStore.getState().push('error', (error as Error).message);
    return null;
  }
  if (id) useSessionStore.getState().select({ kind: 'section', id });
  return id;
}

export function insertStarterLayout(): void {
  edit((_d, p) => addStarterLayout(p));
}

export function deleteSelectedElements(): void {
  const ids = selectedElementIds();
  if (!ids.length) return;
  edit((_d, p) => removeElements(p, ids));
  useSessionStore.getState().select(null);
}

export function duplicateSelectedElements(): void {
  const ids = selectedElementIds();
  if (!ids.length) return;
  const created: string[] = [];
  edit((_d, p) => {
    for (const id of ids) {
      const c = duplicateElement(p, id);
      if (c) created.push(c);
    }
  });
  if (created.length) useSessionStore.getState().selectMany('section', created);
}

export function shiftSelected(delta: -1 | 1): void {
  const id = selectedElementIds()[0];
  if (id) edit((_d, p) => void shiftElement(p, id, delta));
}

/** Move out of the parent (placed right after it). */
export function outdentSelected(): void {
  const id = selectedElementIds()[0];
  if (!id) return;
  edit((_d, p) => {
    const parent = parentOf(p, id);
    if (!parent) return;
    const grand = parentOf(p, parent.id);
    const list = grand ? grand.children : p.root;
    moveElement(p, id, grand?.id ?? null, list.indexOf(parent.id) + 1);
  });
}

export function moveElementTo(id: string, parentId: string | null, index: number): boolean {
  let ok = false;
  edit((_d, p) => {
    ok = moveElement(p, id, parentId, index);
  });
  return ok;
}

export function setElementProp(id: string, key: string, value: string | number | boolean): void {
  useDocumentStore.getState().updateDocument((d) => {
    const f = findElement(d, id);
    if (f) f.element.props[key] = value;
  });
}

/** Live version of setElementProp for scrubbing (inside a beginEdit/commitEdit gesture). */
export function previewElementProp(id: string, key: string, value: string | number | boolean): void {
  useDocumentStore.getState().previewEdit((d) => {
    const f = findElement(d, id);
    if (f) f.element.props[key] = value;
  });
}

export function updateElement(id: string, patch: { name?: string; visible?: boolean; locked?: boolean }): void {
  useDocumentStore.getState().updateDocument((d) => {
    const f = findElement(d, id);
    if (f) Object.assign(f.element, patch);
  });
}

export function setStyle(id: string, key: string, value: string | undefined, bp: BreakpointKey = useEditorStore.getState().breakpoint): boolean {
  let ok = true;
  useDocumentStore.getState().updateDocument((d) => {
    const f = findElement(d, id);
    if (f) ok = setElementStyle(f.element, bp, key, value);
  });
  if (!ok) useToastStore.getState().push('error', `“${value}” is not an allowed CSS value.`);
  return ok;
}

/** Live version of setStyle for scrubbing (inside a beginEdit/commitEdit gesture); invalid values are ignored. */
export function previewStyle(id: string, key: string, value: string | undefined, bp: BreakpointKey = useEditorStore.getState().breakpoint): void {
  useDocumentStore.getState().previewEdit((d) => {
    const f = findElement(d, id);
    if (f) setElementStyle(f.element, bp, key, value);
  });
}

export function createPageNamed(name: string): void {
  let id = '';
  useDocumentStore.getState().updateDocument((d) => {
    id = addPage(d, name).id;
  });
  if (id) useEditorStore.getState().setActivePage(id);
}

export function renamePage(id: string, name: string): void {
  const n = name.trim();
  if (!n) return;
  useDocumentStore.getState().updateDocument((d) => {
    const p = d.website.pages.find((x) => x.id === id);
    if (p) {
      p.name = n;
      p.title = n;
    }
  });
}

export function deletePage(id: string): void {
  let ok = false;
  useDocumentStore.getState().updateDocument((d) => {
    ok = removePage(d, id);
  });
  if (!ok) useToastStore.getState().push('info', 'A website needs at least one page.');
  else useEditorStore.getState().setActivePage(null);
}
