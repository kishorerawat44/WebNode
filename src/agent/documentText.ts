/**
 * Plain text from documents attached in the Chat: .txt, .md, .csv, .json,
 * .html (tags stripped), .docx (mammoth) and .pdf (pdf.js). The two
 * libraries load lazily, only when such a file is attached.
 *
 * Limits: 20 MB per file, 60,000 characters of text per file (longer text
 * is cut and marked).
 */
export const MAX_DOC_BYTES = 20 * 1024 * 1024;
export const MAX_DOC_CHARS = 60_000;

export const DOCUMENT_EXTENSIONS = ['txt', 'md', 'markdown', 'csv', 'json', 'html', 'htm', 'docx', 'pdf'] as const;

export class DocumentError extends Error {}

export interface ExtractedText {
  text: string;
  truncated: boolean;
  /** PDF page count. */
  pages?: number;
}

/** pdf.js subset we use (lets tests inject the Node build). */
export interface PdfJsLike {
  getDocument(src: { data: Uint8Array; isEvalSupported?: boolean; useSystemFonts?: boolean }): {
    promise: Promise<{ numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<{ items: unknown[] }> }>; destroy?: () => Promise<void> }>;
  };
}

export interface DocumentLoaders {
  pdfjs?: () => Promise<PdfJsLike>;
  mammoth?: () => Promise<{ extractRawText(input: { arrayBuffer: ArrayBuffer }): Promise<{ value: string }> }>;
}

async function defaultPdfjs(): Promise<PdfJsLike> {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs as unknown as PdfJsLike;
}

async function defaultMammoth() {
  const m = await import('mammoth');
  return (m as unknown as { default?: typeof m }).default ?? m;
}

export function extensionOf(name: string): string {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i + 1).toLowerCase() : '';
}

export function isDocumentFile(name: string): boolean {
  return (DOCUMENT_EXTENSIONS as readonly string[]).includes(extensionOf(name));
}

function clean(text: string): ExtractedText {
  const t = text.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim();
  return t.length > MAX_DOC_CHARS ? { text: t.slice(0, MAX_DOC_CHARS), truncated: true } : { text: t, truncated: false };
}

function stripHtml(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'");
}

export async function extractDocumentText(file: Blob & { name: string }, loaders: DocumentLoaders = {}): Promise<ExtractedText> {
  if (file.size > MAX_DOC_BYTES) throw new DocumentError(`“${file.name}” is larger than ${MAX_DOC_BYTES / 1024 / 1024} MB.`);
  const ext = extensionOf(file.name);
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    switch (ext) {
      case 'txt':
      case 'md':
      case 'markdown':
      case 'csv':
      case 'json':
        return clean(new TextDecoder().decode(bytes));
      case 'html':
      case 'htm':
        return clean(stripHtml(new TextDecoder().decode(bytes)));
      case 'docx': {
        if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new DocumentError(`“${file.name}” is not a valid .docx file.`);
        const mammoth = await (loaders.mammoth ?? defaultMammoth)();
        const r = await mammoth.extractRawText({ arrayBuffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer });
        return clean(r.value);
      }
      case 'pdf': {
        if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') throw new DocumentError(`“${file.name}” is not a valid PDF.`);
        const pdfjs = await (loaders.pdfjs ?? defaultPdfjs)();
        const pdf = await pdfjs.getDocument({ data: bytes, isEvalSupported: false, useSystemFonts: false }).promise;
        const pages: string[] = [];
        let length = 0;
        for (let n = 1; n <= pdf.numPages && length <= MAX_DOC_CHARS; n++) {
          const content = await (await pdf.getPage(n)).getTextContent();
          let line = '';
          const out: string[] = [];
          for (const item of content.items as { str?: string; hasEOL?: boolean }[]) {
            if (typeof item.str !== 'string') continue;
            line += item.str;
            if (item.hasEOL) {
              out.push(line);
              line = '';
            } else if (item.str && !line.endsWith(' ')) line += ' ';
          }
          if (line.trim()) out.push(line);
          const text = out.map((l) => l.trim()).join('\n');
          pages.push(text);
          length += text.length;
        }
        await pdf.destroy?.();
        const joined = pages.join('\n\n');
        if (!joined.trim()) throw new DocumentError(`“${file.name}” has no selectable text (it may be a scanned image).`);
        return { ...clean(joined), pages: pdf.numPages };
      }
      default:
        throw new DocumentError(`“.${ext || '?'}” documents are not supported. Use .txt, .md, .docx or .pdf.`);
    }
  } catch (error) {
    if (error instanceof DocumentError) throw error;
    throw new DocumentError(`Could not read “${file.name}”: ${(error as Error).message}`, { cause: error });
  }
}
