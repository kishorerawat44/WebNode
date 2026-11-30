/**
 * Chat attachments: files the user gives the assistant.
 *  - Images and 3D models (PNG, JPG, WebP, SVG, GLB, glTF) are imported into
 *    the project's Assets library (deduplicated by content hash) and the AI
 *    is told their asset ids. Images are also sent to the model as pictures
 *    (downscaled to ≤1024 px) so a vision model can see them.
 *  - Documents (.txt, .md, .csv, .json, .html, .docx, .pdf) are converted
 *    to plain text and added to the message.
 */
import type { Asset } from '../../core/document/types';
import { importFiles } from '../../core/assets/assetLibrary';
import { blobStore } from '../../core/assets/assetStore';
import { ACCEPT } from '../../core/assets/formats';
import { DOCUMENT_EXTENSIONS, DocumentError, extractDocumentText, isDocumentFile, type DocumentLoaders } from '../../agent/documentText';
import type { ContentPart } from '../../agent/chatClient';

export const ATTACH_ACCEPT = `${ACCEPT},${DOCUMENT_EXTENSIONS.map((e) => `.${e}`).join(',')}`;
/** Max images sent as pictures per message (each costs tokens). */
export const MAX_VISION_IMAGES = 8;
/** Longest side of an image sent to the model. */
export const VISION_MAX_SIDE = 1024;
/** Max document text per message (all documents together). */
export const MAX_ATTACHED_TEXT = 80_000;

export type Attachment =
  | { key: string; kind: 'asset'; assetId: string; name: string }
  | { key: string; kind: 'document'; name: string; text: string; truncated: boolean; pages?: number };

let keySeq = 0;
const nextKey = () => `att_${++keySeq}`;

export interface AddFilesResult {
  attachments: Attachment[];
  /** One line per problem (unsupported file, unreadable PDF, …). */
  errors: string[];
  /** Files that were already in the library. */
  duplicates: string[];
}

/** Import media into the library and extract document text. */
export async function addFiles(files: readonly File[], loaders?: DocumentLoaders): Promise<AddFilesResult> {
  const out: AddFilesResult = { attachments: [], errors: [], duplicates: [] };
  const docs = files.filter((f) => isDocumentFile(f.name));
  const media = files.filter((f) => !isDocumentFile(f.name));
  if (media.length) {
    for (const r of await importFiles(media)) {
      if (r.status === 'error' || !r.assetId) out.errors.push(`${r.name}: ${r.message ?? 'could not import'}`);
      else {
        if (r.status === 'duplicate') out.duplicates.push(r.name);
        out.attachments.push({ key: nextKey(), kind: 'asset', assetId: r.assetId, name: r.name });
      }
    }
  }
  for (const f of docs) {
    try {
      const t = await extractDocumentText(f, loaders);
      if (!t.text) out.errors.push(`${f.name}: the document is empty.`);
      else out.attachments.push({ key: nextKey(), kind: 'document', name: f.name, text: t.text, truncated: t.truncated, ...(t.pages ? { pages: t.pages } : {}) });
    } catch (error) {
      out.errors.push(error instanceof DocumentError ? error.message : `${f.name}: ${(error as Error).message}`);
    }
  }
  return out;
}

export function assetAttachment(asset: Asset): Attachment {
  return { key: nextKey(), kind: 'asset', assetId: asset.id, name: asset.name };
}

/* ------------------------------------------------------------------ */
/* Images for vision models                                            */
/* ------------------------------------------------------------------ */

export type Rasterize = (blob: Blob, maxSide: number) => Promise<Blob | null>;

/** Browser rasterizer: draw into a canvas no larger than maxSide, encode JPEG. */
export const canvasRasterize: Rasterize = async (blob, maxSide) => {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') return null;
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || 1024;
    const h = img.naturalHeight || 1024;
    const scale = Math.min(1, maxSide / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff'; // transparent areas → white (JPEG has no alpha)
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85));
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
};

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const RAW_OK = new Set(['image/png', 'image/jpeg', 'image/webp']);
const RAW_MAX = 4 * 1024 * 1024;

/** An image part for the model, or null when it cannot be prepared. */
export async function visionPart(asset: Asset, rasterize: Rasterize = canvasRasterize): Promise<ContentPart | null> {
  const blob = await blobStore().get(asset.hash);
  if (!blob) return null;
  const small = await rasterize(blob, VISION_MAX_SIDE);
  if (small) return { type: 'image', mime: 'image/jpeg', data: await toBase64(small), name: asset.name };
  // No canvas (or decode failed): send the original if the APIs accept it.
  if (RAW_OK.has(asset.mime) && blob.size <= RAW_MAX) return { type: 'image', mime: asset.mime, data: await toBase64(blob), name: asset.name };
  return null;
}

/* ------------------------------------------------------------------ */
/* Message building                                                    */
/* ------------------------------------------------------------------ */

function describe(asset: Asset): string {
  const bits = [`${asset.kind} asset id ${asset.id}`];
  if (asset.kind === 'image' && asset.width) bits.push(`${asset.width}×${asset.height}px`);
  if (asset.kind === 'model') {
    if (asset.bounds) bits.push(`size ${asset.bounds.max.map((v, i) => Math.round((v - asset.bounds!.min[i]) * 100) / 100).join('×')} m`);
    if (asset.animations?.length) bits.push(`animation clips: ${asset.animations.join(', ')}`);
  }
  return `- ${asset.name} (${bits.join(', ')})`;
}

export interface BuiltMessage {
  /** Text sent to the model (user text + asset list + document text). */
  text: string;
  /** Image parts for vision models. */
  images: ContentPart[];
  /** Notes for the user (images not sent, text cut). */
  notes: string[];
}

export async function buildAttachmentMessage(userText: string, attachments: readonly Attachment[], assets: readonly Asset[], rasterize?: Rasterize): Promise<BuiltMessage> {
  const notes: string[] = [];
  const images: ContentPart[] = [];
  const lines: string[] = [];
  const byId = new Map(assets.map((a) => [a.id, a]));
  const media = attachments.flatMap((a) => (a.kind === 'asset' && byId.has(a.assetId) ? [byId.get(a.assetId)!] : []));
  const missing = attachments.filter((a) => a.kind === 'asset' && !byId.has(a.assetId));
  if (missing.length) notes.push(`No longer in the library: ${missing.map((m) => m.name).join(', ')}.`);
  if (media.length) {
    lines.push('Attached from my Assets library (use these ids):', ...media.map(describe));
    let sent = 0;
    for (const asset of media.filter((a) => a.kind === 'image')) {
      if (sent >= MAX_VISION_IMAGES) {
        notes.push(`Only the first ${MAX_VISION_IMAGES} images are shown to the AI; the rest are listed by name.`);
        break;
      }
      const part = await visionPart(asset, rasterize);
      if (part) {
        images.push(part);
        sent++;
      } else notes.push(`“${asset.name}” could not be prepared as a picture; the AI only gets its name and size.`);
    }
  }
  let budget = MAX_ATTACHED_TEXT;
  for (const d of attachments) {
    if (d.kind !== 'document') continue;
    let text = d.text;
    let cut = d.truncated;
    if (text.length > budget) {
      text = text.slice(0, Math.max(0, budget));
      cut = true;
    }
    budget -= text.length;
    if (cut) notes.push(`“${d.name}” was too long; only the first ${text.length.toLocaleString()} characters were sent.`);
    if (!text) continue;
    lines.push('', `--- Document: ${d.name}${d.pages ? ` (${d.pages} pages)` : ''}${cut ? ' (cut)' : ''} ---`, text, `--- End of ${d.name} ---`);
  }
  return { text: lines.length ? `${userText}\n\n${lines.join('\n')}`.trim() : userText, images, notes };
}
