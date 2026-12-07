/**
 * Animatable / node-drivable scene object properties — the single list
 * shared by the timeline, the node sinks, the inspector and the renderer.
 *
 * Numeric properties are addressed by a dotted path ("position.x",
 * "material.opacity"). `visible` is numeric too (≥ 0.5 = visible) so the
 * timeline can animate visibility with step easing. Colours are strings
 * and are only written by node sinks (`writeColor`).
 */
import type { ObjectKind, SceneObject } from '../core/document/types';

export interface PropertyDef {
  path: string;
  label: string;
  group: 'Transform' | 'Visibility' | 'Material' | 'Light' | 'Camera';
  /** Object kinds that have this property. */
  kinds: readonly ObjectKind[];
  min?: number;
  max?: number;
  step?: number;
}

const ALL: readonly ObjectKind[] = ['mesh', 'model', 'group', 'camera', 'light', 'text'];
const SHADED: readonly ObjectKind[] = ['mesh', 'text', 'model'];

export const NUMERIC_PROPERTIES: readonly PropertyDef[] = [
  { path: 'position.x', label: 'Position X', group: 'Transform', kinds: ALL, step: 0.1 },
  { path: 'position.y', label: 'Position Y', group: 'Transform', kinds: ALL, step: 0.1 },
  { path: 'position.z', label: 'Position Z', group: 'Transform', kinds: ALL, step: 0.1 },
  { path: 'rotation.x', label: 'Rotation X (rad)', group: 'Transform', kinds: ALL, step: 0.05 },
  { path: 'rotation.y', label: 'Rotation Y (rad)', group: 'Transform', kinds: ALL, step: 0.05 },
  { path: 'rotation.z', label: 'Rotation Z (rad)', group: 'Transform', kinds: ALL, step: 0.05 },
  { path: 'scale.x', label: 'Scale X', group: 'Transform', kinds: ALL, step: 0.05 },
  { path: 'scale.y', label: 'Scale Y', group: 'Transform', kinds: ALL, step: 0.05 },
  { path: 'scale.z', label: 'Scale Z', group: 'Transform', kinds: ALL, step: 0.05 },
  { path: 'scale.uniform', label: 'Scale (uniform)', group: 'Transform', kinds: ALL, step: 0.05 },
  { path: 'visible', label: 'Visible (0/1)', group: 'Visibility', kinds: ALL, min: 0, max: 1, step: 1 },
  { path: 'material.opacity', label: 'Opacity', group: 'Material', kinds: SHADED, min: 0, max: 1, step: 0.01 },
  { path: 'material.metalness', label: 'Metalness', group: 'Material', kinds: SHADED, min: 0, max: 1, step: 0.01 },
  { path: 'material.roughness', label: 'Roughness', group: 'Material', kinds: SHADED, min: 0, max: 1, step: 0.01 },
  { path: 'material.emissiveIntensity', label: 'Emissive intensity', group: 'Material', kinds: SHADED, min: 0, step: 0.05 },
  { path: 'material.lightMapIntensity', label: 'Lightmap intensity', group: 'Material', kinds: ['mesh'], min: 0, step: 0.05 },
  { path: 'light.intensity', label: 'Light intensity', group: 'Light', kinds: ['light'], min: 0, step: 0.1 },
  { path: 'light.width', label: 'Area light width', group: 'Light', kinds: ['light'], min: 0.01, step: 0.05 },
  { path: 'light.height', label: 'Area light height', group: 'Light', kinds: ['light'], min: 0.01, step: 0.05 },
  { path: 'camera.fov', label: 'Field of view', group: 'Camera', kinds: ['camera'], min: 1, max: 179, step: 1 },
  { path: 'camera.zoom', label: 'Zoom (orthographic)', group: 'Camera', kinds: ['camera'], min: 0.01, step: 0.05 },
];

export const COLOR_PROPERTIES = [
  { path: 'material.color', label: 'Material colour' },
  { path: 'material.emissive', label: 'Emissive colour' },
  { path: 'light.color', label: 'Light colour' },
] as const;

const BY_PATH = new Map(NUMERIC_PROPERTIES.map((p) => [p.path, p]));

export function propertyDef(path: string): PropertyDef | undefined {
  return BY_PATH.get(path);
}

export function propertiesFor(obj: SceneObject): PropertyDef[] {
  return NUMERIC_PROPERTIES.filter((p) => p.kinds.includes(obj.kind) && readProperty(obj, p.path) !== undefined);
}

/** Read a numeric property (undefined when the object has no such property). */
export function readProperty(obj: SceneObject, path: string): number | undefined {
  switch (path) {
    case 'visible':
      return obj.visible ? 1 : 0;
    case 'scale.uniform':
      return obj.scale.x;
  }
  const [head, key] = path.split('.');
  if (!key) return undefined;
  const group = (obj as unknown as Record<string, unknown>)[head];
  if (!group || typeof group !== 'object') return undefined;
  const value = (group as Record<string, unknown>)[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** Write a numeric property in place. Unknown paths and non-finite values are ignored. */
export function writeProperty(obj: SceneObject, path: string, value: number): void {
  if (!Number.isFinite(value) || !BY_PATH.has(path)) return;
  if (path === 'visible') {
    obj.visible = value >= 0.5;
    return;
  }
  if (path === 'scale.uniform') {
    obj.scale = { x: value, y: value, z: value };
    return;
  }
  const [head, key] = path.split('.');
  const group = (obj as unknown as Record<string, unknown>)[head];
  if (!group || typeof group !== 'object' || !(key in group)) return;
  (group as Record<string, number>)[key] = value;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export function writeColor(obj: SceneObject, path: string, hex: string): void {
  if (!HEX.test(hex)) return;
  if (path === 'material.color' && obj.material) obj.material.color = hex;
  else if (path === 'material.emissive' && obj.material) obj.material.emissive = hex;
  else if (path === 'light.color' && obj.light) obj.light.color = hex;
}

/* ------------------------------------------------------------------ */
/* Overrides: runtime values layered over the document                 */
/* ------------------------------------------------------------------ */

/** objectId → property path → value (numbers, or #rrggbb for colours). */
export type Overrides = Map<string, Map<string, number | string>>;

export function setOverride(overrides: Overrides, objectId: string, path: string, value: number | string): void {
  let entry = overrides.get(objectId);
  if (!entry) {
    entry = new Map();
    overrides.set(objectId, entry);
  }
  entry.set(path, value);
}

/** Merge `top` over `base` (top wins). Returns a new map. */
export function mergeOverrides(base: Overrides, top: Overrides): Overrides {
  const out: Overrides = new Map();
  for (const [id, props] of base) out.set(id, new Map(props));
  for (const [id, props] of top) for (const [path, v] of props) setOverride(out, id, path, v);
  return out;
}

/** A copy of `obj` with its overrides applied (the input is never mutated). */
export function resolveObject(obj: SceneObject, props: Map<string, number | string> | undefined): SceneObject {
  if (!props || props.size === 0) return obj;
  const copy: SceneObject = structuredClone(obj);
  for (const [path, value] of props) {
    if (typeof value === 'number') writeProperty(copy, path, value);
    else writeColor(copy, path, value);
  }
  return copy;
}

/** Linear RGBA (0..1, the Node Lab Color output) → sRGB #rrggbb. */
export function linearToHex(rgba: readonly number[]): string {
  const channel = (c: number) => {
    const v = Math.min(1, Math.max(0, Number.isFinite(c) ? c : 0));
    const s = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    return Math.round(s * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(rgba[0] ?? 0)}${channel(rgba[1] ?? 0)}${channel(rgba[2] ?? 0)}`;
}
