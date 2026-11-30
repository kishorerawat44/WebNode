/**
 * Standalone AI Lab demo (not part of NODEWEB). Zero dependencies: node:http
 * serves one static page and one JSON endpoint.
 *
 *   pnpm ui                       # mock provider, http://0.0.0.0:5180
 *   PORT=8080 AI_PROVIDER=ollama OLLAMA_MODEL=qwen2.5 pnpm ui
 *
 * POST /api/generate {"prompt": "…"} → generateGraph result (JSON).
 * GET  /api/info                     → provider label, examples, limits.
 * The provider is chosen on the server from env vars; API keys never reach
 * the browser.
 */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_LIMITS, EXAMPLES, MAX_PROMPT_LENGTH, createProviderFromEnv, generateGraph, getDefaultCatalog } from '../src/index.ts';

const here = dirname(fileURLToPath(import.meta.url));
const page = readFileSync(join(here, 'index.html'));
const provider = createProviderFromEnv();
const catalog = getDefaultCatalog();
const MAX_BODY = 16 * 1024;

function send(res: ServerResponse, status: number, body: unknown, type = 'application/json; charset=utf-8'): void {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'",
  });
  res.end(typeof body === 'string' || body instanceof Buffer ? body : JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('body too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

let busy = 0;
const server = createServer((req, res) => {
  void (async () => {
    const url = new URL(req.url ?? '/', 'http://local');
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) return send(res, 200, page, 'text/html; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/api/info') {
      return send(res, 200, {
        provider: provider.label,
        providerId: provider.id,
        catalogSize: catalog.entries.length,
        maxPromptLength: MAX_PROMPT_LENGTH,
        limits: DEFAULT_LIMITS,
        examples: EXAMPLES.map((e) => ({ id: e.id, title: e.title, prompt: e.prompt })),
      });
    }
    if (req.method === 'POST' && url.pathname === '/api/generate') {
      if (busy >= 2) return send(res, 429, { error: 'Busy — try again in a moment.' });
      let prompt: unknown;
      try {
        prompt = (JSON.parse(await readBody(req)) as { prompt?: unknown }).prompt;
      } catch {
        return send(res, 400, { error: 'Send JSON: {"prompt": "…"} (max 16 KB).' });
      }
      if (typeof prompt !== 'string') return send(res, 400, { error: '"prompt" must be a string.' });
      busy++;
      const started = Date.now();
      try {
        const result = await generateGraph({ prompt, catalog, provider, signal: AbortSignal.timeout(180_000) });
        return send(res, 200, { ...result, ms: Date.now() - started });
      } catch (err) {
        return send(res, 500, { error: (err as Error).message });
      } finally {
        busy--;
      }
    }
    send(res, 404, { error: 'Not found' });
  })().catch((err: unknown) => {
    if (!res.headersSent) send(res, 500, { error: String(err) });
  });
});

const port = Number(process.env.PORT ?? 5180);
const host = process.env.HOST ?? '0.0.0.0';
server.listen(port, host, () => {
  console.info(`AI Lab demo on http://${host}:${port} — provider: ${provider.label}`);
});
