/**
 * Minimal ZIP writer (PKWARE APPNOTE 6.3, no ZIP64): stored entries for
 * already-compressed data, raw DEFLATE (CompressionStream) for text when
 * the platform supports it. UTF-8 names (flag bit 11).
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipInput {
  path: string;
  data: Uint8Array | string;
  /** Try DEFLATE (default: true for strings). */
  compress?: boolean;
}

async function pump(stream: CompressionStream | DecompressionStream, data: Uint8Array): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  void writer.write(data as BufferSource).catch(() => undefined);
  void writer.close().catch(() => undefined);
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

async function deflateRaw(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    return await pump(new CompressionStream('deflate-raw'), data);
  } catch {
    return null;
  }
}

function dosDateTime(d: Date): { time: number; date: number } {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

export function safeZipPath(path: string): string {
  const parts = path.replace(/\\/g, '/').split('/').filter((p) => p && p !== '.' && p !== '..');
  if (!parts.length) throw new Error(`Invalid file path “${path}”.`);
  return parts.join('/');
}

export async function createZip(entries: readonly ZipInput[], now = new Date()): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const { time, date } = dosDateTime(now);
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  const seen = new Set<string>();
  for (const e of entries) {
    const name = enc.encode(safeZipPath(e.path));
    const key = safeZipPath(e.path);
    if (seen.has(key)) throw new Error(`Duplicate file “${key}” in archive.`);
    seen.add(key);
    const raw = typeof e.data === 'string' ? enc.encode(e.data) : e.data;
    const crc = crc32(raw);
    let body = raw;
    let method = 0;
    if (e.compress ?? typeof e.data === 'string') {
      const d = await deflateRaw(raw);
      if (d && d.length < raw.length) {
        body = d;
        method = 8;
      }
    }
    if (body.length > 0xfffffffe || offset > 0xfffffffe) throw new Error('Archive too large (ZIP64 is not supported).');
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, method, true);
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, body.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, body.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    locals.push(local, body);
    centrals.push(central);
    offset += local.length + body.length;
  }
  const cdSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, centrals.length, true);
  ev.setUint16(10, centrals.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + cdSize + 22);
  let p = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}

export interface ReadZipLimits {
  /** Maximum number of entries (default 20 000). */
  maxEntries?: number;
  /** Maximum total uncompressed size in bytes (default 1 GiB). */
  maxTotalBytes?: number;
}

/**
 * Read entry names + stored/deflated payloads (tests and project-package
 * import). Declared sizes are checked against the limits before inflating,
 * and every inflated entry must match its declared size, so a crafted
 * archive cannot claim small sizes and expand without bound unnoticed.
 */
export async function readZip(bytes: Uint8Array, limits: ReadZipLimits = {}): Promise<Map<string, Uint8Array>> {
  const maxEntries = limits.maxEntries ?? 20_000;
  const maxTotal = limits.maxTotalBytes ?? 1024 * 1024 * 1024;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0; i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Not a ZIP archive.');
  const count = v.getUint16(eocd + 10, true);
  if (count > maxEntries) throw new Error(`The archive has too many entries (${count}).`);
  let p = v.getUint32(eocd + 16, true);
  let total = 0;
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    const method = v.getUint16(p + 10, true);
    const csize = v.getUint32(p + 20, true);
    const usize = v.getUint32(p + 24, true);
    total += usize;
    if (total > maxTotal) throw new Error('The archive is too large to import.');
    const nlen = v.getUint16(p + 28, true);
    const elen = v.getUint16(p + 30, true);
    const clen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nlen));
    const lnlen = v.getUint16(local + 26, true);
    const lelen = v.getUint16(local + 28, true);
    const data = bytes.subarray(local + 30 + lnlen + lelen, local + 30 + lnlen + lelen + csize);
    let entry: Uint8Array;
    if (method === 0) entry = data.slice();
    else if (method === 8) entry = await pump(new DecompressionStream('deflate-raw'), data);
    else throw new Error(`Unsupported compression method ${method}.`);
    if (entry.length !== usize) throw new Error(`Damaged archive entry “${name}”.`);
    out.set(name, entry);
    p += 46 + nlen + elen + clen;
  }
  return out;
}
