/**
 * Preset library + NOVA Orb demo project: every preset applies to a real
 * project, validates, round-trips through serialization, and its graphs
 * and animations run.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject, createLight, createMesh } from '../core/document/factory';
import { deserializeDocument, serializeDocument } from '../core/document/serialize';
import { findReferenceIssues } from '../core/document/validate';
import { validateDocument } from '../core/document/serialize';
import { blobStore, resetBlobStoreForTests } from '../core/assets/assetStore';
import { GraphController } from '../engine/graphController';
import { createAppInput } from '../engine/appInput';
import { SceneRuntime } from '../runtime/sceneRuntime';
import { exportStaticSite } from '../export/exportSite';
import { applyInteractionPreset, applyScenePreset, applySectionPreset, findPreset, interactionTargets, PRESETS, sectionIndex } from './library';
import { buildDemoDocument, createDemoDocument, DEMO_IMAGES } from './demo/demoProject';

const fresh = () => createEmptyProject('Presets', 1);

function graphErrors(doc: ReturnType<typeof fresh>) {
  const c = new GraphController(doc.nodeGraph);
  c.step(1 / 60, createAppInput());
  return { rejected: c.rejectedEdges().size, errors: c.diagnostics().filter((d) => d.severity === 'error') };
}

describe('preset library', () => {
  it('has unique ids and a description for every preset', () => {
    const ids = PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of PRESETS) expect(p.description.length, p.id).toBeGreaterThan(10);
    expect(PRESETS.filter((p) => p.kind === 'section').length).toBeGreaterThanOrEqual(10);
    expect(PRESETS.filter((p) => p.kind === 'object3d').length).toBeGreaterThanOrEqual(6);
    expect(PRESETS.filter((p) => p.kind === 'interaction').length).toBeGreaterThanOrEqual(5);
  });

  it('every section preset inserts a valid element tree without touching the input', () => {
    for (const p of PRESETS.filter((x) => x.kind === 'section')) {
      const doc = fresh();
      const before = serializeDocument(doc);
      const { doc: next, ids } = applySectionPreset(doc, p.id, doc.website.pages[0].id);
      expect(serializeDocument(doc), p.id).toBe(before);
      expect(ids.length, p.id).toBeGreaterThan(0);
      expect(next.website.pages[0].root, p.id).toEqual(ids);
      expect(() => validateDocument(next), p.id).not.toThrow();
      expect(findReferenceIssues(next), p.id).toEqual([]);
    }
  });

  it('section drops go before or after the top-level section under the cursor', () => {
    let doc = fresh();
    const page = () => doc.website.pages[0];
    doc = applySectionPreset(doc, 'section.hero', page().id).doc;
    doc = applySectionPreset(doc, 'section.footer', page().id).doc;
    const [hero, foot] = page().root;
    const nested = page().elements.find((e) => e.type === 'heading' && page().root.indexOf(e.id) < 0)!;
    expect(sectionIndex(page(), nested.id, true)).toBe(1);
    expect(sectionIndex(page(), foot, false)).toBe(1);
    expect(sectionIndex(page(), null)).toBe(2);
    const { doc: next, ids } = applySectionPreset(doc, 'section.features', page().id, sectionIndex(page(), nested.id, true));
    expect(next.website.pages[0].root).toEqual([hero, ids[0], foot]);
  });

  it('every 3D preset adds objects at the drop point, and its graphs and animations run', () => {
    for (const p of PRESETS.filter((x) => x.kind === 'object3d')) {
      const doc = fresh();
      const { doc: next, ids } = applyScenePreset(doc, p.id, { x: 2, y: 0, z: -1 });
      expect(ids.length, p.id).toBeGreaterThan(0);
      for (const id of ids) {
        const o = next.scene.objects.find((x) => x.id === id)!;
        expect(o.parent, p.id).toBeNull();
        expect(o.position.x, p.id).toBe(2);
      }
      expect(findReferenceIssues(next), p.id).toEqual([]);
      expect(graphErrors(next), p.id).toEqual({ rejected: 0, errors: [] });
      const rt = new SceneRuntime(next);
      rt.playing = true;
      expect(() => rt.frame(1 / 30), p.id).not.toThrow();
    }
  });

  it('the orb preset animates its rings and float in a seamless loop', () => {
    const { doc } = applyScenePreset(fresh(), 'object.orb');
    const rings = doc.scene.objects.find((o) => o.name === 'Rings')!;
    const spin = doc.animations.tracks.find((t) => t.targetId === rings.id && t.property === 'rotation.y')!;
    expect(spin.keyframes.at(-1)!.time).toBe(doc.animations.duration);
    expect(spin.keyframes.at(-1)!.value - spin.keyframes[0].value).toBeCloseTo(2 * Math.PI);
    expect(doc.animations.loop).toBe(true);
    expect(doc.nodeGraph.nodes.some((n) => n.type === 'input.objectPointer')).toBe(true);
  });

  it('interaction presets need a valid target and insert a working graph', () => {
    const doc = fresh();
    doc.scene.objects.push(createMesh('box', 'Cube', 'cube'), createLight('point', 'Lamp', 'lamp'));
    expect(interactionTargets(doc, 'interaction.click-spin')).toEqual(['cube']);
    expect(() => applyInteractionPreset(doc, 'interaction.click-spin', 'lamp')).toThrow(/needs a 3D object/);
    expect(() => applyInteractionPreset(doc, 'interaction.scroll-camera', 'cube')).toThrow(/needs a camera/);
    for (const p of PRESETS.filter((x) => x.kind === 'interaction')) {
      if (p.kind !== 'interaction' || p.target === 'camera') continue;
      const { doc: next, ids } = applyInteractionPreset(doc, p.id, 'cube', { x: 100, y: 50 });
      expect(ids.length, p.id).toBeGreaterThan(0);
      expect(graphErrors(next), p.id).toEqual({ rejected: 0, errors: [] });
    }
  });

  it('a preset of the wrong kind explains where it goes', () => {
    const doc = fresh();
    expect(() => applySectionPreset(doc, 'object.orb', doc.website.pages[0].id)).toThrow(/3D viewport/);
    expect(() => applyScenePreset(doc, 'section.hero')).toThrow(/Website Canvas/);
    expect(() => applyScenePreset(doc, 'nope')).toThrow(/Unknown preset/);
    expect(findPreset('section.hero')?.kind).toBe('section');
  });
});

describe('NOVA Orb demo project', () => {
  beforeEach(() => resetBlobStoreForTests());

  const loadFromDisk = async (file: string) => new Uint8Array(readFileSync(join(__dirname, 'demo/images', file)));

  it('bundles ten compressed JPGs (about 1–2 MB in total)', () => {
    let total = 0;
    for (const key of DEMO_IMAGES) total += readFileSync(join(__dirname, 'demo/images', `${key}.jpg`)).length;
    expect(DEMO_IMAGES).toHaveLength(10);
    expect(total).toBeLessThan(2 * 1024 * 1024);
  });

  it('builds a valid 10-page site with every image, a 3D hero, animation and interactions', async () => {
    const doc = await createDemoDocument('Demo', loadFromDisk);
    expect(doc.meta.name).toBe('Demo');
    expect(doc.website.pages.map((p) => p.name)).toEqual(['Home', 'Features', 'Design', 'Colours', 'In your home', 'Specs', 'About', 'Pre-order', 'Contact', 'Behind the build']);
    expect(doc.assets).toHaveLength(10);
    for (const a of doc.assets) {
      expect(a.kind).toBe('image');
      expect(a.width).toBe(1280);
      expect(await blobStore().has(a.hash)).toBe(true);
    }
    const used = new Set(doc.website.pages.flatMap((p) => p.elements.filter((e) => e.type === 'image').map((e) => e.props.assetId)));
    for (const a of doc.assets) expect(used.has(a.id), a.name).toBe(true);
    expect(used.has('')).toBe(false);
    // Internal links all point at real pages.
    const slugs = new Set(doc.website.pages.map((p) => `/${p.slug}`));
    const links = doc.website.pages.flatMap((p) => p.elements.filter((e) => e.type === 'button' || e.type === 'link').map((e) => String(e.props.href)));
    for (const h of links.filter((x) => x.startsWith('/'))) expect(slugs.has(h), h).toBe(true);
    // 3D hero.
    expect(doc.website.pages[0].elements.some((e) => e.type === 'scene3d')).toBe(true);
    expect(doc.scene.objects.find((o) => o.id === doc.scene.activeCameraId)?.name).toBe('Hero camera');
    expect(doc.animations.tracks.length).toBeGreaterThan(0);
    expect(graphErrors(doc)).toEqual({ rejected: 0, errors: [] });
    expect(findReferenceIssues(doc)).toEqual([]);
    // Round-trips through the project file format.
    const again = deserializeDocument(serializeDocument(doc));
    expect(serializeDocument(again)).toBe(serializeDocument(doc));
  });

  it('exports to a static site: 10 pages, every image, the 3D runtime and no errors', async () => {
    const doc = await createDemoDocument('Demo', loadFromDisk);
    const res = await exportStaticSite(doc, async () => '/* runtime */');
    expect(res.report.issues.filter((i) => i.level === 'error')).toEqual([]);
    const paths = res.report.files.map((f) => f.path);
    expect(paths.filter((f) => f.endsWith('.html'))).toHaveLength(10);
    expect(paths.filter((f) => f.endsWith('.jpg'))).toHaveLength(10);
    expect(paths).toContain('runtime.js');
  });

  it('without images, every image element is left empty (asks for a picture)', () => {
    const doc = buildDemoDocument('Demo');
    const imgs = doc.website.pages.flatMap((p) => p.elements.filter((e) => e.type === 'image'));
    expect(imgs.length).toBeGreaterThan(10);
    expect(imgs.every((e) => e.props.assetId === '')).toBe(true);
  });

  it('the desktop CSP lets the app fetch its own bundled images (connect-src \'self\')', () => {
    const conf = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
    for (const key of ['csp', 'devCsp']) expect(conf.app.security[key]['connect-src'].split(/\s+/), key).toContain("'self'");
  });

  it('reports a missing image instead of building a broken project', async () => {
    await expect(createDemoDocument('Demo', async () => { throw new Error('offline'); })).rejects.toThrow('offline');
  });
});
