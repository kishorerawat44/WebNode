/** 3D editor commands (document edits are undoable; selection is shared). */
import type { GeometryType, LightType, ProjectDocument, SceneObject, Vec3 } from '../../core/document/types';
import { createCamera, createGroup, createLight, createMesh, createText } from '../../core/document/factory';
import { findObject } from '../../core/document/queries';
import { useDocumentStore } from '../../core/store/documentStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { addObject, deleteObjects, duplicateObjects, groupObjects, reparent, setObjectValue, ungroup } from '../../core/scene/sceneOps';

export type AddKind =
  | { kind: 'mesh'; geometry: GeometryType }
  | { kind: 'light'; light: LightType }
  | { kind: 'camera' }
  | { kind: 'group' }
  | { kind: 'text' };

export function selectedObjectIds(): string[] {
  const s = useSessionStore.getState();
  return s.selection?.kind === 'object' ? s.selected : [];
}

export function createObjectFor(add: AddKind): SceneObject {
  switch (add.kind) {
    case 'mesh':
      return createMesh(add.geometry);
    case 'light':
      return createLight(add.light);
    case 'camera':
      return createCamera();
    case 'group':
      return createGroup();
    case 'text':
      return createText('Hello');
  }
}

/** Add an object (meshes sit on the ground grid) and select it. */
export function addSceneObject(add: AddKind, position?: Vec3): string | null {
  const obj = createObjectFor(add);
  if (position) obj.position = { ...position };
  else if (obj.kind === 'mesh' && obj.geometry?.type !== 'plane') obj.position.y = 0.5;
  else if (obj.kind === 'text') obj.position.y = 1;
  const store = useDocumentStore.getState();
  if (!store.document) return null;
  store.updateDocument((doc) => {
    // Unique, readable names: "Cube", "Cube 2", …
    const names = new Set(doc.scene.objects.map((o) => o.name));
    if (names.has(obj.name)) {
      let i = 2;
      while (names.has(`${obj.name} ${i}`)) i++;
      obj.name = `${obj.name} ${i}`;
    }
    addObject(doc, obj);
  });
  useSessionStore.getState().select({ kind: 'object', id: obj.id });
  return obj.id;
}

export function deleteSelectedObjects(): void {
  const ids = selectedObjectIds();
  if (!ids.length) return;
  useDocumentStore.getState().updateDocument((doc) => void deleteObjects(doc, ids));
  useSessionStore.getState().select(null);
}

export function duplicateSelectedObjects(): string[] {
  const ids = selectedObjectIds();
  if (!ids.length) return [];
  let created: string[] = [];
  useDocumentStore.getState().updateDocument((doc) => {
    created = duplicateObjects(doc, ids);
  });
  if (created.length) useSessionStore.getState().selectMany('object', created);
  return created;
}

export function groupSelectedObjects(): string | null {
  const ids = selectedObjectIds();
  if (!ids.length) return null;
  let id: string | null = null;
  useDocumentStore.getState().updateDocument((doc) => {
    id = groupObjects(doc, ids);
  });
  if (id) useSessionStore.getState().select({ kind: 'object', id });
  return id;
}

export function ungroupSelected(): void {
  const ids = selectedObjectIds();
  const doc = useDocumentStore.getState().document;
  const groups = ids.filter((id) => doc && findObject(doc, id)?.kind === 'group');
  if (!groups.length) return;
  let children: string[] = [];
  useDocumentStore.getState().updateDocument((d) => {
    children = groups.flatMap((g) => ungroup(d, g));
  });
  if (children.length) useSessionStore.getState().selectMany('object', children);
  else useSessionStore.getState().select(null);
}

export function setObjectProp(id: string, path: string, value: unknown): void {
  useDocumentStore.getState().updateDocument((doc) => void setObjectValue(doc, id, path, value));
}

export function previewObjectProp(id: string, path: string, value: unknown): void {
  useDocumentStore.getState().previewEdit((doc) => void setObjectValue(doc, id, path, value));
}

/**
 * Scale with X/Y/Z locked together: `axis` becomes `value` and the other
 * axes follow by the same ratio (all become `value` when the axis was 0).
 */
export function lockedScale(scale: Vec3, axis: 'x' | 'y' | 'z', value: number): Vec3 {
  const r = (n: number) => Math.round(n * 1e5) / 1e5;
  const old = scale[axis];
  if (old === 0) return { x: value, y: value, z: value };
  const k = value / old;
  return { x: r(scale.x * k), y: r(scale.y * k), z: r(scale.z * k), [axis]: value };
}

function writeLockedScale(doc: ProjectDocument, id: string, axis: 'x' | 'y' | 'z', value: number): void {
  const obj = doc.scene.objects.find((o) => o.id === id);
  if (!obj) return;
  const next = lockedScale(obj.scale, axis, value);
  for (const a of ['x', 'y', 'z'] as const) setObjectValue(doc, id, `scale.${a}`, next[a]);
}

/** Set one scale axis with the scale lock on (one undo step). */
export function setLockedScale(id: string, axis: 'x' | 'y' | 'z', value: number): void {
  useDocumentStore.getState().updateDocument((doc) => writeLockedScale(doc, id, axis, value));
}

/** Live version for scrubbing (inside a beginEdit/commitEdit gesture). */
export function previewLockedScale(id: string, axis: 'x' | 'y' | 'z', value: number): void {
  useDocumentStore.getState().previewEdit((doc) => writeLockedScale(doc, id, axis, value));
}

export function setParent(id: string, parent: string | null): boolean {
  let ok = false;
  useDocumentStore.getState().updateDocument((doc) => {
    ok = reparent(doc, id, parent);
  });
  return ok;
}

export function setActiveCamera(id: string | null): void {
  useDocumentStore.getState().updateDocument((doc) => {
    doc.scene.activeCameraId = id;
  });
}

/** Live transform write from the gizmo (inside a beginEdit/commitEdit gesture). */
export function previewTransform(id: string, t: { position: Vec3; rotation: Vec3; scale: Vec3 }): void {
  const r = (n: number) => Math.round(n * 1e5) / 1e5;
  const v = (p: Vec3) => ({ x: r(p.x), y: r(p.y), z: r(p.z) });
  useDocumentStore.getState().previewEdit((doc) => {
    const o = findObject(doc, id);
    if (!o) return;
    o.position = v(t.position);
    o.rotation = v(t.rotation);
    o.scale = v(t.scale);
  });
}

/* ------------------------------------------------------------------ */
/* Scene environment (background, fog, glow — Lighting & Glow library) */
/* ------------------------------------------------------------------ */

function writeEnv(doc: ProjectDocument, path: string, value: unknown): void {
  const keys = path.split('.');
  let target = doc.scene.environment as unknown as Record<string, unknown>;
  for (const k of keys.slice(0, -1)) {
    const next = target[k];
    if (!next || typeof next !== 'object') return;
    target = next as Record<string, unknown>;
  }
  target[keys[keys.length - 1]] = value;
}

/** Set an environment value by path ("fog.near", "bloom", …) as one undo step. */
export function setEnvironmentValue(path: string, value: unknown): void {
  useDocumentStore.getState().updateDocument((doc) => writeEnv(doc, path, value));
}

/** Live version for scrubbing (inside a beginEdit/commitEdit gesture). */
export function previewEnvironmentValue(path: string, value: unknown): void {
  useDocumentStore.getState().previewEdit((doc) => writeEnv(doc, path, value));
}
