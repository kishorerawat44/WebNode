/**
 * Node editor commands. Every edit goes through the document store (one
 * undo step each; drags/resize are gestures), selection through the
 * session store. Used by the editor UI, its context menu and shortcuts.
 */
import type { Vec2 } from '../../core/document/types';
import { useDocumentStore } from '../../core/store/documentStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { useToastStore } from '../../core/store/toastStore';
import {
  connectPorts,
  copyGraphItems,
  createComment,
  createGraphNode,
  pasteGraphItems,
  pruneInvalidEdges,
  removeGraphItems,
  type GraphClipboard,
} from '../../engine/graphOps';
import type { ParamValue } from '../../engine/lab';

let clipboard: GraphClipboard | null = null;

export function resetClipboardForTests(): void {
  clipboard = null;
}

const graph = () => useDocumentStore.getState().document?.nodeGraph;

/** Currently selected node/comment ids (the session selection of kind `node`). */
export function selectedGraphIds(): string[] {
  const s = useSessionStore.getState();
  return s.selection?.kind === 'node' ? s.selected : [];
}

export function addNode(type: string, position: Vec2, params: Record<string, ParamValue> = {}): string | null {
  if (!graph()) return null;
  let node;
  try {
    node = createGraphNode(type, params, { x: Math.round(position.x), y: Math.round(position.y) });
  } catch (error) {
    useToastStore.getState().push('error', (error as Error).message);
    return null;
  }
  useDocumentStore.getState().updateDocument((doc) => {
    doc.nodeGraph.nodes.push(node);
  });
  useSessionStore.getState().select({ kind: 'node', id: node.id });
  return node.id;
}

export function addComment(position: Vec2): string | null {
  if (!graph()) return null;
  const comment = createComment(position);
  useDocumentStore.getState().updateDocument((doc) => {
    doc.nodeGraph.comments.push(comment);
  });
  useSessionStore.getState().select({ kind: 'node', id: comment.id });
  return comment.id;
}

/** Connect two ports; reports the reason when the connection is refused. */
export function connect(source: string, sourcePort: string, target: string, targetPort: string): boolean {
  const g = graph();
  if (!g) return false;
  const probe = structuredClone(g);
  const result = connectPorts(probe, source, sourcePort, target, targetPort);
  if (!('source' in result)) {
    useToastStore.getState().push('error', result.message ?? 'These ports cannot be connected');
    return false;
  }
  useDocumentStore.getState().updateDocument((doc) => {
    connectPorts(doc.nodeGraph, source, sourcePort, target, targetPort, result.id);
  });
  return true;
}

export function deleteItems(ids: readonly string[]): void {
  if (!ids.length) return;
  useDocumentStore.getState().updateDocument((doc) => removeGraphItems(doc.nodeGraph, ids));
}

export function deleteSelection(edgeIds: readonly string[] = []): void {
  deleteItems([...selectedGraphIds(), ...edgeIds]);
}

export function copySelection(): number {
  const g = graph();
  const ids = selectedGraphIds();
  if (!g || !ids.length) return 0;
  clipboard = copyGraphItems(g, ids);
  return clipboard.nodes.length + clipboard.comments.length;
}

export function hasClipboard(): boolean {
  return !!clipboard && clipboard.nodes.length + clipboard.comments.length > 0;
}

/** Paste the clipboard. With `at`, the pasted items' top-left lands there. */
export function paste(at?: Vec2): string[] {
  if (!clipboard || !graph()) return [];
  const clip = clipboard;
  const all = [...clip.nodes.map((n) => n.position), ...clip.comments.map((c) => c.position)];
  const minX = Math.min(...all.map((p) => p.x));
  const minY = Math.min(...all.map((p) => p.y));
  const offset = at ? { x: Math.round(at.x - minX), y: Math.round(at.y - minY) } : { x: 40, y: 40 };
  let created: string[] = [];
  useDocumentStore.getState().updateDocument((doc) => {
    created = pasteGraphItems(doc.nodeGraph, clip, offset);
  });
  useSessionStore.getState().selectMany('node', created);
  return created;
}

export function cutSelection(): void {
  if (copySelection()) deleteSelection();
}

export function duplicateSelection(): string[] {
  const g = graph();
  const ids = selectedGraphIds();
  if (!g || !ids.length) return [];
  const clip = copyGraphItems(g, ids);
  let created: string[] = [];
  useDocumentStore.getState().updateDocument((doc) => {
    created = pasteGraphItems(doc.nodeGraph, clip);
  });
  useSessionStore.getState().selectMany('node', created);
  return created;
}

export function selectAll(): void {
  const g = graph();
  if (g) useSessionStore.getState().selectMany('node', [...g.nodes.map((n) => n.id), ...g.comments.map((c) => c.id)]);
}

/** Set a param / inline input value. Type-changing params drop wires that no longer fit. */
export function setParam(nodeId: string, paramId: string, value: ParamValue): void {
  useDocumentStore.getState().updateDocument((doc) => {
    const node = doc.nodeGraph.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    node.params[paramId] = value;
    pruneInvalidEdges(doc.nodeGraph);
  });
}

/** Live param edit during a slider drag / typing (one undo step on commit). */
export function previewParam(nodeId: string, paramId: string, value: ParamValue): void {
  useDocumentStore.getState().previewEdit((doc) => {
    const node = doc.nodeGraph.nodes.find((n) => n.id === nodeId);
    if (node) node.params[paramId] = value;
  });
}

export function setCollapsed(ids: readonly string[], collapsed?: boolean): void {
  useDocumentStore.getState().updateDocument((doc) => {
    const nodes = doc.nodeGraph.nodes.filter((n) => ids.includes(n.id));
    const next = collapsed ?? !nodes.every((n) => n.collapsed);
    for (const n of nodes) n.collapsed = next;
  });
}

export function setCommentText(id: string, text: string): void {
  useDocumentStore.getState().updateDocument((doc) => {
    const c = doc.nodeGraph.comments.find((x) => x.id === id);
    if (c) c.text = text;
  });
}

export function setCommentColor(id: string, color: string): void {
  useDocumentStore.getState().updateDocument((doc) => {
    const c = doc.nodeGraph.comments.find((x) => x.id === id);
    if (c) c.color = color;
  });
}

/** Move graph items (live during a drag gesture). */
export function moveItems(positions: ReadonlyMap<string, Vec2>, live: boolean): void {
  const store = useDocumentStore.getState();
  const mutate = (doc: Parameters<Parameters<typeof store.updateDocument>[0]>[0]) => {
    for (const n of doc.nodeGraph.nodes) {
      const p = positions.get(n.id);
      if (p) n.position = { x: Math.round(p.x), y: Math.round(p.y) };
    }
    for (const c of doc.nodeGraph.comments) {
      const p = positions.get(c.id);
      if (p) c.position = { x: Math.round(p.x), y: Math.round(p.y) };
    }
  };
  if (live) store.previewEdit(mutate);
  else store.updateDocument(mutate);
}

export function resizeComment(id: string, rect: { x: number; y: number; width: number; height: number }): void {
  useDocumentStore.getState().previewEdit((doc) => {
    const c = doc.nodeGraph.comments.find((x) => x.id === id);
    if (!c) return;
    c.position = { x: Math.round(rect.x), y: Math.round(rect.y) };
    c.width = Math.max(120, Math.round(rect.width));
    c.height = Math.max(60, Math.round(rect.height));
  });
}
