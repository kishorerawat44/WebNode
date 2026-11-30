import { describe, expect, it } from 'vitest';
import { DocumentError, MAX_DOC_CHARS, extractDocumentText, isDocumentFile, type DocumentLoaders, type PdfJsLike } from './documentText';
import { docx, pdf } from '../test/assetFixtures';

const file = (name: string, bytes: Uint8Array | string) => new File([bytes as BlobPart], name);

// Vite uses mammoth's browser build in the app; tests load it explicitly.
const loaders: DocumentLoaders = {
  // @ts-expect-error — the UMD browser bundle ships without type declarations
  mammoth: async () => (await import('mammoth/mammoth.browser.js')) as never,
  pdfjs: async () => (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfJsLike,
};

describe('document text extraction', () => {
  it('recognises document files', () => {
    expect(isDocumentFile('notes.MD')).toBe(true);
    expect(isDocumentFile('menu.pdf')).toBe(true);
    expect(isDocumentFile('photo.png')).toBe(false);
  });

  it('reads plain text, markdown and HTML (tags stripped)', async () => {
    expect((await extractDocumentText(file('a.txt', 'Hello\r\nWorld  \n\n\n\n\nEnd'))).text).toBe('Hello\nWorld\n\n\nEnd');
    expect((await extractDocumentText(file('a.md', '# Title\n- item'))).text).toBe('# Title\n- item');
    const html = await extractDocumentText(file('a.html', '<html><style>p{}</style><body><h1>Cafe</h1><p>Tea &amp; cake</p><script>x()</script></body></html>'));
    expect(html.text).toContain('Cafe');
    expect(html.text).toContain('Tea & cake');
    expect(html.text).not.toMatch(/x\(\)|p\{\}/);
  });

  it('cuts very long text', async () => {
    const r = await extractDocumentText(file('long.txt', 'a'.repeat(MAX_DOC_CHARS + 50)));
    expect(r.truncated).toBe(true);
    expect(r.text).toHaveLength(MAX_DOC_CHARS);
  });

  it('reads a real .docx with mammoth', async () => {
    const r = await extractDocumentText(file('about.docx', docx(['Bean There Cafe', 'Open 7am to 9pm'])), loaders);
    expect(r.text).toBe('Bean There Cafe\n\nOpen 7am to 9pm');
  });

  it('reads a real PDF with pdf.js', async () => {
    const r = await extractDocumentText(file('menu.pdf', pdf(['Hello Bakery', 'Croissant 120'])), loaders);
    expect(r.pages).toBe(1);
    expect(r.text).toContain('Hello Bakery');
    expect(r.text).toContain('Croissant 120');
  });

  it('rejects mislabelled, image-only and unsupported files clearly', async () => {
    await expect(extractDocumentText(file('x.pdf', 'not a pdf'), loaders)).rejects.toThrow(/not a valid PDF/);
    await expect(extractDocumentText(file('x.docx', 'not a zip'), loaders)).rejects.toThrow(/not a valid \.docx/);
    await expect(extractDocumentText(file('x.rtf', '{\\rtf1}'))).rejects.toThrow(DocumentError);
    const empty: PdfJsLike = { getDocument: () => ({ promise: Promise.resolve({ numPages: 1, getPage: async () => ({ getTextContent: async () => ({ items: [] }) }) }) }) };
    await expect(extractDocumentText(file('scan.pdf', pdf([])), { pdfjs: async () => empty })).rejects.toThrow(/scanned image/);
    const broken: DocumentLoaders = { mammoth: async () => ({ extractRawText: async () => Promise.reject(new Error('corrupt zip')) }) };
    await expect(extractDocumentText(file('bad.docx', docx(['x'])), broken)).rejects.toThrow(/Could not read “bad.docx”: corrupt zip/);
  });
});
