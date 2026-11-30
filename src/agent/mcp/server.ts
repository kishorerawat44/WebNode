/**
 * NODEWEB MCP server core — JSON-RPC 2.0 message handling for the Model
 * Context Protocol (tools capability). Transport-agnostic and synchronous:
 * stdio (main.ts) and Streamable HTTP (http.ts) feed it parsed messages.
 *
 * Hand-rolled on purpose: the server needs initialize / ping / tools/list /
 * tools/call only, and the official SDK would add ~15 runtime dependencies
 * (express, hono, zod, ajv, …) to a desktop app (docs/MCP_AND_CHAT.md).
 */
import type { ProjectDocument } from '../../core/document/types';
import { AGENT_TOOLS, findTool, runTool } from '../tools';

export const SUPPORTED_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const;
export const LATEST_PROTOCOL_VERSION = SUPPORTED_PROTOCOL_VERSIONS[0];

export interface ProjectStore {
  /** Read the current project (fresh from disk each call). Throws a readable error. */
  load(): ProjectDocument;
  save(doc: ProjectDocument): void;
  /** Where the project lives, for messages. */
  readonly location: string;
}

export interface McpServerOptions {
  readOnly?: boolean;
  version?: string;
  log?: (msg: string) => void;
}

type Id = string | number | null;
interface Req {
  jsonrpc: '2.0';
  id?: Id;
  method: string;
  params?: Record<string, unknown>;
}

export const ERR = { parse: -32700, invalidRequest: -32600, methodNotFound: -32601, invalidParams: -32602, internal: -32603 } as const;

export function rpcError(id: Id, code: number, message: string) {
  return { jsonrpc: '2.0' as const, id, error: { code, message } };
}

function rpcResult(id: Id, result: unknown) {
  return { jsonrpc: '2.0' as const, id, result };
}

export type RpcResponse = ReturnType<typeof rpcError> | ReturnType<typeof rpcResult>;

export class McpServer {
  private protocol: string = LATEST_PROTOCOL_VERSION;
  private readonly store: ProjectStore;
  private readonly opts: McpServerOptions;

  constructor(store: ProjectStore, opts: McpServerOptions = {}) {
    this.store = store;
    this.opts = opts;
  }

  /** Handle one parsed message (or batch). Returns null for notifications. */
  handle(message: unknown): RpcResponse | RpcResponse[] | null {
    if (Array.isArray(message)) {
      if (!message.length) return rpcError(null, ERR.invalidRequest, 'Empty batch');
      const out = message.map((m) => this.handleOne(m)).filter((r): r is RpcResponse => r !== null);
      return out.length ? out : null;
    }
    return this.handleOne(message);
  }

  /** Parse and handle a raw JSON text. */
  handleText(text: string): RpcResponse | RpcResponse[] | null {
    let message: unknown;
    try {
      message = JSON.parse(text);
    } catch {
      return rpcError(null, ERR.parse, 'Parse error: invalid JSON');
    }
    return this.handle(message);
  }

  private tools() {
    return AGENT_TOOLS.filter((t) => !this.opts.readOnly || t.readOnly);
  }

  private handleOne(raw: unknown): RpcResponse | null {
    const m = raw as Partial<Req> | null;
    const hasId = !!m && typeof m === 'object' && 'id' in m;
    const id: Id = hasId && (typeof m!.id === 'string' || typeof m!.id === 'number') ? m!.id! : null;
    if (!m || typeof m !== 'object' || m.jsonrpc !== '2.0' || typeof m.method !== 'string') {
      // Responses from the client (we never send requests) are ignored.
      if (m && typeof m === 'object' && m.jsonrpc === '2.0' && ('result' in m || 'error' in m)) return null;
      return rpcError(id, ERR.invalidRequest, 'Invalid Request');
    }
    if (!hasId) {
      // Notifications: initialized, cancelled, … — nothing to answer.
      return null;
    }
    const params = (m.params && typeof m.params === 'object' ? m.params : {}) as Record<string, unknown>;
    try {
      switch (m.method) {
        case 'initialize':
          return rpcResult(id, this.initialize(params));
        case 'ping':
          return rpcResult(id, {});
        case 'tools/list':
          return rpcResult(id, { tools: this.tools().map((t) => this.describe(t)) });
        case 'tools/call':
          return this.call(id, params);
        default:
          return rpcError(id, ERR.methodNotFound, `Method not found: ${m.method}`);
      }
    } catch (error) {
      this.opts.log?.(`internal error in ${m.method}: ${(error as Error).stack ?? error}`);
      return rpcError(id, ERR.internal, `Internal error: ${(error as Error).message}`);
    }
  }

  private initialize(params: Record<string, unknown>) {
    const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
    this.protocol = (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested) ? requested : LATEST_PROTOCOL_VERSION;
    const client = (params.clientInfo as { name?: string } | undefined)?.name;
    this.opts.log?.(`initialize from ${client ?? 'unknown client'} (protocol ${this.protocol})`);
    return {
      protocolVersion: this.protocol,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'nodeweb', title: 'NODEWEB', version: this.opts.version ?? '0.1.0' },
      instructions: [
        `Edits the NODEWEB project at ${this.store.location}.`,
        'Call get_project_overview first. Use only ids returned by the tools. Rotations are in degrees; colours are #rrggbb.',
        'Every write is validated and saved to the project file immediately. If the NODEWEB app has this project open, reopen it there to see the changes (saving in the app overwrites the file).',
        this.opts.readOnly ? 'This server is read-only.' : '',
      ]
        .filter(Boolean)
        .join(' '),
    };
  }

  private describe(t: (typeof AGENT_TOOLS)[number]) {
    return {
      name: t.name,
      title: t.title,
      description: t.description,
      inputSchema: t.inputSchema,
      annotations: { title: t.title, readOnlyHint: t.readOnly, destructiveHint: !!t.destructive, idempotentHint: t.readOnly, openWorldHint: false },
    };
  }

  private call(id: Id, params: Record<string, unknown>): RpcResponse {
    const name = params.name;
    if (typeof name !== 'string') return rpcError(id, ERR.invalidParams, 'tools/call needs a tool name');
    const tool = findTool(name);
    if (!tool || (this.opts.readOnly && !tool.readOnly)) return rpcError(id, ERR.invalidParams, `Unknown tool: ${name}`);
    const args = params.arguments ?? {};
    const toolResult = (ok: boolean, result: Record<string, unknown>) => ({
      content: [{ type: 'text', text: JSON.stringify(result) }],
      ...(this.protocol >= '2025-06-18' ? { structuredContent: result } : {}),
      isError: !ok,
    });
    let doc: ProjectDocument;
    try {
      doc = this.store.load();
    } catch (error) {
      return rpcResult(id, toolResult(false, { error: `Cannot open the project: ${(error as Error).message}` }));
    }
    const out = runTool(doc, name, args);
    if (out.ok && out.changed) {
      try {
        this.store.save(out.doc);
      } catch (error) {
        return rpcResult(id, toolResult(false, { error: `The change was valid but saving failed: ${(error as Error).message}` }));
      }
    }
    this.opts.log?.(`${name}: ${out.ok ? 'ok' : 'error'} — ${out.summary}`);
    return rpcResult(id, toolResult(out.ok, out.result));
  }
}
