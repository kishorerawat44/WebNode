/**
 * Export engine (workflow 5): ZIP round trip, HTML/CSS generation with
 * media queries and escaping, validation, the three packages, and the real
 * bundled runtime executing against an exported page in jsdom.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject, createLight, createMesh } from '../core/document/factory';
import type { ProjectDocument } from '../core/document/types';
import { addElement } from '../website/elementOps';
import { blobStore, resetBlobStoreForTests } from '../core/assets/assetStore';
import { sha256Hex } from '../core/assets/formats';
import { png } from '../test/assetFixtures';
import { crc32, createZip, readZip, safeZipPath } from './zip';
import { buildPageHtml, buildStylesheet, escapeHtml, resolvePageLink, scriptJson } from './siteHtml';
import { exportAssetPackage, exportProjectPackage, exportStaticSite, validateForExport } from './exportSite';
import { loadRuntimeBundle } from './runtimeSource';
import { deserializeDocument } from '../core/document/serialize';

const text = (b: Uint8Array | undefined) => new TextDecoder().decode(b);

async function siteDoc(): Promise<ProjectDocument> {
  const doc = createEmptyProject('My Site');
  const bytes = png(4, 4);
  const hash = await sha256Hex(bytes);
  await blobStore().put(hash, new Blob([bytes as BlobPart], { type: 'image/png' }));
  doc.assets.push({ id: 'img', name: 'logo.png', kind: 'image', mime: 'image/png', size: bytes.length, hash, createdAt: 1767225600000, width: 4, height: 4 });
  const home = doc.website.pages[0];
  const hero = addElement(home, 'section', null, undefined, 'hero');
  const h = addElement(home, 'heading', hero.id, undefined, 'title');
  h.props.text = 'Hello <World> & "friends"';
  h.responsive = { tablet: { fontSize: '30px' }, mobile: { fontSize: '22px' } };
  const img = addElement(home, 'image', hero.id, undefined, 'logo');
  img.props = { assetId: 'img', alt: 'Logo' };
  const link = addElement(home, 'link', hero.id, undefined, 'about-link');
  link.props = { text: 'About', href: '/about' };
  const bad = addElement(home, 'button', hero.id, undefined, 'bad');
  bad.props = { text: 'x', href: 'javascript:alert(1)' };
  addElement(home, 'scene3d', hero.id, undefined, 'stage');
  doc.website.pages.push({ id: 'p2', name: 'About', slug: 'about', title: 'About', root: [], elements: [] });
  addElement(doc.website.pages[1], 'text', null).props.text = 'About us';
  const cube = createMesh('box', 'Cube', 'cube');
  cube.material!.map = 'img';
  doc.scene.objects.push(cube, createLight('directional', 'Sun', 'sun'));
  doc.exportSettings.siteTitle = 'My Site';
  return doc;
}

beforeEach(() => resetBlobStoreForTests());

describe('zip writer', () => {
  it('round-trips stored and deflated entries with correct CRCs', async () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    const zip = await createZip([
      { path: 'a/b.txt', data: 'hello '.repeat(200) },
      { path: 'img.bin', data: new Uint8Array([1, 2, 3]), compress: false },
      { path: 'ünï.txt', data: 'x' },
    ]);
    const files = await readZip(zip);
    expect([...files.keys()]).toEqual(['a/b.txt', 'img.bin', 'ünï.txt']);
    expect(text(files.get('a/b.txt'))).toBe('hello '.repeat(200));
    expect([...files.get('img.bin')!]).toEqual([1, 2, 3]);
    // Text is deflated where CompressionStream exists (browsers, Node); jsdom stores it.
    if (typeof CompressionStream !== 'undefined') expect(zip.length).toBeLessThan(1200);
    expect(safeZipPath('../../etc/passwd')).toBe('etc/passwd');
    await expect(createZip([{ path: 'a', data: '1' }, { path: './a', data: '2' }])).rejects.toThrow(/Duplicate/);
  });
});

describe('site generation', () => {
  it('escapes text, sanitizes links, maps page links and emits media queries', async () => {
    const doc = await siteDoc();
    const html = buildPageHtml(doc, doc.website.pages[0], { css: { href: 'styles.css' }, assetHref: () => 'assets/x.png', runtimeData: { a: '</script><b>' }, runtimeSrc: 'runtime.js' });
    expect(html).toContain('Hello &lt;World&gt; &amp; &quot;friends&quot;');
    expect(html).toContain('href="about.html"');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('<img class="nw-logo" src="assets/x.png" alt="Logo"');
    expect(html).toContain('class="nw-stage nw-scene" data-interactive="true"');
    expect(html).toContain('\\u003c/script>');
    expect(html).not.toContain('</script><b>');
    expect(html).toContain('<title>My Site</title>');
    const css = buildStylesheet(doc);
    expect(css).toContain('.nw-title{font-size:40px');
    expect(css).toMatch(/@media \(max-width:834px\)\{\.nw-title\{font-size:30px\}\}/);
    expect(css).toMatch(/@media \(max-width:390px\)\{\.nw-title\{font-size:22px\}\}/);
    expect(escapeHtml(`'`)).toBe('&#39;');
    expect(resolvePageLink(doc, 'https://x.y')).toBe('https://x.y');
    expect(scriptJson('\u2028')).toBe('"\\u2028"');
  });

  it('validates missing files, empty sites, and missing alt text', async () => {
    const doc = await siteDoc();
    expect(validateForExport(doc, new Set([doc.assets[0].hash])).filter((i) => i.level === 'error')).toEqual([]);
    expect(validateForExport(doc, new Set()).some((i) => i.level === 'error' && /missing from local storage/.test(i.message))).toBe(true);
    const empty = createEmptyProject('Empty');
    expect(validateForExport(empty, new Set()).some((i) => /no content/.test(i.message))).toBe(true);
    doc.website.pages[0].elements.find((e) => e.id === 'logo')!.props.alt = '';
    expect(validateForExport(doc, new Set([doc.assets[0].hash])).some((i) => /no alt text/.test(i.message))).toBe(true);
  });
});

describe('packages', () => {
  it('exports a static site with pages, css, runtime, assets and project file', async () => {
    const doc = await siteDoc();
    doc.exportSettings.includeProjectFile = true;
    const res = await exportStaticSite(doc, async () => '/* runtime */');
    expect(res.report.ok).toBe(true);
    expect(res.fileName).toBe('my-site-site.zip');
    const files = await readZip(res.zip);
    const asset = `assets/${doc.assets[0].hash.slice(0, 16)}.png`;
    expect([...files.keys()].sort()).toEqual(['README.txt', 'about.html', asset, 'index.html', 'project.nodeweb.json', 'runtime.js', 'styles.css'].sort());
    const index = text(files.get('index.html'));
    expect(index).toContain('<script src="runtime.js" defer></script>');
    const data = JSON.parse(/<script type="application\/json" id="nodeweb-data">(.*?)<\/script>/s.exec(index)![1]);
    expect(data.assets.img).toBe(asset);
    expect(data.document.scene.objects.map((o: { id: string }) => o.id)).toEqual(['cube', 'sun']);
    expect(text(files.get('about.html'))).not.toContain('nodeweb-data'); // no 3D on that page
    expect(deserializeDocument(text(files.get('project.nodeweb.json'))).meta.name).toBe('My Site');
    expect(res.report.totalSize).toBeGreaterThan(0);
  });

  it('refuses to export when a used asset file is missing', async () => {
    const doc = await siteDoc();
    resetBlobStoreForTests();
    const res = await exportStaticSite(doc, async () => '');
    expect(res.report.ok).toBe(false);
    expect(res.zip.length).toBe(0);
  });

  it('exports project and asset packages', async () => {
    const doc = await siteDoc();
    const proj = await readZip((await exportProjectPackage(doc)).zip);
    expect(proj.has(`assets/${doc.assets[0].hash}`)).toBe(true);
    const assets = await exportAssetPackage(doc);
    const files = await readZip(assets.zip);
    expect(JSON.parse(text(files.get('manifest.json'))).assets[0]).toMatchObject({ file: 'logo.png', sha256: doc.assets[0].hash });
    expect(files.get('logo.png')!.length).toBe(doc.assets[0].size);
  });
});

describe('bundled runtime', () => {
  it('builds into one script that mounts on an exported page (WebGL fallback in jsdom)', async () => {
    const code = await loadRuntimeBundle();
    expect(code.length).toBeGreaterThan(100_000); // three.js inlined
    expect(code).not.toMatch(/\bimport\s*\(/); // fully inlined, no chunks
    const doc = await siteDoc();
    const html = buildPageHtml(doc, doc.website.pages[0], { css: { inline: '' }, assetHref: () => undefined, runtimeData: { format: 'nodeweb-runtime', version: 1, document: doc, assets: {} } });
    document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)![1];
    new Function(code)();
    const stage = document.querySelector('.nw-scene')!;
    expect(stage.querySelector('.nw-scene-fallback')?.textContent).toMatch(/WebGL2/);
  }, 120_000);
});
