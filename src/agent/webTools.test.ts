import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyProject } from '../core/document/factory';
import { validateDocument } from '../core/document/serialize';
import type { BlobStore } from '../core/assets/assetStore';
import { png } from '../test/assetFixtures';
import { runChatTurn } from './chat';
import type { ChatClient, ChatReply } from './chatClient';
import { MAX_DOWNLOAD_BYTES, WEB_ORIGINS, isAllowedWebUrl, resetWebToolsForTests, runWebTool, sniffImage } from './webTools';

const OPENVERSE = {
  results: [
    {
      id: '0a1b2c3d-1111-2222-3333-444455556666',
      title: 'Latte <b>art</b>',
      creator: 'Jane Roe',
      license: 'by',
      license_version: '2.0',
      license_url: 'https://creativecommons.org/licenses/by/2.0/',
      foreign_landing_url: 'https://www.flickr.com/photos/x/1',
      url: 'https://live.staticflickr.com/1.jpg',
      width: 1024,
      height: 768,
    },
    { id: 'not valid id!', title: 'skip me' },
  ],
};
const COMMONS = {
  query: {
    pages: {
      '42': {
        pageid: 42,
        index: 1,
        title: 'File:Coffee beans.jpg',
        imageinfo: [
          {
            mime: 'image/jpeg',
            thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Coffee_beans.jpg/1600px-Coffee_beans.jpg',
            thumbwidth: 1600,
            thumbheight: 1067,
            descriptionurl: 'https://commons.wikimedia.org/wiki/File:Coffee_beans.jpg',
            extmetadata: { Artist: { value: '<a href="//x">John &amp; Co</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' } },
          },
        ],
      },
      '43': { pageid: 43, index: 2, title: 'File:Logo.svg', imageinfo: [{ mime: 'image/svg+xml', url: 'https://upload.wikimedia.org/x.svg' }] },
    },
  },
};

type Route = (url: string) => Response | Promise<Response>;
function fakeFetch(route: Route) {
  const calls: string[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    expect(init?.credentials).toBe('omit');
    return route(url);
  });
  return Object.assign(fn as unknown as typeof fetch, { calls });
}
const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { 'content-type': 'application/json' } });
const bytes = (b: Uint8Array) => new Response(b as BlobPart, { status: 200 });

function memoryBlobs(): BlobStore & { map: Map<string, Blob> } {
  const map = new Map<string, Blob>();
  return { map, put: async (h, b) => void map.set(h, b), get: async (h) => map.get(h) ?? null, has: async (h) => map.has(h), delete: async (h) => void map.delete(h) };
}

const route: Route = (url) => {
  if (url.startsWith('https://api.openverse.org/v1/images/?')) return json(OPENVERSE);
  if (url.startsWith('https://commons.wikimedia.org/w/api.php?')) return json(COMMONS);
  if (url.endsWith('/thumb/') || url.startsWith('https://upload.wikimedia.org/')) return bytes(png(64, 32));
  return new Response('nope', { status: 404 });
};

beforeEach(() => resetWebToolsForTests());

describe('web tool safety', () => {
  it('allows only https on the listed hosts', () => {
    expect(isAllowedWebUrl('https://api.openverse.org/v1/images/?q=a')).toBe(true);
    expect(isAllowedWebUrl('https://en.wikipedia.org/w/api.php')).toBe(true);
    expect(isAllowedWebUrl('https://hi.wikipedia.org/w/api.php')).toBe(true);
    expect(isAllowedWebUrl('http://api.openverse.org/')).toBe(false);
    expect(isAllowedWebUrl('https://evil.com/?https://api.openverse.org')).toBe(false);
    expect(isAllowedWebUrl('https://api.openverse.org.evil.com/')).toBe(false);
    expect(isAllowedWebUrl('https://a.b.wikipedia.org/')).toBe(false);
    expect(isAllowedWebUrl('https://user:pw@upload.wikimedia.org/')).toBe(false);
    expect(isAllowedWebUrl('not a url')).toBe(false);
  });

  it('the desktop CSP allows exactly these origins (prod and dev)', () => {
    const conf = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
    for (const key of ['csp', 'devCsp']) {
      const connect: string[] = conf.app.security[key]['connect-src'].split(/\s+/);
      for (const o of WEB_ORIGINS) expect(connect, `${key} ${o}`).toContain(o);
    }
  });

  it('sniffs only PNG / JPEG / WebP', () => {
    expect(sniffImage(png(1, 1))).toBe('png');
    expect(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
  });
});

describe('search_images', () => {
  it('merges Openverse and Wikimedia results with licences and credits', async () => {
    const f = fakeFetch(route);
    const r = await runWebTool(createEmptyProject('W', 1), 'search_images', { query: 'coffee', count: 4 }, { fetch: f });
    expect(r.ok, r.summary).toBe(true);
    expect(r.changed).toBe(false);
    const images = r.result.images as { id: string; title: string; creator: string; license: string; source: string }[];
    expect(images).toEqual([
      expect.objectContaining({ id: 'ov-0a1b2c3d-1111-2222-3333-444455556666', title: 'Latte art', creator: 'Jane Roe', license: 'CC BY 2.0', source: 'openverse' }),
      expect.objectContaining({ id: 'wm-42', title: 'Coffee beans', creator: 'John & Co', license: 'CC BY-SA 4.0', source: 'wikimedia' }),
    ]);
    expect(f.calls[0]).toContain('q=coffee');
    expect(f.calls[1]).toContain('origin=*');
  });

  it('reports a failing source but keeps the other one', async () => {
    const f = fakeFetch((url) => (url.includes('openverse') ? new Response('', { status: 429 }) : route(url)));
    const r = await runWebTool(createEmptyProject('W', 1), 'search_images', { query: 'coffee' }, { fetch: f });
    expect(r.ok).toBe(true);
    expect(r.summary).toMatch(/1 image\(s\).*rate limited/);
  });

  it('turns network failures into readable tool errors', async () => {
    const f = fakeFetch(() => {
      throw new TypeError('Failed to fetch');
    });
    const r = await runWebTool(createEmptyProject('W', 1), 'search_images', { query: 'coffee' }, { fetch: f });
    expect(r.ok).toBe(false);
    expect(r.summary).toMatch(/unreachable \(Failed to fetch\)/);
  });
});

describe('import_image', () => {
  it('imports only searched ids, adds a validated asset and stores the bytes', async () => {
    const f = fakeFetch(route);
    const blobs = memoryBlobs();
    const doc = createEmptyProject('W', 1);
    const unknown = await runWebTool(doc, 'import_image', { imageId: 'https://evil.com/x.png' }, { fetch: f, blobs });
    expect(unknown.ok).toBe(false);
    expect(unknown.summary).toMatch(/Unknown image id/);
    expect(f.calls).toEqual([]);

    await runWebTool(doc, 'search_images', { query: 'coffee' }, { fetch: f, blobs });
    const r = await runWebTool(doc, 'import_image', { imageId: 'wm-42', name: 'Beans' }, { fetch: f, blobs });
    expect(r.ok, r.summary).toBe(true);
    expect(r.changed).toBe(true);
    expect(doc.assets).toHaveLength(0); // input untouched
    expect(r.doc.assets).toEqual([expect.objectContaining({ name: 'Beans.png', kind: 'image', mime: 'image/png', width: 64, height: 32 })]);
    expect(() => validateDocument(r.doc)).not.toThrow();
    expect(blobs.map.size).toBe(1);
    expect(r.result.credit).toBe('“Coffee beans” by John & Co, CC BY-SA 4.0 (via Wikimedia Commons)');
    expect(r.result).not.toHaveProperty('asset');

    // Same bytes again → reuses the existing asset.
    const again = await runWebTool(r.doc, 'import_image', { imageId: 'ov-0a1b2c3d-1111-2222-3333-444455556666' }, { fetch: f, blobs });
    expect(again.ok).toBe(true);
    expect(again.changed).toBe(false);
    expect(again.result.assetId).toBe(r.doc.assets[0].id);
  });

  it('refuses non-images and oversized downloads', async () => {
    const blobs = memoryBlobs();
    const doc = createEmptyProject('W', 1);
    const svg = fakeFetch((url) => (url.startsWith('https://upload') ? bytes(new TextEncoder().encode('<svg/>')) : route(url)));
    await runWebTool(doc, 'search_images', { query: 'x', source: 'wikimedia' }, { fetch: svg, blobs });
    expect((await runWebTool(doc, 'import_image', { imageId: 'wm-42' }, { fetch: svg, blobs })).summary).toMatch(/not a PNG, JPEG or WebP/);
    const big = fakeFetch((url) => (url.startsWith('https://upload') ? new Response('x', { headers: { 'content-length': String(MAX_DOWNLOAD_BYTES + 1) } }) : route(url)));
    expect((await runWebTool(doc, 'import_image', { imageId: 'wm-42' }, { fetch: big, blobs })).summary).toMatch(/larger than 12 MB/);
    expect(blobs.map.size).toBe(0);
  });
});

describe('search_wikipedia', () => {
  it('returns summaries from the requested language and validates lang', async () => {
    const f = fakeFetch(() => json({ query: { pages: { '1': { index: 1, title: 'Faridabad', fullurl: 'https://en.wikipedia.org/wiki/Faridabad', extract: 'Faridabad is a city in Haryana.' } } } }));
    const r = await runWebTool(createEmptyProject('W', 1), 'search_wikipedia', { query: 'Faridabad' }, { fetch: f });
    expect(r.result.articles).toEqual([{ title: 'Faridabad', url: 'https://en.wikipedia.org/wiki/Faridabad', summary: 'Faridabad is a city in Haryana.' }]);
    expect(f.calls[0].startsWith('https://en.wikipedia.org/w/api.php?')).toBe(true);
    const bad = await runWebTool(createEmptyProject('W', 1), 'search_wikipedia', { query: 'x', lang: 'evil.com/' }, { fetch: f });
    expect(bad.ok).toBe(false);
  });
});

describe('chat with web tools', () => {
  const call = (id: string, name: string, args: unknown): ChatReply => ({ content: '', model: 'm', toolCalls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
  it('offers web tools only when enabled and builds a site with an imported image in one turn', async () => {
    const f = fakeFetch(route);
    const blobs = memoryBlobs();
    const seenTools: string[][] = [];
    const replies: ChatReply[] = [call('1', 'search_images', { query: 'coffee', source: 'wikimedia' }), call('2', 'import_image', { imageId: 'wm-42' })];
    let assetId = '';
    const client: ChatClient = {
      label: 'scripted',
      async chat(messages, specs) {
        seenTools.push(specs.map((s) => s.name));
        const last = messages[messages.length - 1];
        if (last.role === 'tool' && last.content.includes('assetId')) {
          assetId = JSON.parse(last.content).assetId;
          return call('3', 'build_website', { replaceExisting: true, pages: [{ name: 'Home', elements: [{ type: 'section', children: [{ type: 'image', props: { assetId, alt: 'Beans' } }] }] }] });
        }
        return replies.shift() ?? { content: 'Built your site.', toolCalls: [], model: 'm' };
      },
    };
    const doc = createEmptyProject('W', 1);
    const r = await runChatTurn({ client, history: [], userText: 'coffee site', doc, allowEdits: true, web: { fetch: f, blobs } });
    expect(seenTools[0]).toEqual(expect.arrayContaining(['search_images', 'import_image', 'search_wikipedia', 'build_website']));
    expect(r.steps.map((s) => [s.name, s.ok])).toEqual([
      ['search_images', true],
      ['import_image', true],
      ['build_website', true],
    ]);
    expect(r.changed).toBe(true);
    expect(r.doc.assets.map((a) => a.id)).toEqual([assetId]);
    expect(r.doc.website.pages[0].elements.find((e) => e.type === 'image')?.props.assetId).toBe(assetId);

    const off: string[][] = [];
    await runChatTurn({ client: { label: 'x', chat: async (_m, specs) => (off.push(specs.map((s) => s.name)), { content: 'ok', toolCalls: [], model: 'm' }) }, history: [], userText: 'hi', doc, allowEdits: true });
    expect(off[0]).not.toContain('search_images');
  });
});
