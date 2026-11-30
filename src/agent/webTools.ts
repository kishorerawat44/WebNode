/**
 * Internet tools for the in-app Chat (docs/MCP_AND_CHAT.md § Website
 * builder). They are async and app-only (the MCP server does not offer
 * them):
 *
 *  - search_images     free, key-less image search: Openverse (CC / public
 *                      domain) and Wikimedia Commons
 *  - import_image      download one search result into the asset library
 *  - search_wikipedia  facts and summaries from Wikipedia
 *
 * Safety:
 *  - Requests go only to WEB_ORIGINS (also listed in the desktop CSP).
 *  - import_image accepts only ids returned by search_images in this
 *    session — never a URL from the model — so the model cannot make the
 *    app fetch arbitrary addresses.
 *  - Downloads are capped (MAX_DOWNLOAD_BYTES), must be PNG / JPEG / WebP
 *    by content (SVG is refused), and go through the normal asset
 *    validation (formats.ts).
 *  - Every result carries the licence and author so the site can credit
 *    the image (the system prompt asks the model to add a credits line).
 */
import type { Asset, ProjectDocument } from '../core/document/types';
import { validateDocument } from '../core/document/serialize';
import { findReferenceIssues } from '../core/document/validate';
import { describeFile } from '../core/assets/assetLibrary';
import { blobStore as defaultBlobStore, type BlobStore } from '../core/assets/assetStore';
import { ArgumentError, checkArgs, type JsonSchema } from './schema';
import type { ToolOutcome } from './tools';

export const WEB_ORIGINS = ['https://api.openverse.org', 'https://commons.wikimedia.org', 'https://upload.wikimedia.org', 'https://*.wikipedia.org'] as const;

export const MAX_DOWNLOAD_BYTES = 12 * 1024 * 1024;
const TIMEOUT_MS = 30_000;

export interface WebToolContext {
  fetch: typeof fetch;
  signal?: AbortSignal;
  blobs?: BlobStore;
}

export interface AsyncAgentTool {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  readOnly: boolean;
  run(doc: ProjectDocument, args: Record<string, unknown>, ctx: WebToolContext): Promise<{ message: string; asset?: Asset } & Record<string, unknown>>;
}

export class WebToolError extends Error {}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/** True when `url` is https on one of WEB_ORIGINS (wildcards = one subdomain level). */
export function isAllowedWebUrl(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
  return WEB_ORIGINS.some((o) => {
    const host = o.slice('https://'.length);
    if (host.startsWith('*.')) {
      const suffix = host.slice(1);
      return u.hostname.endsWith(suffix) && /^[a-z0-9-]+$/.test(u.hostname.slice(0, -suffix.length));
    }
    return u.hostname === host;
  });
}

function withTimeout(signal: AbortSignal | undefined): { signal: AbortSignal; done: () => void } {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new DOMException('Timed out', 'TimeoutError')), TIMEOUT_MS);
  const onAbort = () => ctrl.abort(signal?.reason);
  signal?.addEventListener('abort', onAbort, { once: true });
  if (signal?.aborted) ctrl.abort(signal.reason);
  return {
    signal: ctrl.signal,
    done: () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    },
  };
}

async function request(ctx: WebToolContext, url: string): Promise<Response> {
  if (!isAllowedWebUrl(url)) throw new WebToolError('Blocked a request to a host that is not allowed.');
  const t = withTimeout(ctx.signal);
  let res: Response;
  try {
    res = await ctx.fetch(url, { signal: t.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch (error) {
    t.done();
    if (ctx.signal?.aborted) throw new DOMException('Stopped', 'AbortError');
    const msg = (error as Error).message || String(error);
    throw new WebToolError(`${new URL(url).hostname} is unreachable (${msg}). Check the internet connection; the desktop app allows only Openverse, Wikimedia and Wikipedia.`, { cause: error });
  }
  t.done();
  if (!res.ok) throw new WebToolError(`${new URL(url).hostname} answered HTTP ${res.status}${res.status === 429 ? ' (rate limited — wait a minute and retry)' : ''}.`);
  return res;
}

async function getJson(ctx: WebToolContext, url: string): Promise<unknown> {
  const res = await request(ctx, url);
  try {
    return await res.json();
  } catch (error) {
    throw new WebToolError(`${new URL(url).hostname} returned invalid JSON.`, { cause: error });
  }
}

function stripHtml(s: unknown, max = 200): string {
  return String(s ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Image format by content (PNG / JPEG / WebP only). */
export function sniffImage(bytes: Uint8Array): 'png' | 'jpg' | 'webp' | null {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes.length > 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'webp';
  return null;
}

async function readCapped(res: Response): Promise<Uint8Array> {
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > MAX_DOWNLOAD_BYTES) throw new WebToolError(`The image is larger than ${MAX_DOWNLOAD_BYTES / 1024 / 1024} MB.`);
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length > MAX_DOWNLOAD_BYTES) throw new WebToolError(`The image is larger than ${MAX_DOWNLOAD_BYTES / 1024 / 1024} MB.`);
  return buf;
}

/* ------------------------------------------------------------------ */
/* Search result registry (import_image only accepts these ids)        */
/* ------------------------------------------------------------------ */

export interface ImageResult {
  id: string;
  source: 'openverse' | 'wikimedia';
  title: string;
  creator: string;
  license: string;
  licenseUrl: string;
  pageUrl: string;
  width?: number;
  height?: number;
  /** Download URL (always on WEB_ORIGINS). */
  downloadUrl: string;
}

const results = new Map<string, ImageResult>();
const MAX_REMEMBERED = 500;

function remember(r: ImageResult): void {
  results.delete(r.id);
  results.set(r.id, r);
  while (results.size > MAX_REMEMBERED) results.delete(results.keys().next().value as string);
}

export function resetWebToolsForTests(): void {
  results.clear();
}

export function creditLine(r: Pick<ImageResult, 'title' | 'creator' | 'license' | 'source'>): string {
  const by = r.creator ? ` by ${r.creator}` : '';
  return `“${r.title}”${by}, ${r.license || 'see source'} (via ${r.source === 'openverse' ? 'Openverse' : 'Wikimedia Commons'})`;
}

async function searchOpenverse(ctx: WebToolContext, query: string, count: number): Promise<ImageResult[]> {
  const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=${count}&mature=false`;
  const data = (await getJson(ctx, url)) as { results?: Record<string, unknown>[] };
  const out: ImageResult[] = [];
  for (const r of data.results ?? []) {
    const id = String(r.id ?? '');
    if (!/^[0-9a-f-]{8,64}$/i.test(id)) continue;
    const downloadUrl = `https://api.openverse.org/v1/images/${id}/thumb/`;
    const lic = String(r.license ?? '');
    const license = lic ? `${lic === 'cc0' || lic === 'pdm' ? lic.toUpperCase() : `CC ${lic.toUpperCase()}`}${r.license_version && lic !== 'pdm' ? ` ${String(r.license_version)}` : ''}` : '';
    out.push({
      id: `ov-${id}`,
      source: 'openverse',
      title: stripHtml(r.title, 120) || 'Untitled',
      creator: stripHtml(r.creator, 80),
      license,
      licenseUrl: String(r.license_url ?? ''),
      pageUrl: String(r.foreign_landing_url ?? ''),
      ...(typeof r.width === 'number' ? { width: r.width } : {}),
      ...(typeof r.height === 'number' ? { height: r.height } : {}),
      downloadUrl,
    });
  }
  return out;
}

async function searchWikimedia(ctx: WebToolContext, query: string, count: number): Promise<ImageResult[]> {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    origin: '*',
    generator: 'search',
    gsrsearch: `${query} filetype:bitmap`,
    gsrnamespace: '6',
    gsrlimit: String(count),
    prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiurlwidth: '1600',
    iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl|ObjectName',
  });
  const data = (await getJson(ctx, `https://commons.wikimedia.org/w/api.php?${params}`)) as { query?: { pages?: Record<string, Record<string, unknown>> } };
  const pages = Object.values(data.query?.pages ?? {}).sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0));
  const out: ImageResult[] = [];
  for (const p of pages) {
    const info = (p.imageinfo as Record<string, unknown>[] | undefined)?.[0];
    if (!info) continue;
    if (!/^image\/(png|jpeg|webp)$/.test(String(info.mime ?? ''))) continue;
    const downloadUrl = String(info.thumburl ?? info.url ?? '');
    if (!isAllowedWebUrl(downloadUrl)) continue;
    const meta = (info.extmetadata ?? {}) as Record<string, { value?: unknown } | undefined>;
    out.push({
      id: `wm-${String(p.pageid ?? '')}`,
      source: 'wikimedia',
      title: stripHtml(meta.ObjectName?.value, 120) || String(p.title ?? '').replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, ''),
      creator: stripHtml(meta.Artist?.value, 80),
      license: stripHtml(meta.LicenseShortName?.value, 60),
      licenseUrl: String(meta.LicenseUrl?.value ?? ''),
      pageUrl: String(info.descriptionurl ?? ''),
      width: Number(info.thumbwidth ?? info.width) || undefined,
      height: Number(info.thumbheight ?? info.height) || undefined,
      downloadUrl,
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Tools                                                               */
/* ------------------------------------------------------------------ */

export const WEB_TOOLS: readonly AsyncAgentTool[] = [
  {
    name: 'search_images',
    title: 'Search images on the internet',
    description:
      'Search free-to-use photos and pictures (Openverse: Creative Commons / public domain; Wikimedia Commons). Use short English keywords, e.g. "coffee beans", "mountain lake sunrise". Returns result ids with title, author and licence; pass an id to import_image.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', maxLength: 120 },
        count: { type: 'integer', minimum: 1, maximum: 12, description: 'Results per source (default 5)' },
        source: { type: 'string', enum: ['all', 'openverse', 'wikimedia'], description: 'Default all' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    readOnly: true,
    run: async (_doc, a, ctx) => {
      const query = String(a.query).trim();
      if (!query) throw new WebToolError('query is empty.');
      const count = (a.count as number | undefined) ?? 5;
      const source = (a.source as string | undefined) ?? 'all';
      const jobs: Promise<ImageResult[]>[] = [];
      if (source !== 'wikimedia') jobs.push(searchOpenverse(ctx, query, count));
      if (source !== 'openverse') jobs.push(searchWikimedia(ctx, query, count));
      const settled = await Promise.allSettled(jobs);
      if (ctx.signal?.aborted) throw new DOMException('Stopped', 'AbortError');
      const found = settled.flatMap((s) => (s.status === 'fulfilled' ? s.value : []));
      const errors = settled.flatMap((s) => (s.status === 'rejected' ? [(s.reason as Error).message] : []));
      if (!found.length && errors.length) throw new WebToolError(errors.join(' '));
      found.forEach(remember);
      return {
        message: `${found.length} image(s) for “${query}”.${errors.length ? ` Some sources failed: ${errors.join(' ')}` : ''}`,
        images: found.map((r) => ({ id: r.id, title: r.title, creator: r.creator, license: r.license, size: r.width && r.height ? `${r.width}×${r.height}` : undefined, source: r.source })),
      };
    },
  },
  {
    name: 'import_image',
    title: 'Import image from search',
    description: 'Download an image found by search_images into the project asset library. Returns the assetId (use it for image elements or as a 3D texture) and a credit line you should show on the site.',
    inputSchema: {
      type: 'object',
      properties: { imageId: { type: 'string', maxLength: 120, description: 'An id from search_images' }, name: { type: 'string', maxLength: 80, description: 'Asset name (optional)' } },
      required: ['imageId'],
      additionalProperties: false,
    },
    readOnly: false,
    run: async (doc, a, ctx) => {
      const r = results.get(String(a.imageId));
      if (!r) throw new WebToolError(`Unknown image id “${String(a.imageId)}”. Use an id returned by search_images.`);
      const res = await request(ctx, r.downloadUrl);
      const bytes = await readCapped(res);
      const ext = sniffImage(bytes);
      if (!ext) throw new WebToolError('The download is not a PNG, JPEG or WebP image.');
      const base = (typeof a.name === 'string' && a.name.trim() ? a.name.trim() : r.title).replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 70).trim() || 'image';
      const { asset, blob } = await describeFile(new File([bytes as BlobPart], `${base}.${ext}`));
      const existing = doc.assets.find((x) => x.hash === asset.hash);
      const credit = creditLine(r);
      if (existing) return { message: `Already in the library as “${existing.name}”.`, assetId: existing.id, credit, licenseUrl: r.licenseUrl, sourcePage: r.pageUrl };
      await (ctx.blobs ?? defaultBlobStore()).put(asset.hash, blob);
      return { message: `Imported “${asset.name}” (${asset.width ?? '?'}×${asset.height ?? '?'}).`, assetId: asset.id, credit, licenseUrl: r.licenseUrl, sourcePage: r.pageUrl, asset };
    },
  },
  {
    name: 'search_wikipedia',
    title: 'Look up Wikipedia',
    description: 'Search Wikipedia and return short plain-text summaries with links. Use it for facts about real places, people, products or topics; rewrite in your own words for the site.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', maxLength: 200 },
        lang: { type: 'string', maxLength: 12, description: 'Wikipedia language code (default en)' },
        count: { type: 'integer', minimum: 1, maximum: 5, description: 'Default 3' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    readOnly: true,
    run: async (_doc, a, ctx) => {
      const lang = String(a.lang ?? 'en').toLowerCase();
      if (!/^[a-z]{2,3}(-[a-z]{2,8})?$/.test(lang)) throw new WebToolError('lang must be a Wikipedia language code like en, hi, de.');
      const count = (a.count as number | undefined) ?? 3;
      const params = new URLSearchParams({
        action: 'query',
        format: 'json',
        origin: '*',
        generator: 'search',
        gsrsearch: String(a.query),
        gsrlimit: String(count),
        prop: 'extracts|info',
        exintro: '1',
        explaintext: '1',
        exlimit: String(count),
        inprop: 'url',
      });
      const data = (await getJson(ctx, `https://${lang}.wikipedia.org/w/api.php?${params}`)) as { query?: { pages?: Record<string, Record<string, unknown>> } };
      const pages = Object.values(data.query?.pages ?? {}).sort((x, y) => Number(x.index ?? 0) - Number(y.index ?? 0));
      return {
        message: `${pages.length} Wikipedia article(s).`,
        articles: pages.map((p) => ({ title: String(p.title ?? ''), url: String(p.fullurl ?? ''), summary: String(p.extract ?? '').slice(0, 1500) })),
      };
    },
  },
];

const BY_NAME = new Map(WEB_TOOLS.map((t) => [t.name, t]));

export function findWebTool(name: string): AsyncAgentTool | undefined {
  return BY_NAME.get(name);
}

/** Run one web tool. Never throws except for user aborts. */
export async function runWebTool(doc: ProjectDocument, name: string, rawArgs: unknown, ctx: WebToolContext): Promise<ToolOutcome> {
  const fail = (error: string): ToolOutcome => ({ ok: false, result: { error }, summary: error, doc, changed: false });
  const tool = BY_NAME.get(name);
  if (!tool) return fail(`Unknown tool “${name}”.`);
  const args = (rawArgs ?? {}) as Record<string, unknown>;
  try {
    checkArgs(tool.inputSchema, args);
    const { asset, ...result } = await tool.run(doc, args, ctx);
    if (!asset) return { ok: true, result, summary: result.message, doc, changed: false };
    const draft = structuredClone(doc);
    draft.assets.push(asset);
    validateDocument(draft);
    if (findReferenceIssues(draft).length > findReferenceIssues(doc).length) throw new WebToolError('Adding the asset would break the project.');
    draft.meta.updatedAt = Date.now();
    return { ok: true, result, summary: result.message, doc: draft, changed: true };
  } catch (error) {
    if ((error as Error).name === 'AbortError' || ctx.signal?.aborted) throw new DOMException('Stopped', 'AbortError');
    if (error instanceof WebToolError || error instanceof ArgumentError) return fail(error.message);
    return fail(`Tool failed: ${(error as Error).message}`);
  }
}
