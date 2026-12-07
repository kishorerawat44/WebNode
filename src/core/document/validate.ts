/**
 * Document validation (Milestone 3.1R, audit finding H).
 *
 * Two levels:
 *
 *  1. **Structural validation** (`assertValidStructure`) — runs on every
 *     load. Every collection must be an array of objects with a non-empty
 *     string `id`, ids must be unique within their collection, and fields
 *     the app reads (names, numbers, flags, positions) must have the right
 *     primitive type. A file that fails is rejected with a precise message
 *     (e.g. `scene.objects[2].id must be a non-empty string`) — malformed
 *     documents never reach the UI, so they cannot crash it.
 *
 *  2. **Reference checks** (`findReferenceIssues`) — non-fatal integrity
 *     issues between valid entities: edges to missing nodes, object parents
 *     that do not exist or form a cycle, tracks targeting missing entities.
 *     These are reported (Validation panel) instead of rejecting the file,
 *     so a user never loses a project over a dangling link. Every consumer
 *     must treat references as possibly dangling and look them up safely.
 *
 * Schema v2 (TD-016 resolved): pages own a flat element collection whose
 * tree is `root` + `children`; cameras and lights are scene objects.
 * `assertValidV1Structure` validates old files before migration.
 */
import type { ProjectDocument } from './types';
import type { V1ProjectDocument } from './v1';

export class DocumentValidationError extends Error {
  /** Every structural problem found (the message shows the first few). */
  readonly problems: string[];

  constructor(problems: string[]) {
    const shown = problems.slice(0, 3).join('; ');
    const more = problems.length > 3 ? ` (and ${problems.length - 3} more)` : '';
    super(`Project document is malformed: ${shown}${more}`);
    this.name = 'DocumentValidationError';
    this.problems = problems;
  }
}

type Rec = Record<string, unknown>;

function isRecord(value: unknown): value is Rec {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

class Checker {
  readonly problems: string[] = [];

  fail(path: string, expected: string) {
    this.problems.push(`${path} must be ${expected}`);
  }

  record(value: unknown, path: string): value is Rec {
    if (!isRecord(value)) {
      this.fail(path, 'an object');
      return false;
    }
    return true;
  }

  string(obj: Rec, key: string, path: string, nonEmpty = false) {
    const v = obj[key];
    if (typeof v !== 'string' || (nonEmpty && v.length === 0)) {
      this.fail(`${path}.${key}`, nonEmpty ? 'a non-empty string' : 'a string');
    }
  }

  number(obj: Rec, key: string, path: string) {
    if (!isFiniteNumber(obj[key])) this.fail(`${path}.${key}`, 'a finite number');
  }

  boolean(obj: Rec, key: string, path: string) {
    if (typeof obj[key] !== 'boolean') this.fail(`${path}.${key}`, 'true or false');
  }

  vector(obj: Rec, key: string, path: string, axes: readonly string[]) {
    const v = obj[key];
    if (!this.record(v, `${path}.${key}`)) return;
    for (const axis of axes) this.number(v, axis, `${path}.${key}`);
  }

  optionalRecord(obj: Rec, key: string, path: string) {
    if (obj[key] !== undefined && !isRecord(obj[key])) this.fail(`${path}.${key}`, 'an object');
  }

  /**
   * Validate an entity collection: array of objects with unique non-empty
   * string ids. Calls `each` for every valid entity. Returns the id set.
   */
  collection(value: unknown, path: string, each?: (item: Rec, itemPath: string) => void): Set<string> {
    const ids = new Set<string>();
    if (!Array.isArray(value)) {
      this.fail(path, 'an array');
      return ids;
    }
    value.forEach((item, index) => {
      const itemPath = `${path}[${index}]`;
      if (!this.record(item, itemPath)) return;
      const id = item.id;
      if (typeof id !== 'string' || id.length === 0) {
        this.fail(`${itemPath}.id`, 'a non-empty string');
        return;
      }
      if (ids.has(id)) {
        this.problems.push(`${itemPath}.id "${id}" is a duplicate`);
        return;
      }
      ids.add(id);
      each?.(item, itemPath);
    });
    return ids;
  }
}

const XYZ = ['x', 'y', 'z'] as const;

/**
 * Schema v1 structural validation — applied to v0/v1 files after the
 * v0 → v1 fill and before the v1 → v2 migration, so migration only ever
 * sees well-formed v1 data and errors keep their v1 paths.
 */
export function assertValidV1Structure(doc: unknown): V1ProjectDocument {
  const c = new Checker();
  if (!c.record(doc, 'document')) throw new DocumentValidationError(c.problems);
  for (const key of ['meta', 'website', 'scene', 'animations', 'effects', 'nodeGraph']) {
    if (doc[key] === undefined || doc[key] === null) {
      throw new DocumentValidationError([`document is missing required section "${key}"`]);
    }
  }

  // meta
  const meta = doc.meta;
  if (c.record(meta, 'meta')) {
    c.string(meta, 'id', 'meta', true);
    c.string(meta, 'name', 'meta');
    c.number(meta, 'schemaVersion', 'meta');
    c.number(meta, 'createdAt', 'meta');
    c.number(meta, 'updatedAt', 'meta');
    c.string(meta, 'createdBy', 'meta');
  }

  // website
  if (c.record(doc.website, 'website')) {
    c.collection(doc.website.sections, 'website.sections', (s, p) => {
      c.string(s, 'type', p, true);
      if (!Array.isArray(s.children) || s.children.some((child) => typeof child !== 'string')) {
        c.fail(`${p}.children`, 'an array of ids');
      }
      c.optionalRecord(s, 'content', p);
      c.optionalRecord(s, 'layout', p);
      c.optionalRecord(s, 'responsive', p);
    });
  }

  // scene
  if (c.record(doc.scene, 'scene')) {
    const scene = doc.scene;
    c.collection(scene.objects, 'scene.objects', (o, p) => {
      c.string(o, 'type', p, true);
      c.vector(o, 'position', p, XYZ);
      c.vector(o, 'rotation', p, XYZ);
      c.vector(o, 'scale', p, XYZ);
      c.boolean(o, 'visible', p);
      if (o.parent !== null && typeof o.parent !== 'string') c.fail(`${p}.parent`, 'an object id or null');
      c.optionalRecord(o, 'params', p);
    });
    c.collection(scene.cameras, 'scene.cameras', (cam, p) => {
      c.vector(cam, 'position', p, XYZ);
      c.vector(cam, 'rotation', p, XYZ);
      c.number(cam, 'fov', p);
      c.number(cam, 'near', p);
      c.number(cam, 'far', p);
      c.boolean(cam, 'active', p);
    });
    c.collection(scene.lights, 'scene.lights', (light, p) => {
      c.string(light, 'type', p, true);
      c.vector(light, 'position', p, XYZ);
      c.string(light, 'color', p);
      c.number(light, 'intensity', p);
      c.boolean(light, 'castShadow', p);
    });
    if (c.record(scene.environment, 'scene.environment')) {
      c.string(scene.environment, 'preset', 'scene.environment');
      c.number(scene.environment, 'exposure', 'scene.environment');
      c.string(scene.environment, 'toneMapping', 'scene.environment');
    }
  }

  // animations
  if (c.record(doc.animations, 'animations')) {
    c.collection(doc.animations.tracks, 'animations.tracks', (t, p) => {
      c.string(t, 'targetId', p);
      c.string(t, 'property', p);
      c.boolean(t, 'visible', p);
      c.boolean(t, 'locked', p);
      c.collection(t.keyframes, `${p}.keyframes`, (k, kp) => {
        c.number(k, 'time', kp);
        c.number(k, 'value', kp);
        c.string(k, 'interpolation', kp, true);
      });
    });
  }

  // effects
  if (c.record(doc.effects, 'effects')) {
    c.collection(doc.effects.instances, 'effects.instances', (e, p) => {
      c.string(e, 'preset', p, true);
      c.optionalRecord(e, 'params', p);
    });
  }

  // node graph
  if (c.record(doc.nodeGraph, 'nodeGraph')) {
    c.collection(doc.nodeGraph.nodes, 'nodeGraph.nodes', (n, p) => {
      c.string(n, 'type', p, true);
      c.string(n, 'category', p, true);
      c.vector(n, 'position', p, ['x', 'y']);
      c.boolean(n, 'collapsed', p);
      c.optionalRecord(n, 'params', p);
    });
    c.collection(doc.nodeGraph.edges, 'nodeGraph.edges', (e, p) => {
      c.string(e, 'source', p, true);
      c.string(e, 'target', p, true);
      c.string(e, 'sourcePort', p);
      c.string(e, 'targetPort', p);
    });
  }

  if (c.problems.length > 0) throw new DocumentValidationError(c.problems);
  return doc as unknown as V1ProjectDocument;
}

const ELEMENT_TYPES = ['section', 'container', 'heading', 'text', 'image', 'button', 'link', 'navigation', 'card', 'scene3d', 'video', 'spacer'];
const OBJECT_KINDS = ['mesh', 'model', 'group', 'camera', 'light', 'text'];
const GEOMETRY_TYPES = ['box', 'sphere', 'plane', 'cylinder', 'cone', 'torus'];
const LIGHT_TYPES = ['directional', 'point', 'spot', 'ambient', 'hemisphere'];
/** v2 adds the area light (Lighting & Glow library). */
const V2_LIGHT_TYPES = [...LIGHT_TYPES, 'area'];
const PATTERN_KINDS = ['dots', 'grid', 'lines'];
const ASSET_KINDS = ['image', 'model'];
const INTERPOLATION_IDS = ['linear', 'ease-in', 'ease-out', 'ease-in-out', 'cubic-in', 'cubic-out', 'cubic-in-out', 'step'];
const XY = ['x', 'y'] as const;

function oneOf(c: Checker, obj: Rec, key: string, path: string, values: readonly string[]) {
  if (typeof obj[key] !== 'string' || !values.includes(obj[key] as string)) {
    c.fail(`${path}.${key}`, `one of ${values.join(', ')}`);
  }
}

function stringMap(c: Checker, value: unknown, path: string) {
  if (!c.record(value, path)) return;
  for (const [k, v] of Object.entries(value)) {
    if (typeof v !== 'string') c.fail(`${path}.${k}`, 'a string');
  }
}

function idList(c: Checker, obj: Rec, key: string, path: string) {
  if (!Array.isArray(obj[key]) || (obj[key] as unknown[]).some((v) => typeof v !== 'string')) {
    c.fail(`${path}.${key}`, 'an array of ids');
  }
}

function nullableString(c: Checker, obj: Rec, key: string, path: string) {
  if (obj[key] !== null && typeof obj[key] !== 'string') c.fail(`${path}.${key}`, 'a string or null');
}

/* Optional fields (Lighting & Glow): absent is fine; present must be well-formed. */
function optNumber(c: Checker, obj: Rec, key: string, path: string) {
  if (obj[key] !== undefined) c.number(obj, key, path);
}

function optNullableString(c: Checker, obj: Rec, key: string, path: string) {
  if (obj[key] !== undefined) nullableString(c, obj, key, path);
}

/** Optional, nullable record: returns it when present and an object. */
function optNullableRecord(c: Checker, obj: Rec, key: string, path: string): Rec | null {
  const v = obj[key];
  if (v === undefined || v === null) return null;
  return c.record(v, `${path}.${key}`) ? v : null;
}

/**
 * Throw DocumentValidationError unless `doc` has the schema v2 structure
 * the app relies on. Returns the same object typed as ProjectDocument.
 */
export function assertValidStructure(doc: unknown): ProjectDocument {
  const c = new Checker();
  if (!c.record(doc, 'document')) throw new DocumentValidationError(c.problems);
  for (const key of ['meta', 'website', 'scene', 'assets', 'animations', 'effects', 'nodeGraph', 'exportSettings']) {
    if (doc[key] === undefined || doc[key] === null) {
      throw new DocumentValidationError([`document is missing required section "${key}"`]);
    }
  }

  // meta
  const meta = doc.meta;
  if (c.record(meta, 'meta')) {
    c.string(meta, 'id', 'meta', true);
    c.string(meta, 'name', 'meta');
    c.number(meta, 'schemaVersion', 'meta');
    c.number(meta, 'createdAt', 'meta');
    c.number(meta, 'updatedAt', 'meta');
    c.string(meta, 'createdBy', 'meta');
  }

  // website
  if (c.record(doc.website, 'website')) {
    c.collection(doc.website.pages, 'website.pages', (page, p) => {
      c.string(page, 'name', p);
      c.string(page, 'slug', p);
      c.string(page, 'title', p);
      idList(c, page, 'root', p);
      c.collection(page.elements, `${p}.elements`, (el, ep) => {
        c.string(el, 'name', ep);
        oneOf(c, el, 'type', ep, ELEMENT_TYPES);
        idList(c, el, 'children', ep);
        if (c.record(el.props, `${ep}.props`)) {
          for (const [k, v] of Object.entries(el.props)) {
            if (!['string', 'number', 'boolean'].includes(typeof v)) c.fail(`${ep}.props.${k}`, 'a string, number or boolean');
          }
        }
        stringMap(c, el.style, `${ep}.style`);
        if (c.record(el.responsive, `${ep}.responsive`)) {
          for (const bp of ['tablet', 'mobile']) {
            if (el.responsive[bp] !== undefined) stringMap(c, el.responsive[bp], `${ep}.responsive.${bp}`);
          }
        }
        c.boolean(el, 'visible', ep);
        c.boolean(el, 'locked', ep);
        c.optionalRecord(el, 'extra', ep);
      });
    });
    if (c.record(doc.website.theme, 'website.theme')) {
      for (const key of ['fontFamily', 'background', 'text', 'accent']) c.string(doc.website.theme, key, 'website.theme');
    }
  }

  // scene
  if (c.record(doc.scene, 'scene')) {
    const scene = doc.scene;
    c.collection(scene.objects, 'scene.objects', (o, p) => {
      c.string(o, 'name', p);
      oneOf(c, o, 'kind', p, OBJECT_KINDS);
      nullableString(c, o, 'parent', p);
      if (o.parent !== null && typeof o.parent !== 'string') c.fail(`${p}.parent`, 'an object id or null');
      c.vector(o, 'position', p, XYZ);
      c.vector(o, 'rotation', p, XYZ);
      c.vector(o, 'scale', p, XYZ);
      for (const key of ['visible', 'locked', 'castShadow', 'receiveShadow']) c.boolean(o, key, p);
      c.optionalRecord(o, 'extra', p);
      if (o.kind === 'mesh' && c.record(o.geometry, `${p}.geometry`)) {
        oneOf(c, o.geometry, 'type', `${p}.geometry`, GEOMETRY_TYPES);
        if (c.record(o.geometry.params, `${p}.geometry.params`)) {
          for (const k of Object.keys(o.geometry.params)) c.number(o.geometry.params, k, `${p}.geometry.params`);
        }
      }
      if (o.material !== undefined && c.record(o.material, `${p}.material`)) {
        const m = o.material;
        const mp = `${p}.material`;
        oneOf(c, m, 'type', mp, ['standard', 'basic']);
        for (const k of ['color', 'emissive']) c.string(m, k, mp);
        for (const k of ['metalness', 'roughness', 'opacity', 'emissiveIntensity']) c.number(m, k, mp);
        for (const k of ['transparent', 'wireframe', 'doubleSided']) c.boolean(m, k, mp);
        nullableString(c, m, 'map', mp);
        nullableString(c, m, 'normalMap', mp);
        c.vector(m, 'uvRepeat', mp, XY);
        c.vector(m, 'uvOffset', mp, XY);
        optNullableString(c, m, 'lightMap', mp);
        optNumber(c, m, 'lightMapIntensity', mp);
        const pattern = optNullableRecord(c, m, 'emissivePattern', mp);
        if (pattern) {
          oneOf(c, pattern, 'kind', `${mp}.emissivePattern`, PATTERN_KINDS);
          for (const k of ['count', 'size']) c.number(pattern, k, `${mp}.emissivePattern`);
        }
        const reflection = optNullableRecord(c, m, 'reflection', mp);
        if (reflection) for (const k of ['strength', 'resolution']) c.number(reflection, k, `${mp}.reflection`);
      }
      if (o.kind === 'light' && c.record(o.light, `${p}.light`)) {
        oneOf(c, o.light, 'type', `${p}.light`, V2_LIGHT_TYPES);
        for (const k of ['color', 'groundColor']) c.string(o.light, k, `${p}.light`);
        for (const k of ['intensity', 'distance', 'angle', 'penumbra', 'decay']) c.number(o.light, k, `${p}.light`);
        for (const k of ['width', 'height']) optNumber(c, o.light, k, `${p}.light`);
      }
      if (o.kind === 'camera' && c.record(o.camera, `${p}.camera`)) {
        oneOf(c, o.camera, 'projection', `${p}.camera`, ['perspective', 'orthographic']);
        for (const k of ['fov', 'near', 'far', 'zoom']) c.number(o.camera, k, `${p}.camera`);
      }
      if (o.kind === 'model' && c.record(o.model, `${p}.model`)) {
        c.string(o.model, 'assetId', `${p}.model`);
        nullableString(c, o.model, 'animation', `${p}.model`);
      }
      if (o.kind === 'text' && c.record(o.text, `${p}.text`)) {
        c.string(o.text, 'content', `${p}.text`);
        c.number(o.text, 'size', `${p}.text`);
      }
    });
    nullableString(c, scene, 'activeCameraId', 'scene');
    if (c.record(scene.environment, 'scene.environment')) {
      const env = scene.environment;
      for (const k of ['background', 'preset', 'toneMapping']) c.string(env, k, 'scene.environment');
      c.number(env, 'exposure', 'scene.environment');
      if (env.fog !== null && c.record(env.fog, 'scene.environment.fog')) {
        c.string(env.fog, 'color', 'scene.environment.fog');
        c.number(env.fog, 'near', 'scene.environment.fog');
        c.number(env.fog, 'far', 'scene.environment.fog');
        if (env.fog.mode !== undefined) oneOf(c, env.fog, 'mode', 'scene.environment.fog', ['linear', 'exp2']);
        for (const k of ['density', 'heightFalloff', 'heightBase']) optNumber(c, env.fog, k, 'scene.environment.fog');
      }
      const bloom = optNullableRecord(c, env, 'bloom', 'scene.environment');
      if (bloom) for (const k of ['strength', 'threshold', 'radius']) c.number(bloom, k, 'scene.environment.bloom');
    }
  }

  // assets
  c.collection(doc.assets, 'assets', (a, p) => {
    c.string(a, 'name', p);
    oneOf(c, a, 'kind', p, ASSET_KINDS);
    c.string(a, 'mime', p);
    c.number(a, 'size', p);
    c.string(a, 'hash', p, true);
    c.number(a, 'createdAt', p);
    if (a.bounds !== undefined) {
      const b = a.bounds as Rec;
      const tuple = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(isFiniteNumber);
      if (!isRecord(b) || !tuple(b.min) || !tuple(b.max)) c.fail(`${p}.bounds`, '{ min: [x, y, z], max: [x, y, z] } with finite numbers');
    }
  });

  // animations
  if (c.record(doc.animations, 'animations')) {
    const anim = doc.animations;
    c.number(anim, 'duration', 'animations');
    c.number(anim, 'fps', 'animations');
    c.boolean(anim, 'loop', 'animations');
    c.boolean(anim, 'autoplay', 'animations');
    c.collection(anim.tracks, 'animations.tracks', (t, p) => {
      c.string(t, 'targetId', p);
      c.string(t, 'property', p);
      c.boolean(t, 'visible', p);
      c.boolean(t, 'locked', p);
      c.collection(t.keyframes, `${p}.keyframes`, (k, kp) => {
        c.number(k, 'time', kp);
        c.number(k, 'value', kp);
        oneOf(c, k, 'interpolation', kp, INTERPOLATION_IDS);
      });
    });
  }

  // effects
  if (c.record(doc.effects, 'effects')) {
    c.collection(doc.effects.instances, 'effects.instances', (e, p) => {
      c.string(e, 'preset', p, true);
      c.optionalRecord(e, 'params', p);
    });
  }

  // node graph
  if (c.record(doc.nodeGraph, 'nodeGraph')) {
    c.collection(doc.nodeGraph.nodes, 'nodeGraph.nodes', (n, p) => {
      c.string(n, 'type', p, true);
      c.number(n, 'typeVersion', p);
      c.string(n, 'category', p, true);
      c.vector(n, 'position', p, XY);
      c.boolean(n, 'collapsed', p);
      c.optionalRecord(n, 'params', p);
    });
    c.collection(doc.nodeGraph.edges, 'nodeGraph.edges', (e, p) => {
      c.string(e, 'source', p, true);
      c.string(e, 'target', p, true);
      c.string(e, 'sourcePort', p);
      c.string(e, 'targetPort', p);
    });
    c.collection(doc.nodeGraph.comments, 'nodeGraph.comments', (m, p) => {
      c.string(m, 'text', p);
      c.vector(m, 'position', p, XY);
      c.number(m, 'width', p);
      c.number(m, 'height', p);
      c.string(m, 'color', p);
    });
  }

  // export settings
  if (c.record(doc.exportSettings, 'exportSettings')) {
    const s = doc.exportSettings;
    for (const k of ['siteTitle', 'description', 'language']) c.string(s, k, 'exportSettings');
    c.boolean(s, 'includeProjectFile', 'exportSettings');
    c.number(s, 'maxPixelRatio', 'exportSettings');
  }

  if (c.problems.length > 0) throw new DocumentValidationError(c.problems);
  return doc as unknown as ProjectDocument;
}

/** A non-fatal integrity issue between entities. */
export interface ReferenceIssue {
  /** Path of the entity holding the bad reference. */
  path: string;
  message: string;
  severity?: 'error' | 'warning';
}

/**
 * Find dangling or cyclic references in a structurally valid document.
 * Never throws; returns an empty list for a consistent document.
 */
export function findReferenceIssues(doc: ProjectDocument): ReferenceIssue[] {
  const issues: ReferenceIssue[] = [];

  // Graph edges must connect existing nodes.
  const nodeIds = new Set(doc.nodeGraph.nodes.map((n) => n.id));
  doc.nodeGraph.edges.forEach((edge, i) => {
    for (const end of ['source', 'target'] as const) {
      if (!nodeIds.has(edge[end])) {
        issues.push({
          path: `nodeGraph.edges[${i}]`,
          message: `Connection “${edge.id}” ${end} node “${edge[end]}” does not exist`,
        });
      }
    }
  });

  // Object parents must exist and must not form a cycle.
  const objects = new Map(doc.scene.objects.map((o) => [o.id, o]));
  doc.scene.objects.forEach((obj, i) => {
    if (obj.parent === null) return;
    if (!objects.has(obj.parent)) {
      issues.push({ path: `scene.objects[${i}]`, message: `Object “${obj.id}” has a missing parent “${obj.parent}”` });
      return;
    }
    const seen = new Set<string>([obj.id]);
    let cursor: string | null = obj.parent;
    while (cursor !== null) {
      if (seen.has(cursor)) {
        issues.push({ path: `scene.objects[${i}]`, message: `Object “${obj.id}” is part of a parent cycle` });
        break;
      }
      seen.add(cursor);
      cursor = objects.get(cursor)?.parent ?? null;
    }
  });

  // Asset references.
  const assetIds = new Set(doc.assets.map((a) => a.id));
  doc.scene.objects.forEach((obj, i) => {
    const refs = [obj.model?.assetId, obj.material?.map, obj.material?.normalMap, obj.material?.lightMap].filter((v): v is string => !!v);
    for (const ref of refs) {
      if (!assetIds.has(ref)) issues.push({ path: `scene.objects[${i}]`, message: `Object “${obj.name}” uses a missing asset “${ref}”` });
    }
    if (obj.kind === 'model' && !obj.model?.assetId) {
      issues.push({ path: `scene.objects[${i}]`, message: `Model “${obj.name}” has no asset`, severity: 'warning' });
    }
  });
  if (doc.scene.activeCameraId && objects.get(doc.scene.activeCameraId)?.kind !== 'camera') {
    issues.push({ path: 'scene.activeCameraId', message: `Active camera “${doc.scene.activeCameraId}” does not exist` });
  }

  // Website element trees.
  doc.website.pages.forEach((page, pi) => {
    const elements = new Map(page.elements.map((e) => [e.id, e]));
    const referenced = new Set<string>();
    const check = (id: string, path: string) => {
      if (!elements.has(id)) issues.push({ path, message: `Page “${page.name}” references a missing element “${id}”` });
      else if (referenced.has(id)) issues.push({ path, message: `Element “${id}” appears more than once in page “${page.name}”` });
      referenced.add(id);
    };
    page.root.forEach((id) => check(id, `website.pages[${pi}].root`));
    page.elements.forEach((el, ei) => {
      el.children.forEach((id) => check(id, `website.pages[${pi}].elements[${ei}]`));
      if (el.type === 'image' && typeof el.props.assetId === 'string' && el.props.assetId && !assetIds.has(el.props.assetId)) {
        issues.push({ path: `website.pages[${pi}].elements[${ei}]`, message: `Image “${el.name}” uses a missing asset` });
      }
    });
  });

  // Animation tracks must target an existing entity.
  doc.animations.tracks.forEach((track, i) => {
    if (!objects.has(track.targetId)) {
      issues.push({
        path: `animations.tracks[${i}]`,
        message: `Track “${track.id}” targets a missing entity “${track.targetId}”`,
      });
    }
  });

  return issues;
}
