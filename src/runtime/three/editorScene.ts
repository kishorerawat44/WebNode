/**
 * The editor's SceneGraph instance, kept in sync with the open document
 * (shared by the 3D viewport and the in-editor preview). Disposed and
 * recreated when another project is opened.
 */
import { useDocumentStore } from '../../core/store/documentStore';
import { SceneGraph, type SceneGraphOptions } from './sceneGraph';

let graph: SceneGraph | null = null;
let projectId: string | null = null;
let options: SceneGraphOptions = { helpers: true };

/** Asset hooks (set by the asset runtime once it is installed). */
export function configureEditorScene(next: Omit<SceneGraphOptions, 'helpers'>): void {
  options = { ...next, helpers: true };
  if (graph) {
    graph.dispose();
    graph = null;
  }
}

export function editorSceneGraph(): SceneGraph {
  const doc = useDocumentStore.getState().document;
  if (graph && doc?.meta.id !== projectId) {
    graph.dispose();
    graph = null;
  }
  if (!graph) {
    graph = new SceneGraph(options);
    projectId = doc?.meta.id ?? null;
  }
  if (doc) graph.sync(doc.scene);
  return graph;
}

let installed = false;
export function installEditorScene(): () => void {
  if (installed) return () => undefined;
  installed = true;
  const unsub = useDocumentStore.subscribe((s, prev) => {
    if (!graph) return;
    if (!s.document) {
      graph.dispose();
      graph = null;
      projectId = null;
      return;
    }
    if (s.document.meta.id !== projectId) {
      graph.dispose();
      graph = null;
      return;
    }
    if (s.document.scene !== prev.document?.scene) graph.sync(s.document.scene);
  });
  return () => {
    unsub();
    installed = false;
  };
}
