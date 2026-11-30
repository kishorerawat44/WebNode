/**
 * v1 → v2 migration safety tests (docs/PHASE4_EDITOR_WORKSPACE_ARCHITECTURE.md §8):
 * fixtures for every v1 shape, a real file written by the 3.1R build,
 * determinism, idempotence, round-trip, no data loss, fuzzing and
 * negative cases.
 */
import { describe, expect, it } from 'vitest';
import { migrateDocument } from './migration';
import { deserializeDocument, serializeDocument } from './serialize';
import { assertValidStructure, findReferenceIssues } from './validate';
import { DOCUMENT_SCHEMA_VERSION, type ProjectDocument } from './types';
import { createEmptyProject } from './factory';

import empty from './fixtures/v1-empty.json';
import real31R from './fixtures/v1-real-3.1R-browser.json';
import sections from './fixtures/v1-sections.json';
import objects from './fixtures/v1-objects-parents.json';
import cameraLight from './fixtures/v1-camera-light-duplicated.json';
import tracks from './fixtures/v1-tracks.json';
import effectsGraph from './fixtures/v1-effects-graph.json';
import dangling from './fixtures/v1-dangling.json';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = any;

const FIXTURES: Record<string, Raw> = {
  empty,
  real31R,
  sections,
  objects,
  cameraLight,
  tracks,
  effectsGraph,
  dangling,
};

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const migrate = (raw: Raw) => deserializeDocument(JSON.stringify(raw));

/** Every id in a v1 document, by collection. */
function v1Ids(v1: Raw): string[] {
  return [
    ...v1.website.sections.map((s: Raw) => s.id),
    ...v1.scene.objects.map((o: Raw) => o.id),
    ...v1.scene.cameras.map((c: Raw) => c.id),
    ...v1.scene.lights.map((l: Raw) => l.id),
    ...v1.animations.tracks.flatMap((t: Raw) => [t.id, ...t.keyframes.map((k: Raw) => k.id)]),
    ...v1.effects.instances.map((e: Raw) => e.id),
    ...v1.nodeGraph.nodes.map((n: Raw) => n.id),
    ...v1.nodeGraph.edges.map((e: Raw) => e.id),
  ];
}

function v2Ids(doc: ProjectDocument): Set<string> {
  return new Set([
    ...doc.website.pages.flatMap((p) => p.elements.map((e) => e.id)),
    ...doc.scene.objects.map((o) => o.id),
    ...doc.animations.tracks.flatMap((t) => [t.id, ...t.keyframes.map((k) => k.id)]),
    ...doc.effects.instances.map((e) => e.id),
    ...doc.nodeGraph.nodes.map((n) => n.id),
    ...doc.nodeGraph.edges.map((e) => e.id),
  ]);
}

/** Assert every v1 value is reachable in the v2 document (§8.2 "no data loss"). */
function expectNoDataLoss(v1: Raw, v2: ProjectDocument) {
  expect(v2.meta.id).toBe(v1.meta.id);
  expect(v2.meta.name).toBe(v1.meta.name);
  expect(v2.meta.createdAt).toBe(v1.meta.createdAt);
  expect(v2.meta.updatedAt).toBe(v1.meta.updatedAt);
  expect(v2.meta.createdBy).toBe(v1.meta.createdBy);
  expect(v2.scene.environment).toMatchObject(v1.scene.environment);

  const elements = new Map(v2.website.pages[0].elements.map((e) => [e.id, e]));
  for (const s of v1.website.sections) expect(elements.get(s.id)?.extra?.v1).toEqual(s);

  const objs = new Map(v2.scene.objects.map((o) => [o.id, o]));
  for (const o of v1.scene.objects) expect(objs.get(o.id)?.extra?.v1).toEqual(o);
  const all = v2.scene.objects;
  for (const c of v1.scene.cameras) expect(all.some((o) => o.kind === 'camera' && JSON.stringify(o.extra?.v1Camera) === JSON.stringify(c))).toBe(true);
  for (const l of v1.scene.lights) expect(all.some((o) => o.kind === 'light' && JSON.stringify(o.extra?.v1Light) === JSON.stringify(l))).toBe(true);

  const tracksById = new Map(v2.animations.tracks.map((t) => [t.id, t]));
  for (const t of v1.animations.tracks) {
    const m = tracksById.get(t.id);
    expect(m?.targetId).toBe(t.targetId);
    expect(m?.property.endsWith(t.property)).toBe(true);
    expect(m?.visible).toBe(t.visible);
    expect(m?.locked).toBe(t.locked);
    expect(m?.keyframes).toEqual(t.keyframes);
  }
  expect(v2.effects.instances).toEqual(v1.effects.instances);
  expect(v2.nodeGraph.nodes.map(({ typeVersion: _v, ...rest }) => rest)).toEqual(v1.nodeGraph.nodes);
  expect(v2.nodeGraph.edges).toEqual(v1.nodeGraph.edges);
}

describe('v1 → v2 migration fixtures', () => {
  it.each(Object.keys(FIXTURES))('%s: migrates, validates, preserves ids and loses no data', (name) => {
    const v1 = FIXTURES[name];
    const before = clone(v1);
    const v2 = migrate(v1);
    expect(v2.meta.schemaVersion).toBe(DOCUMENT_SCHEMA_VERSION);
    expect(v2.meta.migratedFrom).toBe(1);
    expect(v1).toEqual(before); // input never mutated
    const ids = v2Ids(v2);
    for (const id of v1Ids(v1)) expect(ids.has(id)).toBe(true);
    expectNoDataLoss(v1, v2);
  });

  it.each(Object.keys(FIXTURES))('%s: deterministic, idempotent and round-trips losslessly', (name) => {
    const a = migrate(FIXTURES[name]);
    const b = migrate(FIXTURES[name]);
    expect(a).toEqual(b);
    expect(migrateDocument(clone(a))).toEqual(a); // v2 → v2 no-op
    expect(deserializeDocument(serializeDocument(a))).toEqual(a);
  });

  it('maps every v1 section type to an element with styles and responsive overrides', () => {
    const v2 = migrate(sections);
    const page = v2.website.pages[0];
    expect(page.root).toEqual(sections.website.sections.map((s: Raw) => s.id));
    const byId = new Map(page.elements.map((e) => [e.id, e]));
    expect(byId.get('sec_3d-section')?.type).toBe('scene3d');
    expect(byId.get('sec_footer')?.type).toBe('section');
    expect(byId.get('sec_footer')?.visible).toBe(false);
    expect(byId.get('sec_form')?.locked).toBe(true);
    const container = byId.get('sec_container');
    expect(container?.name).toBe('Container 1');
    expect(container?.props).toEqual({ text: 'container text', count: 3 });
    expect(container?.children).toEqual([]); // v1 child ids were unresolvable; kept in extra.v1
    expect(container?.style).toMatchObject({
      display: 'flex',
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '10px 20px 10px 20px',
      gap: '12px',
      width: '100%',
      height: '400px',
    });
    expect(container?.responsive).toEqual({ mobile: { padding: '4px' }, tablet: { gap: '6px' } });
    expect(page.elements.filter((e) => e.type === 'container').map((e) => e.name)).toEqual([
      'Container 1',
      'Container 2',
      'Container 3',
    ]);
  });

  it('unifies duplicated cameras and lights into single scene objects', () => {
    const v2 = migrate(cameraLight);
    const kinds = v2.scene.objects.map((o) => [o.id, o.kind, o.name]);
    expect(kinds).toEqual([
      ['cam1', 'camera', 'Camera 1'],
      ['l1', 'light', 'Spot Light 1'],
      ['cam2', 'camera', 'Camera 2'],
      ['l2', 'light', 'Hemisphere Light 1'],
    ]);
    const cam1 = v2.scene.objects[0];
    expect(cam1.camera).toMatchObject({ fov: 35, near: 0.5, far: 500 });
    expect(v2.scene.activeCameraId).toBe('cam1');
    const l1 = v2.scene.objects[1];
    expect(l1.light).toMatchObject({ type: 'spot', color: '#ffeeaa', intensity: 3 });
    expect(l1.castShadow).toBe(true);
    expect(v2.scene.objects[2].position).toEqual({ x: 9, y: 9, z: 9 });
  });

  it('maps primitives, parents and models', () => {
    const v2 = migrate(objects);
    const byId = new Map(v2.scene.objects.map((o) => [o.id, o]));
    expect(byId.get('p1')?.geometry?.type).toBe('sphere');
    expect(byId.get('p1')?.material?.color).toBe('#ff0000');
    expect(byId.get('p1')?.parent).toBe('g1');
    expect(byId.get('p1')?.position).toEqual({ x: 1, y: 2, z: 3 });
    expect(byId.get('p2')?.geometry?.type).toBe('torus');
    expect(byId.get('x1')?.geometry?.type).toBe('box'); // unknown geometry → cube, original kept
    expect(byId.get('m1')?.model?.assetId).toBe('a1');
    expect(findReferenceIssues(v2).map((i) => i.message)).toContain('Object “Model 1” uses a missing asset “a1”');
  });

  it('remaps v1 camera track properties and sizes the timeline to the keyframes', () => {
    const v2 = migrate(tracks);
    expect(v2.animations.tracks.map((t) => t.property)).toEqual(['position.x', 'camera.fov']);
    expect(v2.animations.duration).toBe(8);
  });

  it('keeps dangling references and reports them instead of failing', () => {
    const v2 = migrate(dangling);
    expect(findReferenceIssues(v2).map((i) => i.message)).toEqual([
      'Connection “e1” target node “missing” does not exist',
      'Object “o1” has a missing parent “ghost”',
      'Track “t1” targets a missing entity “nobody”',
    ]);
  });

  it('gives a v1 camera whose id collides with another object a deterministic new id', () => {
    const v1: Raw = clone(objects);
    v1.scene.cameras.push({ ...clone(cameraLight.scene.cameras[0]), id: 'p1', active: true });
    const v2 = migrate(v1);
    const cam = v2.scene.objects.find((o) => o.kind === 'camera');
    expect(cam?.id).toBe('p1__camera');
    expect(v2.scene.activeCameraId).toBe('p1__camera');
    expect(v2.scene.objects.find((o) => o.id === 'p1')?.kind).toBe('mesh');
  });

  it('migrates a maximum-size document quickly', () => {
    const big: Raw = clone(empty);
    for (let i = 0; i < 3000; i++) {
      big.scene.objects.push({ ...clone(objects.scene.objects[1]), id: `o${i}`, parent: i > 0 ? `o${i - 1}` : null });
    }
    for (let i = 0; i < 500; i++) big.website.sections.push({ ...clone(sections.website.sections[0]), id: `s${i}` });
    const start = performance.now();
    const v2 = migrate(big);
    expect(performance.now() - start).toBeLessThan(5000);
    expect(v2.scene.objects).toHaveLength(3000);
    expect(v2.website.pages[0].elements).toHaveLength(500);
  });
});

describe('migration fuzzing (generated v1 documents)', () => {
  // Small deterministic PRNG (mulberry32) so failures are reproducible.
  function prng(seed: number) {
    return () => {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function generate(seed: number): Raw {
    const r = prng(seed);
    const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
    const n = (k: number) => Math.floor(r() * k);
    const doc: Raw = clone(empty);
    doc.meta.id = `doc_${seed}`;
    const sectionTypes = ['container', 'text', 'image', 'video', 'button', 'navigation', 'portfolio-grid', 'form', 'footer', '3d-section'];
    for (let i = 0; i < n(6); i++) {
      doc.website.sections.push({ ...clone(sections.website.sections[0]), id: `s${i}`, type: pick(sectionTypes) });
    }
    const objTypes = ['primitive', 'model', 'group', 'camera', 'light'];
    const objIds: string[] = [];
    for (let i = 0; i < n(8); i++) {
      const id = `o${i}`;
      doc.scene.objects.push({
        ...clone(objects.scene.objects[0]),
        id,
        type: pick(objTypes),
        parent: objIds.length > 0 && r() < 0.5 ? pick(objIds) : null,
        params: r() < 0.5 ? { geometry: pick(['box', 'sphere', 'nope']) } : {},
      });
      objIds.push(id);
    }
    for (let i = 0; i < n(3); i++) {
      doc.scene.cameras.push({ ...clone(cameraLight.scene.cameras[0]), id: r() < 0.5 && objIds.length ? pick(objIds) : `c${i}`, active: r() < 0.3 });
    }
    for (let i = 0; i < n(3); i++) {
      doc.scene.lights.push({ ...clone(cameraLight.scene.lights[0]), id: `l${i}`, type: pick(['directional', 'point', 'spot', 'hemisphere']) });
    }
    // De-duplicate camera ids (v1 validation requires unique ids per collection).
    doc.scene.cameras = doc.scene.cameras.filter((c: Raw, i: number, all: Raw[]) => all.findIndex((x) => x.id === c.id) === i);
    for (let i = 0; i < n(4); i++) {
      doc.animations.tracks.push({
        id: `t${i}`,
        targetId: objIds.length ? pick(objIds) : 'none',
        property: pick(['position.x', 'fov', 'intensity', 'scale.y']),
        visible: r() < 0.5,
        locked: r() < 0.5,
        keyframes: [{ id: `k${i}`, time: r() * 20, value: r() * 10, interpolation: pick(['linear', 'ease-in', 'ease-out', 'ease-in-out']) }],
      });
    }
    return doc;
  }

  it('200 generated documents migrate, validate, keep ids, are idempotent and round-trip', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const v1 = generate(seed);
      const v2 = migrate(v1);
      expect(() => assertValidStructure(v2)).not.toThrow();
      const ids = v2Ids(v2);
      const v1Cams = new Set([...v1.scene.cameras, ...v1.scene.lights].map((c: Raw) => c.id));
      for (const id of v1Ids(v1)) {
        const kept = ids.has(id) || (v1Cams.has(id) && [...ids].some((x) => x.startsWith(`${id}__`)));
        expect(kept, `seed ${seed} lost ${id}`).toBe(true);
      }
      expectNoDataLoss(v1, v2);
      expect(migrateDocument(clone(v2))).toEqual(v2);
      expect(deserializeDocument(serializeDocument(v2))).toEqual(v2);
    }
  });
});

describe('migration negative cases', () => {
  it('rejects a corrupt v1 file with a precise v1 path', () => {
    const bad: Raw = clone(objects);
    bad.scene.objects[0].position = 'nowhere';
    expect(() => migrate(bad)).toThrow(/scene\.objects\[0\]\.position must be an object/);
  });

  it('rejects a section of the wrong type', () => {
    expect(() => migrate({ meta: { id: 'x', schemaVersion: 1 }, scene: 5 })).toThrow(/scene must be an object/);
  });

  it('rejects a future schema without touching the data', () => {
    const future = { ...clone(empty), meta: { ...empty.meta, schemaVersion: 99 } };
    const before = clone(future);
    expect(() => migrate(future)).toThrow(/newer than this app supports/);
    expect(future).toEqual(before);
  });

  it('opens a partial v0 file (only meta) by filling the structure', () => {
    const doc = migrate({ meta: { id: 'partial', name: 'Partial', createdAt: 5 } });
    expect(doc.meta.id).toBe('partial');
    expect(doc.meta.migratedFrom).toBe(0);
    expect(doc.website.pages[0].elements).toEqual([]);
  });

  it('rejects truncated JSON', () => {
    const json = JSON.stringify(sections);
    expect(() => deserializeDocument(json.slice(0, json.length / 2))).toThrow(/not valid JSON/);
  });

  it('rejects a v2 document missing a v2 section instead of guessing', () => {
    const doc: Raw = createEmptyProject('x');
    delete doc.exportSettings;
    expect(() => deserializeDocument(JSON.stringify(doc))).toThrow(/missing required section "exportSettings"/);
  });
});
