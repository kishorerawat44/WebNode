import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createEmptyProject } from '../../core/document/factory';
import { deserializeDocument, serializeDocument } from '../../core/document/serialize';
import type { ProjectDocument } from '../../core/document/types';
import { AGENT_TOOLS } from '../tools';
import { LATEST_PROTOCOL_VERSION, McpServer, type ProjectStore } from './server';
import { createFileStore } from './projectFile';
import { createHttpTransport } from './http';

function memoryStore(doc = createEmptyProject('MCP', 1)) {
  let text = serializeDocument(doc);
  let saves = 0;
  const store: ProjectStore & { saves: () => number; doc: () => ProjectDocument } = {
    location: 'memory://mcp.nodeweb.json',
    load: () => deserializeDocument(text),
    save: (d) => {
      text = serializeDocument(d);
      saves++;
    },
    saves: () => saves,
    doc: () => deserializeDocument(text),
  };
  return store;
}

const req = (id: number, method: string, params?: unknown) => ({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) });
type Res = { id: unknown; result?: Record<string, unknown> & { content?: { text: string }[]; isError?: boolean }; error?: { code: number; message: string } };
const one = (s: McpServer, m: unknown) => s.handle(m) as Res;

describe('MCP server protocol', () => {
  it('negotiates the protocol version and advertises tools', () => {
    const s = new McpServer(memoryStore());
    const init = one(s, req(1, 'initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } }));
    expect(init.result).toMatchObject({ protocolVersion: '2025-03-26', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'nodeweb' } });
    const unknown = one(new McpServer(memoryStore()), req(1, 'initialize', { protocolVersion: '1999-01-01' }));
    expect(unknown.result?.protocolVersion).toBe(LATEST_PROTOCOL_VERSION);
    expect(s.handle({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
    expect(one(s, req(2, 'ping')).result).toEqual({});
    const list = one(s, req(3, 'tools/list')).result as { tools: { name: string; inputSchema: unknown; annotations: { readOnlyHint: boolean } }[] };
    expect(list.tools.map((t) => t.name)).toEqual(AGENT_TOOLS.map((t) => t.name));
    expect(list.tools.find((t) => t.name === 'list_scene_objects')?.annotations.readOnlyHint).toBe(true);
  });

  it('runs tools, saves valid writes and reports tool errors as isError', () => {
    const store = memoryStore();
    const s = new McpServer(store);
    one(s, req(1, 'initialize', { protocolVersion: '2025-06-18' }));
    const add = one(s, req(2, 'tools/call', { name: 'add_scene_object', arguments: { kind: 'mesh', geometry: 'torus', name: 'Ring' } }));
    expect(add.result?.isError).toBe(false);
    expect(add.result?.structuredContent).toMatchObject({ message: 'Added mesh “Ring”.' });
    expect(JSON.parse(add.result!.content![0].text).id).toMatch(/^obj_/);
    expect(store.saves()).toBe(1);
    expect(store.doc().scene.objects.map((o) => o.name)).toEqual(['Ring']);

    const bad = one(s, req(3, 'tools/call', { name: 'update_scene_object', arguments: { id: 'ghost', visible: false } }));
    expect(bad.result?.isError).toBe(true);
    expect(bad.result!.content![0].text).toMatch(/No scene object/);
    const read = one(s, req(4, 'tools/call', { name: 'list_scene_objects' }));
    expect(read.result?.isError).toBe(false);
    expect(store.saves()).toBe(1); // failed and read-only calls never write
  });

  it('omits structuredContent for older protocol versions', () => {
    const s = new McpServer(memoryStore());
    one(s, req(1, 'initialize', { protocolVersion: '2025-03-26' }));
    const r = one(s, req(2, 'tools/call', { name: 'get_project_overview', arguments: {} }));
    expect(r.result).not.toHaveProperty('structuredContent');
  });

  it('returns JSON-RPC errors for bad requests, unknown methods and unknown tools', () => {
    const s = new McpServer(memoryStore());
    expect((s.handleText('{nope') as Res).error?.code).toBe(-32700);
    expect(one(s, { id: 1, method: 'ping' }).error?.code).toBe(-32600);
    expect(one(s, req(2, 'resources/list')).error?.code).toBe(-32601);
    expect(one(s, req(3, 'tools/call', { name: 'rm_rf' })).error?.code).toBe(-32602);
    const batch = s.handle([req(4, 'ping'), { jsonrpc: '2.0', method: 'notifications/cancelled' }, req(5, 'ping')]) as Res[];
    expect(batch.map((r) => r.id)).toEqual([4, 5]);
  });

  it('hides write tools in read-only mode', () => {
    const store = memoryStore();
    const s = new McpServer(store, { readOnly: true });
    const tools = (one(s, req(1, 'tools/list')).result as { tools: { name: string }[] }).tools.map((t) => t.name);
    expect(tools).toContain('get_project_overview');
    expect(tools).not.toContain('add_scene_object');
    expect(one(s, req(2, 'tools/call', { name: 'add_scene_object', arguments: { kind: 'mesh' } })).error?.code).toBe(-32602);
    expect(store.saves()).toBe(0);
  });

  it('reports an unreadable project as a tool error', () => {
    const s = new McpServer({ location: 'x', load: () => { throw new Error('gone'); }, save: () => {} });
    const r = one(s, req(1, 'tools/call', { name: 'get_project_overview', arguments: {} }));
    expect(r.result?.isError).toBe(true);
    expect(r.result!.content![0].text).toMatch(/Cannot open the project: gone/);
  });
});

describe('MCP project file store', () => {
  let dir = '';
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

  it('creates, reads and atomically writes the same file the app saves', () => {
    dir = mkdtempSync(join(tmpdir(), 'nodeweb-mcp-'));
    const file = join(dir, 'My Site.nodeweb.json');
    expect(() => createFileStore(file).load()).toThrow(/does not exist/);
    const store = createFileStore(file, { create: true });
    expect(store.load().meta.name).toBe('My Site');
    const s = new McpServer(store);
    one(s, req(1, 'tools/call', { name: 'add_page', arguments: { name: 'Work' } }));
    const saved = deserializeDocument(readFileSync(file, 'utf8'));
    expect(saved.website.pages.map((p) => p.slug)).toContain('work');
    expect(() => createFileStore(join(dir, 'notes.txt'))).toThrow(/\.json/);
    writeFileSync(file, '{"name": "package.json of something else"}');
    const r = one(s, req(2, 'tools/call', { name: 'add_page', arguments: { name: 'Oops' } }));
    expect(r.result?.isError).toBe(true);
    expect(r.result!.content![0].text).toMatch(/not a NODEWEB project/);
    expect(readFileSync(file, 'utf8')).toBe('{"name": "package.json of something else"}');
    writeFileSync(file, '{oops');
    expect(one(s, req(3, 'tools/call', { name: 'get_project_overview', arguments: {} })).result?.isError).toBe(true);
  });
});

describe('MCP Streamable HTTP transport', () => {
  let http: Server | null = null;
  afterEach(() => new Promise<void>((done) => (http ? http.close(() => done()) : done())));

  async function start() {
    http = createHttpTransport(new McpServer(memoryStore()));
    await new Promise<void>((done) => http!.listen(0, '127.0.0.1', done));
    return `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  }

  it('answers JSON-RPC over POST /mcp and rejects foreign origins', async () => {
    const base = await start();
    const post = (body: unknown, headers: Record<string, string> = {}) =>
      fetch(`${base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers }, body: JSON.stringify(body) });
    const init = await post(req(1, 'initialize', { protocolVersion: '2025-11-25' }));
    expect(init.status).toBe(200);
    expect(((await init.json()) as Res).result?.protocolVersion).toBe('2025-11-25');
    expect((await post({ jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202);
    const call = (await (await post(req(2, 'tools/call', { name: 'add_scene_object', arguments: { kind: 'light' } }))).json()) as Res;
    expect(call.result?.isError).toBe(false);
    expect((await post(req(3, 'ping'), { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await post(req(4, 'ping'), { Origin: 'http://localhost:5173' })).status).toBe(200);
    expect((await fetch(`${base}/mcp`)).status).toBe(405);
  });
});
