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
 * Known v1 model limitations (documented in docs/ARCHITECTURE.md §4 and
 * TD-016, to be resolved by the model v2 migration — not in Phase 3):
 *  - `WebsiteSection.children` holds ids, but schema v1 has no component
 *    collection to resolve them against, so they are only type-checked.
 *  - Cameras and lights can be represented both as `scene.objects` entries
 *    (type 'camera' | 'light') and in `scene.cameras` / `scene.lights`.
 */
import type { ProjectDocument } from './types';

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
 * Throw DocumentValidationError unless `doc` has the structure the app
 * relies on. Returns the same object typed as ProjectDocument.
 */
export function assertValidStructure(doc: unknown): ProjectDocument {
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
  return doc as unknown as ProjectDocument;
}

/** A non-fatal integrity issue between entities. */
export interface ReferenceIssue {
  /** Path of the entity holding the bad reference. */
  path: string;
  message: string;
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
      issues.push({
        path: `scene.objects[${i}]`,
        message: `Object “${obj.id}” has a missing parent “${obj.parent}”`,
      });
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

  // Animation tracks must target an existing entity.
  const targets = new Set<string>([
    ...objects.keys(),
    ...doc.scene.cameras.map((cam) => cam.id),
    ...doc.scene.lights.map((light) => light.id),
    ...doc.website.sections.map((s) => s.id),
    ...doc.effects.instances.map((e) => e.id),
    ...nodeIds,
  ]);
  doc.animations.tracks.forEach((track, i) => {
    if (!targets.has(track.targetId)) {
      issues.push({
        path: `animations.tracks[${i}]`,
        message: `Track “${track.id}” targets a missing entity “${track.targetId}”`,
      });
    }
  });

  return issues;
}
