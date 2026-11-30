import { describe, expect, it } from 'vitest';
import { createEmptyProject, createMesh } from '../core/document/factory';
import type { ProjectDocument } from '../core/document/types';
import { validateDocument } from '../core/document/serialize';
import { findReferenceIssues } from '../core/document/validate';
import { buildPageHtml, buildStylesheet } from '../export/siteHtml';
import { runTool } from './tools';

function project(): ProjectDocument {
  const doc = createEmptyProject('Site', 1);
  doc.scene.objects.push(createMesh('box', 'Cube', 'cube'));
  return doc;
}

const plan = {
  replaceExisting: true,
  siteTitle: 'Bean There',
  description: 'Specialty coffee in Faridabad',
  theme: { fontFamily: 'Inter, system-ui, sans-serif', background: '#0e0b09', text: '#f5ede6', accent: '#d08c4a' },
  pages: [
    {
      name: 'Home',
      title: 'Bean There — coffee',
      elements: [
        {
          type: 'navigation',
          style: { display: 'flex', justifyContent: 'space-between', padding: '16px 24px' },
          children: [
            { type: 'link', props: { text: 'Home', href: '/' } },
            { type: 'link', props: { text: 'Menu', href: '/menu' } },
          ],
        },
        {
          type: 'section',
          name: 'Hero',
          style: { padding: '96px 24px', textAlign: 'center' },
          mobileStyle: { padding: '48px 16px' },
          children: [
            { type: 'heading', props: { text: 'Fresh coffee, roasted daily', level: 1, motion: 'fade-up', motionTrigger: 'scroll' }, style: { fontSize: '64px' }, mobileStyle: { fontSize: '36px' } },
            { type: 'text', props: { text: 'Open 7am–9pm.', motion: 'fade-up', motionDelay: 120 } },
            { type: 'scene3d', style: { height: '60vh' } },
            { type: 'image', name: 'Hero photo', props: { alt: 'Cup of coffee' } },
          ],
        },
      ],
    },
    { name: 'Menu', elements: [{ type: 'section', children: [{ type: 'card', children: [{ type: 'heading', props: { text: 'Espresso' } }, { type: 'text', props: { text: '₹120' } }] }] }] },
  ],
};

describe('build_website', () => {
  it('builds theme, pages and nested responsive elements with motion in one call', () => {
    const r = runTool(project(), 'build_website', plan);
    expect(r.ok, r.summary).toBe(true);
    const doc = r.doc;
    expect(() => validateDocument(doc)).not.toThrow();
    expect(findReferenceIssues(doc)).toEqual([]);
    expect(doc.website.theme).toEqual(plan.theme);
    expect(doc.exportSettings.siteTitle).toBe('Bean There');
    expect(doc.website.pages.map((p) => [p.name, p.slug])).toEqual([
      ['Home', ''],
      ['Menu', 'menu'],
    ]);
    const home = doc.website.pages[0];
    expect(home.root).toHaveLength(2);
    const hero = home.elements.find((e) => e.name === 'Hero')!;
    expect(hero.children).toHaveLength(4);
    expect(hero.responsive.mobile?.padding).toBe('48px 16px');
    const h1 = home.elements.find((e) => e.type === 'heading')!;
    expect(h1.props).toMatchObject({ level: 1, motion: 'fade-up', motionTrigger: 'scroll' });
    expect(r.result.scene3dElementIds).toHaveLength(1);
    expect(r.result.imageElementsWithoutAsset).toEqual([{ id: expect.any(String), name: 'Hero photo' }]);
    expect((r.result.pages as { elements: number }[]).map((p) => p.elements)).toEqual([8, 4]);

    // Export markup: page links resolve, motion CSS is emitted.
    const html = buildPageHtml(doc, home, { assetHref: () => undefined, css: { inline: buildStylesheet(doc) } });
    expect(html).toContain('href="menu.html"');
    expect(html).toContain('<title>Bean There</title>');
    expect(html).toContain('@keyframes nw-fade-up');
    expect(html).toContain('animation-timeline:view()');
  });

  it('adds pages without replacing when replaceExisting is false', () => {
    const r = runTool(project(), 'build_website', { pages: [{ name: 'About', elements: [{ type: 'section' }] }] });
    expect(r.ok, r.summary).toBe(true);
    expect(r.doc.website.pages.map((p) => p.slug)).toEqual(['', 'about']);
  });

  it('rejects bad plans with the element path and leaves the document untouched', () => {
    const doc = project();
    const leafWithKids = runTool(doc, 'build_website', { pages: [{ name: 'X', elements: [{ type: 'section', children: [{ type: 'text', children: [{ type: 'text' }] }] }] }] });
    expect(leafWithKids.ok).toBe(false);
    expect(leafWithKids.summary).toMatch(/pages\[0\]\.elements\[0\]\.children\[0\]: a text cannot have children/);
    expect(leafWithKids.doc).toBe(doc);

    const badStyle = runTool(doc, 'build_website', { pages: [{ name: 'X', elements: [{ type: 'section', style: { background: 'url(javascript:alert(1))' } }] }] });
    expect(badStyle.ok).toBe(false);
    expect(badStyle.summary).toMatch(/pages\[0\]\.elements\[0\] \(section\): Style background/);

    const badMotion = runTool(doc, 'build_website', { pages: [{ name: 'X', elements: [{ type: 'heading', props: { motion: 'explode' } }] }] });
    expect(badMotion.ok).toBe(false);
    expect(badMotion.summary).toMatch(/motion must be one of/);

    const fakeAsset = runTool(doc, 'build_website', { pages: [{ name: 'X', elements: [{ type: 'image', props: { assetId: 'made-up' } }] }] });
    expect(fakeAsset.ok).toBe(false);
    expect(fakeAsset.summary).toMatch(/not an image asset id/);

    const badTheme = runTool(doc, 'build_website', { theme: { fontFamily: 'x;}body{color:red' }, pages: [{ name: 'X', elements: [] }] });
    expect(badTheme.ok).toBe(false);
  });

  it('page elements accept motion props through update_page_element too', () => {
    const added = runTool(project(), 'add_page_element', { type: 'heading', props: { text: 'Hi' } });
    const doc = added.doc;
    const id = added.result.id;
    const ok = runTool(doc, 'update_page_element', { id, props: { motion: 'float', motionDuration: 3000 } });
    expect(ok.ok, ok.summary).toBe(true);
    expect(runTool(doc, 'update_page_element', { id, props: { motionDelay: 'soon' } }).ok).toBe(false);
  });
});

describe('set_theme', () => {
  it('validates colours and fonts', () => {
    const r = runTool(project(), 'set_theme', { accent: '#ff0066', fontFamily: '"Playfair Display", serif' });
    expect(r.ok, r.summary).toBe(true);
    expect(r.doc.website.theme.accent).toBe('#ff0066');
    expect(runTool(project(), 'set_theme', { accent: 'red' }).ok).toBe(false);
  });
});

describe('animate_object', () => {
  it('spin adds a full turn, sets loop + autoplay', () => {
    const r = runTool(project(), 'animate_object', { objectId: 'cube', motion: 'spin', duration: 6 });
    expect(r.ok, r.summary).toBe(true);
    const track = r.doc.animations.tracks.find((t) => t.property === 'rotation.y')!;
    expect(track.keyframes.map((k) => k.time)).toEqual([0, 6]);
    expect(track.keyframes[1].value - track.keyframes[0].value).toBeCloseTo(2 * Math.PI);
    expect(track.keyframes.every((k) => k.interpolation === 'linear')).toBe(true);
    expect(r.doc.animations).toMatchObject({ loop: true, autoplay: true });
    expect(r.doc.animations.duration).toBeGreaterThanOrEqual(6);
  });

  it('float returns to the start; pop-in starts from ~0 scale; sway uses degrees', () => {
    const f = runTool(project(), 'animate_object', { objectId: 'cube', motion: 'float', duration: 4, amount: 0.5 });
    const fy = f.doc.animations.tracks.find((t) => t.property === 'position.y')!.keyframes;
    expect(fy.map((k) => k.value)).toEqual([fy[0].value, fy[0].value + 0.5, fy[0].value]);
    const p = runTool(project(), 'animate_object', { objectId: 'cube', motion: 'pop-in', start: 1 });
    const ps = p.doc.animations.tracks.find((t) => t.property === 'scale.uniform')!.keyframes;
    expect(ps[0]).toMatchObject({ time: 1, value: 0.001 });
    expect(ps[1].time).toBeCloseTo(2.2);
    const s = runTool(project(), 'animate_object', { objectId: 'cube', motion: 'sway', amount: 15, duration: 4 });
    const sz = s.doc.animations.tracks.find((t) => t.property === 'rotation.z')!.keyframes;
    expect(sz[1].value).toBeCloseTo((15 * Math.PI) / 180);
  });

  it('fails for unknown objects', () => {
    expect(runTool(project(), 'animate_object', { objectId: 'nope', motion: 'spin' }).summary).toMatch(/No scene object/);
  });
});

describe('add_interaction', () => {
  it('inserts a validated template graph for the target', () => {
    const r = runTool(project(), 'add_interaction', { template: 'hover-grow', targetId: 'cube' });
    expect(r.ok, r.summary).toBe(true);
    expect(r.doc.nodeGraph.nodes.length).toBeGreaterThan(1);
    expect(findReferenceIssues(r.doc)).toEqual([]);
    expect(runTool(project(), 'add_interaction', { template: 'scroll-camera', targetId: 'cube' }).ok).toBe(false);
  });
});
