/**
 * Export engine (Phase I): validation report + three packages.
 *
 *  - static site: pages, styles.css, runtime.js (only when a page has a 3D
 *    scene), assets/<hash>.<ext>, optional project.nodeweb.json
 *  - project package: the editable project + all asset bytes
 *  - asset package: the asset files + manifest.json
 */
import type { Asset, ProjectDocument } from '../core/document/types';
import { findReferenceIssues } from '../core/document/validate';
import { serializeDocument as serializeProject } from '../core/document/serialize';
import { FORMAT_INFO, formatBytes } from '../core/assets/formats';
import { assetBlob } from '../core/assets/assetLibrary';
import { buildPageHtml, buildStylesheet, pageFileName, pageHasScene, runtimeDocument } from './siteHtml';
import { createZip, type ZipInput } from './zip';

export type IssueLevel = 'error' | 'warning' | 'info';

export interface ExportIssue {
  level: IssueLevel;
  message: string;
}

export interface ExportReport {
  issues: ExportIssue[];
  files: { path: string; size: number }[];
  totalSize: number;
  ok: boolean;
}

export interface ExportResult {
  zip: Uint8Array;
  fileName: string;
  report: ExportReport;
}

export function assetFileName(asset: Asset): string {
  const ext = Object.values(FORMAT_INFO).find((f) => f.mime === asset.mime)?.extensions[0] ?? 'bin';
  return `assets/${asset.hash.slice(0, 16)}.${ext}`;
}

/** Assets the exported site references (images in pages, textures, models). */
export function usedAssetIds(doc: ProjectDocument): Set<string> {
  const ids = new Set<string>();
  for (const page of doc.website.pages) for (const el of page.elements) if (el.visible && el.type === 'image' && el.props.assetId) ids.add(String(el.props.assetId));
  const scene = doc.website.pages.some(pageHasScene);
  if (scene) {
    for (const o of doc.scene.objects) {
      if (o.material?.map) ids.add(o.material.map);
      if (o.material?.normalMap) ids.add(o.material.normalMap);
      if (o.material?.lightMap) ids.add(o.material.lightMap);
      if (o.model?.assetId) ids.add(o.model.assetId);
    }
  }
  return ids;
}

export function fileSlug(name: string): string {
  return (
    name
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase()
      .slice(0, 60) || 'project'
  );
}

/** Pre-flight checks shown before exporting. */
export function validateForExport(doc: ProjectDocument, available: ReadonlySet<string>): ExportIssue[] {
  const issues: ExportIssue[] = [];
  for (const r of findReferenceIssues(doc)) issues.push({ level: 'error', message: r.message });
  const assets = new Map(doc.assets.map((a) => [a.id, a]));
  for (const id of usedAssetIds(doc)) {
    const a = assets.get(id);
    if (!a) continue; // reported by reference issues
    if (!available.has(a.hash)) issues.push({ level: 'error', message: `The file for asset “${a.name}” is missing from local storage. Re-import or replace it.` });
  }
  const pages = doc.website.pages;
  if (pages.every((p) => p.root.length === 0)) issues.push({ level: 'error', message: 'The website has no content. Add elements in the Canvas.' });
  for (const p of pages) if (p.root.length === 0) issues.push({ level: 'warning', message: `Page “${p.name}” is empty.` });
  const slugs = new Set<string>();
  for (const p of pages) {
    if (slugs.has(p.slug)) issues.push({ level: 'error', message: `Two pages use the URL “/${p.slug}”.` });
    slugs.add(p.slug);
  }
  for (const p of pages) {
    for (const el of p.elements) {
      if (el.type === 'image' && el.visible && !el.props.assetId) issues.push({ level: 'warning', message: `Image “${el.name}” on “${p.name}” has no image and will be skipped.` });
      if (el.type === 'image' && el.visible && el.props.assetId && !String(el.props.alt ?? '').trim()) issues.push({ level: 'warning', message: `Image “${el.name}” on “${p.name}” has no alt text.` });
      if (el.type === 'video' && el.visible && !String(el.props.src ?? '').trim()) issues.push({ level: 'warning', message: `Video “${el.name}” on “${p.name}” has no source and will be skipped.` });
    }
  }
  const hasScene = pages.some(pageHasScene);
  if (!hasScene && doc.scene.objects.length > 0) issues.push({ level: 'info', message: 'The 3D scene is not shown on any page. Add a “3D Scene” element to include it.' });
  if (hasScene && doc.scene.objects.length === 0) issues.push({ level: 'warning', message: 'A page has a 3D Scene element but the scene is empty.' });
  if (hasScene && !doc.scene.objects.some((o) => o.kind === 'light') && doc.scene.objects.some((o) => o.kind === 'mesh' || o.kind === 'model')) {
    issues.push({ level: 'warning', message: 'The scene has no lights; standard materials will render black in the exported site.' });
  }
  for (const id of usedAssetIds(doc)) {
    const a = assets.get(id);
    if (a && a.size > 10 * 1024 * 1024) issues.push({ level: 'warning', message: `Asset “${a.name}” is large (${formatBytes(a.size)}); it will slow down loading.` });
  }
  if (!doc.exportSettings.siteTitle.trim()) issues.push({ level: 'info', message: 'No site title set; the project name is used.' });
  return issues;
}

async function collectBlobs(doc: ProjectDocument, ids: Iterable<string>) {
  const out = new Map<string, Uint8Array>();
  const assets = new Map(doc.assets.map((a) => [a.id, a]));
  for (const id of ids) {
    const a = assets.get(id);
    if (!a || out.has(a.hash)) continue;
    const blob = await assetBlob(a);
    if (blob) out.set(a.hash, new Uint8Array(await blob.arrayBuffer()));
  }
  return out;
}

function report(issues: ExportIssue[], entries: ZipInput[]): ExportReport {
  const enc = new TextEncoder();
  const files = entries.map((e) => ({ path: e.path, size: typeof e.data === 'string' ? enc.encode(e.data).length : e.data.length }));
  return { issues, files, totalSize: files.reduce((n, f) => n + f.size, 0), ok: !issues.some((i) => i.level === 'error') };
}

/** Load the bundled runtime only when needed (it contains three.js). */
export type RuntimeSource = () => Promise<string>;

export async function exportStaticSite(doc: ProjectDocument, loadRuntime: RuntimeSource): Promise<ExportResult> {
  const ids = usedAssetIds(doc);
  const blobs = await collectBlobs(doc, ids);
  const issues = validateForExport(doc, new Set(blobs.keys()));
  const assets = new Map(doc.assets.map((a) => [a.id, a]));
  const paths: Record<string, string> = {};
  for (const id of ids) {
    const a = assets.get(id);
    if (a && blobs.has(a.hash)) paths[id] = assetFileName(a);
  }
  const blocking = issues.filter((i) => i.level === 'error');
  if (blocking.length) return { zip: new Uint8Array(), fileName: '', report: report(issues, []) };

  const entries: ZipInput[] = [{ path: 'styles.css', data: buildStylesheet(doc) }];
  const needsRuntime = doc.website.pages.some(pageHasScene);
  const data = needsRuntime ? { format: 'nodeweb-runtime', version: 1, document: runtimeDocument(doc), assets: paths } : undefined;
  for (const page of doc.website.pages) {
    entries.push({
      path: pageFileName(page),
      data: buildPageHtml(doc, page, { css: { href: 'styles.css' }, assetHref: (id) => paths[id], runtimeData: data, runtimeSrc: 'runtime.js' }),
    });
  }
  if (needsRuntime) entries.push({ path: 'runtime.js', data: await loadRuntime() });
  const written = new Set<string>();
  for (const [id, path] of Object.entries(paths)) {
    if (written.has(path)) continue;
    written.add(path);
    entries.push({ path, data: blobs.get(assets.get(id)!.hash)!, compress: false });
  }
  if (doc.exportSettings.includeProjectFile) entries.push({ path: 'project.nodeweb.json', data: serializeProject(doc) });
  entries.push({
    path: 'README.txt',
    data: `${doc.exportSettings.siteTitle || doc.meta.name} — exported with NODEWEB on ${new Date().toISOString()}.\n\nUpload the folder to any static host. 3D scenes load files with fetch(), so preview it\nthrough a web server (for example: npx serve .) rather than opening index.html from disk.\n`,
  });
  const zip = await createZip(entries);
  return { zip, fileName: `${fileSlug(doc.meta.name)}-site.zip`, report: report(issues, entries) };
}

export async function exportProjectPackage(doc: ProjectDocument): Promise<ExportResult> {
  const blobs = await collectBlobs(doc, doc.assets.map((a) => a.id));
  const issues: ExportIssue[] = doc.assets
    .filter((a) => !blobs.has(a.hash))
    .map((a) => ({ level: 'warning' as const, message: `The file for asset “${a.name}” is missing and is not included.` }));
  const entries: ZipInput[] = [{ path: 'project.nodeweb.json', data: serializeProject(doc) }];
  for (const a of doc.assets) {
    const bytes = blobs.get(a.hash);
    if (bytes && !entries.some((e) => e.path === `assets/${a.hash}`)) entries.push({ path: `assets/${a.hash}`, data: bytes, compress: false });
  }
  const zip = await createZip(entries);
  return { zip, fileName: `${fileSlug(doc.meta.name)}.nodeweb.zip`, report: report(issues, entries) };
}

export async function exportAssetPackage(doc: ProjectDocument): Promise<ExportResult> {
  const blobs = await collectBlobs(doc, doc.assets.map((a) => a.id));
  const issues: ExportIssue[] = [];
  if (!doc.assets.length) issues.push({ level: 'error', message: 'The project has no assets.' });
  const entries: ZipInput[] = [];
  const manifest: { id: string; name: string; file: string; mime: string; size: number; sha256: string }[] = [];
  const used = new Set<string>();
  for (const a of doc.assets) {
    const bytes = blobs.get(a.hash);
    if (!bytes) {
      issues.push({ level: 'warning', message: `The file for asset “${a.name}” is missing and is not included.` });
      continue;
    }
    const ext = assetFileName(a).split('.').pop();
    let base = fileSlug(a.name.replace(/\.[^.]+$/, ''));
    for (let n = 2; used.has(`${base}.${ext}`); n++) base = `${fileSlug(a.name.replace(/\.[^.]+$/, ''))}-${n}`;
    const file = `${base}.${ext}`;
    used.add(file);
    entries.push({ path: file, data: bytes, compress: false });
    manifest.push({ id: a.id, name: a.name, file, mime: a.mime, size: a.size, sha256: a.hash });
  }
  if (issues.some((i) => i.level === 'error')) return { zip: new Uint8Array(), fileName: '', report: report(issues, []) };
  entries.push({ path: 'manifest.json', data: JSON.stringify({ format: 'nodeweb-assets', version: 1, assets: manifest }, null, 2) });
  const zip = await createZip(entries);
  return { zip, fileName: `${fileSlug(doc.meta.name)}-assets.zip`, report: report(issues, entries) };
}
