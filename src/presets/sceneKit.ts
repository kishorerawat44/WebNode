/**
 * Helpers for building 3D content in code (3D presets and the demo
 * project): primitives with geometry/material options, lights, cameras,
 * text, plus the shared animation and interaction helpers.
 */
import type { GeometryType, LightType, Material, ProjectDocument, SceneObject, Vec3 } from '../core/document/types';
import { createCamera, createGroup, createLight, createMesh, createText } from '../core/document/factory';
import { addObject } from '../core/scene/sceneOps';
import { insertTemplate } from '../engine/templates';
import { applyObjectMotion, type MotionKind, type MotionOptions } from '../agent/tools';

const DEG = Math.PI / 180;

export interface ObjectOptions {
  name?: string;
  parent?: string | null;
  position?: Partial<Vec3>;
  /** Degrees. */
  rotation?: Partial<Vec3>;
  scale?: Partial<Vec3> | number;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

function place(obj: SceneObject, o: ObjectOptions): void {
  if (o.name) obj.name = o.name;
  if (o.position) Object.assign(obj.position, o.position);
  if (o.rotation) for (const k of ['x', 'y', 'z'] as const) if (o.rotation[k] !== undefined) obj.rotation[k] = o.rotation[k]! * DEG;
  if (typeof o.scale === 'number') obj.scale = { x: o.scale, y: o.scale, z: o.scale };
  else if (o.scale) Object.assign(obj.scale, o.scale);
  if (o.castShadow !== undefined) obj.castShadow = o.castShadow;
  if (o.receiveShadow !== undefined) obj.receiveShadow = o.receiveShadow;
}

/** Offset a local position by the drop point. */
export function at(origin: Vec3, x = 0, y = 0, z = 0): Vec3 {
  return { x: origin.x + x, y: origin.y + y, z: origin.z + z };
}

export function mesh(doc: ProjectDocument, type: GeometryType, o: ObjectOptions & { params?: Record<string, number>; material?: Partial<Material> } = {}): SceneObject {
  const obj = createMesh(type);
  if (o.params) obj.geometry!.params = { ...obj.geometry!.params, ...o.params };
  if (o.material) {
    Object.assign(obj.material!, o.material);
    if (o.material.opacity !== undefined) obj.material!.transparent = o.material.opacity < 1;
  }
  place(obj, o);
  return addObject(doc, obj, o.parent ?? null);
}

export function light(doc: ProjectDocument, type: LightType, o: ObjectOptions & { color?: string; groundColor?: string; intensity?: number } = {}): SceneObject {
  const obj = createLight(type);
  if (o.color) obj.light!.color = o.color;
  if (o.groundColor) obj.light!.groundColor = o.groundColor;
  if (o.intensity !== undefined) obj.light!.intensity = o.intensity;
  place(obj, o);
  return addObject(doc, obj, o.parent ?? null);
}

/** A perspective camera at `position` looking along −Z, tilted down by `pitch` degrees. */
export function camera(doc: ProjectDocument, o: ObjectOptions & { fov?: number; pitch?: number; makeActive?: boolean } = {}): SceneObject {
  const obj = createCamera();
  if (o.fov) obj.camera!.fov = o.fov;
  place(obj, { ...o, rotation: { x: -(o.pitch ?? 0), ...o.rotation } });
  addObject(doc, obj, o.parent ?? null);
  if (o.makeActive) doc.scene.activeCameraId = obj.id;
  return obj;
}

export function group(doc: ProjectDocument, o: ObjectOptions = {}): SceneObject {
  const obj = createGroup();
  place(obj, o);
  return addObject(doc, obj, o.parent ?? null);
}

export function text3d(doc: ProjectDocument, content: string, o: ObjectOptions & { size?: number; material?: Partial<Material> } = {}): SceneObject {
  const obj = createText(content);
  if (o.size) obj.text!.size = o.size;
  if (o.material) Object.assign(obj.material!, o.material);
  place(obj, o);
  return addObject(doc, obj, o.parent ?? null);
}

export function animate(doc: ProjectDocument, obj: SceneObject, motion: MotionKind, o: MotionOptions = {}): void {
  applyObjectMotion(doc, obj, motion, o);
}

/** A looping motion repeated to fill [0, total] seconds (so it loops with the timeline). */
export function loopMotion(doc: ProjectDocument, obj: SceneObject, motion: MotionKind, period: number, total: number, o: Omit<MotionOptions, 'start' | 'duration'> = {}): void {
  const n = Math.max(1, Math.round(total / period));
  // A spin is one continuous track (n turns); repeating it would jump back at each cycle.
  if (motion === 'spin') return void applyObjectMotion(doc, obj, 'spin', { ...o, start: 0, duration: total, amount: n * (o.amount ?? 1) });
  const d = total / n;
  for (let i = 0; i < n; i++) applyObjectMotion(doc, obj, motion, { ...o, start: i * d, duration: d });
}

/** Insert a Node Lab interaction template below the existing graph. */
export function interaction(doc: ProjectDocument, templateId: string, targetId: string): string[] {
  const y = doc.nodeGraph.nodes.length ? Math.max(...doc.nodeGraph.nodes.map((n) => n.position.y)) + 320 : 0;
  return insertTemplate(doc, templateId, targetId, { x: 0, y });
}
