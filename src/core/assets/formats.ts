/**
 * Asset format detection and metadata — pure byte parsing (no DOM), so it
 * runs identically in the editor, in tests and in workers.
 *
 * Supported: PNG, JPEG, WebP, SVG (images); GLB and self-contained glTF
 * (models). The file extension must agree with the content signature.
 */
import type { AssetKind } from '../document/types';
import { gltfBounds, type GltfBoundsJson, type ModelBounds } from './modelBounds';

export type AssetFormat = 'png' | 'jpeg' | 'webp' | 'svg' | 'glb' | 'gltf';

export const FORMAT_INFO: Readonly<Record<AssetFormat, { kind: AssetKind; mime: string; label: string; extensions: string[] }>> = {
  png: { kind: 'image', mime: 'image/png', label: 'PNG', extensions: ['png'] },
  jpeg: { kind: 'image', mime: 'image/jpeg', label: 'JPEG', extensions: ['jpg', 'jpeg'] },
  webp: { kind: 'image', mime: 'image/webp', label: 'WebP', extensions: ['webp'] },
  svg: { kind: 'image', mime: 'image/svg+xml', label: 'SVG', extensions: ['svg'] },
  glb: { kind: 'model', mime: 'model/gltf-binary', label: 'GLB', extensions: ['glb'] },
  gltf: { kind: 'model', mime: 'model/gltf+json', label: 'glTF', extensions: ['gltf'] },
};

export const ACCEPT = Object.values(FORMAT_INFO)
  .flatMap((f) => f.extensions.map((e) => `.${e}`))
  .join(',');

/** Largest accepted file (bytes). */
export const MAX_ASSET_BYTES = 100 * 1024 * 1024;

export class AssetFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AssetFormatError';
  }
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

const textDecoder = new TextDecoder();

/** Detect the format from content (signature), independent of the name. */
export function sniffFormat(bytes: Uint8Array): AssetFormat | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && ascii(bytes, 1, 3) === 'PNG') return 'png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return 'webp';
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'glTF') return 'glb';
  const head = textDecoder.decode(bytes.subarray(0, Math.min(bytes.length, 4096))).replace(/^\uFEFF/, '').trimStart();
  if (head.startsWith('{') && /"asset"\s*:/.test(textDecoder.decode(bytes.subarray(0, Math.min(bytes.length, 1 << 20))))) return 'gltf';
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return 'svg';
  return null;
}

export function extensionOf(name: string): string {
  const m = /\.([A-Za-z0-9]+)$/.exec(name);
  return m ? m[1].toLowerCase() : '';
}

export interface ImageMeta {
  width?: number;
  height?: number;
}

export function pngSize(b: Uint8Array): ImageMeta {
  if (b.length < 24 || ascii(b, 12, 4) !== 'IHDR') return {};
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return { width: v.getUint32(16), height: v.getUint32(20) };
}

export function jpegSize(b: Uint8Array): ImageMeta {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    const marker = b[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = (b[i + 2] << 8) | b[i + 3];
    // SOF0..SOF15 except DHT(C4), JPG(C8), DAC(CC)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8] };
    }
    i += 2 + len;
  }
  return {};
}

export function webpSize(b: Uint8Array): ImageMeta {
  const chunk = ascii(b, 12, 4);
  if (chunk === 'VP8X' && b.length >= 30) {
    return { width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
  }
  if (chunk === 'VP8 ' && b.length >= 30) {
    return { width: (b[26] | (b[27] << 8)) & 0x3fff, height: (b[28] | (b[29] << 8)) & 0x3fff };
  }
  if (chunk === 'VP8L' && b.length >= 25) {
    const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  return {};
}

export function svgSize(text: string): ImageMeta {
  const tag = /<svg\b[^>]*>/i.exec(text)?.[0] ?? '';
  const attr = (name: string) => {
    const m = new RegExp(`\\s${name}\\s*=\\s*["']\\s*([\\d.]+)(px)?\\s*["']`, 'i').exec(tag);
    return m ? Number(m[1]) : undefined;
  };
  let width = attr('width');
  let height = attr('height');
  const vb = /\sviewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/i.exec(tag);
  if ((!width || !height) && vb) {
    width = width ?? Number(vb[1]);
    height = height ?? Number(vb[2]);
  }
  return { width: width ? Math.round(width) : undefined, height: height ? Math.round(height) : undefined };
}

export interface ModelMeta {
  animations: string[];
  nodeCount: number;
  bounds?: ModelBounds;
}

interface GltfJson {
  asset?: { version?: string };
  animations?: { name?: string }[];
  nodes?: unknown[];
  buffers?: { uri?: string }[];
  images?: { uri?: string }[];
}

function modelMeta(json: GltfJson): ModelMeta {
  if (!json.asset || typeof json.asset !== 'object') throw new AssetFormatError('Not a glTF file (missing "asset").');
  if (json.asset.version && !String(json.asset.version).startsWith('2')) {
    throw new AssetFormatError(`glTF ${json.asset.version} is not supported (glTF 2.0 only).`);
  }
  let bounds: ModelBounds | null;
  try {
    bounds = gltfBounds(json as GltfBoundsJson);
  } catch {
    bounds = null; // bounds are a convenience; never block an import
  }
  return {
    animations: (json.animations ?? []).map((a, i) => a?.name || `Animation ${i + 1}`),
    nodeCount: Array.isArray(json.nodes) ? json.nodes.length : 0,
    ...(bounds ? { bounds } : {}),
  };
}

export function glbMeta(b: Uint8Array): ModelMeta {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 20 || v.getUint32(4, true) !== 2) throw new AssetFormatError('Only GLB version 2 is supported.');
  const declared = v.getUint32(8, true);
  if (declared > b.length) throw new AssetFormatError('The GLB file is truncated.');
  const chunkLength = v.getUint32(12, true);
  if (v.getUint32(16, true) !== 0x4e4f534a) throw new AssetFormatError('The GLB file has no JSON chunk.');
  if (20 + chunkLength > b.length) throw new AssetFormatError('The GLB file is truncated.');
  let json: GltfJson;
  try {
    json = JSON.parse(textDecoder.decode(b.subarray(20, 20 + chunkLength))) as GltfJson;
  } catch {
    throw new AssetFormatError('The GLB JSON chunk is not valid JSON.');
  }
  const external = [...(json.buffers ?? []).slice(1), ...(json.images ?? [])].filter((x) => x?.uri && !x.uri.startsWith('data:'));
  if (external.length) throw new AssetFormatError('This GLB references external files; re-export it as a self-contained GLB.');
  return modelMeta(json);
}

export function gltfMeta(text: string): ModelMeta {
  let json: GltfJson;
  try {
    json = JSON.parse(text) as GltfJson;
  } catch {
    throw new AssetFormatError('The glTF file is not valid JSON.');
  }
  const external = [...(json.buffers ?? []), ...(json.images ?? [])].filter((x) => x?.uri && !x.uri.startsWith('data:'));
  if (external.length) {
    throw new AssetFormatError(
      `This glTF references ${external.length} external file(s) (${external.map((x) => x.uri).slice(0, 3).join(', ')}). Import a GLB or a glTF with embedded data instead.`,
    );
  }
  return modelMeta(json);
}

export interface InspectedAsset {
  format: AssetFormat;
  kind: AssetKind;
  mime: string;
  width?: number;
  height?: number;
  animations?: string[];
  nodeCount?: number;
  bounds?: ModelBounds;
}

/** Validate a file (name + bytes) and extract metadata. Throws AssetFormatError with a readable reason. */
export function inspectAsset(name: string, bytes: Uint8Array): InspectedAsset {
  if (bytes.length === 0) throw new AssetFormatError('The file is empty.');
  if (bytes.length > MAX_ASSET_BYTES) throw new AssetFormatError(`The file is larger than ${MAX_ASSET_BYTES / 1024 / 1024} MB.`);
  const ext = extensionOf(name);
  const byExt = (Object.keys(FORMAT_INFO) as AssetFormat[]).find((f) => FORMAT_INFO[f].extensions.includes(ext));
  if (!byExt) throw new AssetFormatError(`“.${ext || '?'}” files are not supported. Use PNG, JPG, WebP, SVG, GLB or glTF.`);
  const sniffed = sniffFormat(bytes);
  if (sniffed !== byExt) {
    throw new AssetFormatError(
      sniffed
        ? `The file is named .${ext} but contains ${FORMAT_INFO[sniffed].label} data.`
        : `The file does not contain valid ${FORMAT_INFO[byExt].label} data.`,
    );
  }
  const info = FORMAT_INFO[byExt];
  const base = { format: byExt, kind: info.kind, mime: info.mime };
  switch (byExt) {
    case 'png':
      return { ...base, ...pngSize(bytes) };
    case 'jpeg':
      return { ...base, ...jpegSize(bytes) };
    case 'webp':
      return { ...base, ...webpSize(bytes) };
    case 'svg':
      return { ...base, ...svgSize(textDecoder.decode(bytes)) };
    case 'glb':
      return { ...base, ...glbMeta(bytes) };
    case 'gltf':
      return { ...base, ...gltfMeta(textDecoder.decode(bytes)) };
  }
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
