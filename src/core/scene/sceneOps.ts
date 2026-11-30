/**
 * Scene editing operations — pure mutations of a draft document (call
 * inside `updateDocument`). Shared by the 3D viewport, outline,
 * properties panel, AI apply and tests.
 */
import type { ProjectDocument, SceneObject, Vec3 } from '../document/types';
import { createGroup } from '../document/factory';
import { createId } from '../document/ids';
import { descendantIds, findObject } from '../document/queries';

/** Ids plus all their descendants, without duplicates, in document order. */
export function withDescendants(doc: ProjectDocument, ids: Iterable<string>): string[] {
  const set = new Set<string>();
  for (const id of ids) {
    if (!findObject(doc, id)) continue;
    set.add(id);
    for (const d of descendantIds(doc, id)) set.add(d);
  }
  return doc.scene.objects.filter((o) => set.has(o.id)).map((o) => o.id);
}

/** Top-most ids of a selection (drop ids whose ancestor is also selected). */
export function topLevel(doc: ProjectDocument, ids: readonly string[]): string[] {
  const set = new Set(ids);
  return ids.filter((id) => {
    let p = findObject(doc, id)?.parent ?? null;
    const seen = new Set<string>();
    while (p && !seen.has(p)) {
      if (set.has(p)) return false;
      seen.add(p);
      p = findObject(doc, p)?.parent ?? null;
    }
    return true;
  });
}

export function addObject(doc: ProjectDocument, obj: SceneObject, parent: string | null = null): SceneObject {
  obj.parent = parent && findObject(doc, parent) ? parent : null;
  doc.scene.objects.push(obj);
  if (obj.kind === 'camera' && !doc.scene.activeCameraId) doc.scene.activeCameraId = obj.id;
  return obj;
}

/** Delete objects with their descendants; drops their animation tracks and fixes the active camera. */
export function deleteObjects(doc: ProjectDocument, ids: Iterable<string>): string[] {
  const gone = new Set(withDescendants(doc, ids));
  doc.scene.objects = doc.scene.objects.filter((o) => !gone.has(o.id));
  doc.animations.tracks = doc.animations.tracks.filter((t) => !gone.has(t.targetId));
  if (doc.scene.activeCameraId && gone.has(doc.scene.activeCameraId)) {
    doc.scene.activeCameraId = doc.scene.objects.find((o) => o.kind === 'camera')?.id ?? null;
  }
  return [...gone];
}

/**
 * Duplicate objects (with descendants) under the same parents, with fresh
 * ids and " copy" names. Returns the ids of the new top-level copies.
 */
export function duplicateObjects(doc: ProjectDocument, ids: readonly string[], offset: Vec3 = { x: 0.5, y: 0, z: 0.5 }): string[] {
  const tops = topLevel(doc, ids.filter((id) => findObject(doc, id)));
  const all = withDescendants(doc, tops);
  const map = new Map(all.map((id) => [id, createId('obj')]));
  const created: string[] = [];
  for (const id of all) {
    const src = findObject(doc, id) as SceneObject;
    const copy = structuredClone(src);
    copy.id = map.get(id) as string;
    const isTop = tops.includes(id);
    copy.parent = isTop ? src.parent : (map.get(src.parent as string) ?? null);
    if (isTop) {
      copy.name = `${src.name} copy`;
      copy.position = { x: src.position.x + offset.x, y: src.position.y + offset.y, z: src.position.z + offset.z };
      created.push(copy.id);
    }
    doc.scene.objects.push(copy);
  }
  return created;
}

/** True when making `parent` the parent of `id` would create a cycle. */
export function wouldCycle(doc: ProjectDocument, id: string, parent: string | null): boolean {
  if (parent === null) return false;
  return parent === id || descendantIds(doc, id).includes(parent);
}

/** Re-parent (keeps local transforms). Refuses cycles and unknown parents. */
export function reparent(doc: ProjectDocument, id: string, parent: string | null): boolean {
  const obj = findObject(doc, id);
  if (!obj || (parent !== null && !findObject(doc, parent)) || wouldCycle(doc, id, parent)) return false;
  obj.parent = parent;
  return true;
}

/**
 * Group objects: a new group at the selection's average position, under
 * the first object's parent; children keep their world placement for
 * translation (positions are re-expressed relative to the group).
 */
export function groupObjects(doc: ProjectDocument, ids: readonly string[], name = 'Group'): string | null {
  const tops = topLevel(doc, ids.filter((id) => findObject(doc, id)));
  if (!tops.length) return null;
  const objs = tops.map((id) => findObject(doc, id) as SceneObject);
  const parent = objs[0].parent;
  const sameParent = objs.filter((o) => o.parent === parent);
  const c = sameParent.reduce((a, o) => ({ x: a.x + o.position.x, y: a.y + o.position.y, z: a.z + o.position.z }), { x: 0, y: 0, z: 0 });
  const n = sameParent.length;
  const group = createGroup(name);
  group.parent = parent;
  group.position = { x: c.x / n, y: c.y / n, z: c.z / n };
  const index = Math.min(...sameParent.map((o) => doc.scene.objects.indexOf(o)));
  doc.scene.objects.splice(index, 0, group);
  for (const o of sameParent) {
    o.parent = group.id;
    o.position = { x: o.position.x - group.position.x, y: o.position.y - group.position.y, z: o.position.z - group.position.z };
  }
  return group.id;
}

/** Ungroup: children move to the group's parent (translation preserved), the group is removed. */
export function ungroup(doc: ProjectDocument, groupId: string): string[] {
  const group = findObject(doc, groupId);
  if (!group || group.kind !== 'group') return [];
  const children = doc.scene.objects.filter((o) => o.parent === groupId);
  for (const o of children) {
    o.parent = group.parent;
    o.position = { x: o.position.x + group.position.x, y: o.position.y + group.position.y, z: o.position.z + group.position.z };
  }
  doc.scene.objects = doc.scene.objects.filter((o) => o.id !== groupId);
  return children.map((o) => o.id);
}

/** Set a nested value by dotted path on an object (e.g. `material.roughness`). */
export function setObjectValue(doc: ProjectDocument, id: string, path: string, value: unknown): boolean {
  const obj = findObject(doc, id) as unknown as Record<string, unknown> | undefined;
  if (!obj) return false;
  const keys = path.split('.');
  let target: Record<string, unknown> = obj;
  for (const k of keys.slice(0, -1)) {
    const next = target[k];
    if (!next || typeof next !== 'object') return false;
    target = next as Record<string, unknown>;
  }
  target[keys[keys.length - 1]] = value;
  return true;
}
