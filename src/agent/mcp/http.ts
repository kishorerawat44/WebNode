/**
 * Minimal MCP Streamable HTTP transport (POST → JSON response, no SSE
 * stream, no sessions). Binds to 127.0.0.1 by default and rejects
 * cross-origin browser requests (DNS-rebinding protection required by the
 * MCP spec).
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { McpServer } from './server';
import { ERR, rpcError } from './server';

const MAX_BODY = 4 * 1024 * 1024;
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolveBody, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('Request body too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function createHttpTransport(mcp: McpServer, options: { path?: string; allowOrigins?: string[] } = {}): Server {
  const path = options.path ?? '/mcp';
  const allowed = new Set(options.allowOrigins ?? []);
  return createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const origin = req.headers.origin;
    if (origin && !LOCAL_ORIGIN.test(origin) && !allowed.has(origin)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' }).end('Forbidden origin');
      return;
    }
    if (url.pathname !== path) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end(`NODEWEB MCP server: POST JSON-RPC to ${path}`);
      return;
    }
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'POST', 'Content-Type': 'text/plain' }).end('This server answers POST requests only (no SSE stream).');
      return;
    }
    readBody(req).then(
      (body) => {
        const reply = mcp.handleText(body);
        if (reply === null) {
          res.writeHead(202).end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(reply));
      },
      (error: Error) => {
        res.writeHead(413, { 'Content-Type': 'application/json' }).end(JSON.stringify(rpcError(null, ERR.invalidRequest, error.message)));
      },
    );
  });
}
