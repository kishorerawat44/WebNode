/**
 * Tool-calling chat transport for the NODEWEB chat bot.
 *
 * The AI Lab provider contract (`ai-lab/src/providers`) is text/JSON only,
 * so the chat bot uses this client. Two wire protocols cover every service
 * in the catalog (src/ai/providers.ts):
 *  - OpenAI-compatible `POST {base}/chat/completions` with `tools`
 *    (OpenAI, Gemini, OpenRouter, Groq, Mistral, DeepSeek, xAI, Ollama,
 *    LM Studio, llama.cpp, vLLM, Azure, …)
 *  - Anthropic Messages `POST {base}/messages` with `tools`
 * Settings are the shared `nodeweb.ai.settings` (src/ai/aiSettings.ts).
 */
import { resolveConnection, type Connection, type ConnectionSettings, type ProviderKind } from '../ai/providers';
import type { JsonSchema } from './schema';

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

/** User message parts: text and (for vision models) base64 images. */
export type ContentPart = { type: 'text'; text: string } | { type: 'image'; mime: string; data: string; name?: string };

export type ChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string | ContentPart[] }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

/** Plain text of a message content (images become “[image: name]”). */
export function messageText(content: string | ContentPart[] | null): string {
  if (content === null) return '';
  if (typeof content === 'string') return content;
  return content.map((p) => (p.type === 'text' ? p.text : `[image: ${p.name ?? 'attached image'}]`)).join('\n');
}

export function hasImages(messages: readonly ChatMessage[]): boolean {
  return messages.some((m) => m.role === 'user' && typeof m.content !== 'string' && m.content.some((p) => p.type === 'image'));
}

/** Replace image parts with a text note (for models without vision, and for older history). */
export function withoutImages(messages: readonly ChatMessage[]): ChatMessage[] {
  return messages.map((m) => (m.role === 'user' && typeof m.content !== 'string' ? { role: 'user', content: messageText(m.content) } : m));
}

/** OpenAI wire format: image parts become `image_url` data URLs. */
export function toOpenAIMessages(messages: readonly ChatMessage[]): unknown[] {
  return messages.map((m) => {
    if (m.role !== 'user' || typeof m.content === 'string') return m;
    return {
      role: 'user',
      content: m.content.map((p) => (p.type === 'text' ? { type: 'text', text: p.text } : { type: 'image_url', image_url: { url: `data:${p.mime};base64,${p.data}` } })),
    };
  });
}

export interface ToolSpec {
  name: string;
  description: string;
  parameters: JsonSchema;
}

export interface ChatReply {
  content: string;
  toolCalls: ToolCall[];
  model: string;
}

export interface ChatClient {
  readonly label: string;
  chat(messages: readonly ChatMessage[], tools: readonly ToolSpec[], signal?: AbortSignal): Promise<ChatReply>;
}

export class ChatError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number, options?: { cause?: unknown }) {
    super(message, options);
    this.status = status;
  }
}

/** Settings accepted by the factories (older settings have no preset id). */
export type ClientSettings = Omit<ConnectionSettings, 'preset'> & { preset?: string; rememberKey?: boolean; keys?: Record<string, string> };

const ANTHROPIC_VERSION = '2023-06-01';

/** `/chat/completions` URL for a base URL (Ollama gets `/v1`). */
export function chatEndpoint(provider: ProviderKind, baseUrl: string): string {
  let base = baseUrl.trim().replace(/\/+$/, '');
  if (provider === 'ollama' && !/\/v1$/.test(base)) base += '/v1';
  return `${base}/chat/completions`;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function authHeaders(c: Pick<Connection, 'protocol' | 'apiKey' | 'authHeader' | 'baseUrl'>): Record<string, string> {
  const h: Record<string, string> = {};
  if (c.protocol === 'anthropic') {
    if (c.apiKey) h['x-api-key'] = c.apiKey;
    h['anthropic-version'] = ANTHROPIC_VERSION;
    // Required by Anthropic for requests from a browser/webview.
    h['anthropic-dangerous-direct-browser-access'] = 'true';
    return h;
  }
  if (c.apiKey) {
    if (c.authHeader === 'api-key') h['api-key'] = c.apiKey;
    else h.Authorization = `Bearer ${c.apiKey}`;
  }
  if (/openrouter\.ai$/i.test(hostOf(c.baseUrl))) h['X-Title'] = 'NODEWEB';
  return h;
}

interface RequestOptions {
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs: number;
  fetchImpl: typeof fetch;
}

/** Fetch JSON with timeout, abort and readable errors (keys never appear in messages). */
async function requestJson<T>(o: RequestOptions): Promise<T> {
  const host = hostOf(o.url);
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  o.signal?.addEventListener('abort', onAbort);
  const timer = setTimeout(() => ctrl.abort(), o.timeoutMs);
  let res: Response;
  try {
    res = await o.fetchImpl(o.url, {
      method: o.method,
      headers: o.body === undefined ? o.headers : { 'Content-Type': 'application/json', ...o.headers },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
      signal: ctrl.signal,
    });
  } catch (error) {
    if (o.signal?.aborted) throw new ChatError('Stopped.', undefined, { cause: error });
    if (ctrl.signal.aborted) throw new ChatError('The model took too long to answer.', undefined, { cause: error });
    throw new ChatError(
      `Cannot reach ${host}: ${(error as Error).message}. Is the server running, and does it allow this app (CORS; desktop security policy)?`,
      undefined,
      { cause: error },
    );
  } finally {
    clearTimeout(timer);
    o.signal?.removeEventListener('abort', onAbort);
  }
  const text = await res.text();
  if (!res.ok) {
    let detail = text.slice(0, 400);
    try {
      const j = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
      detail = typeof j.error === 'string' ? j.error : (j.error?.message ?? j.message ?? detail);
    } catch {
      // keep raw text
    }
    const toolHint = /tool|function/i.test(detail) ? ' This model may not support tool calling — pick one that does (e.g. Qwen 2.5/3, Llama 3.1+, Mistral, GPT-4o-mini).' : '';
    const authHint = res.status === 401 || res.status === 403 ? ' Check the API key.' : '';
    const modelHint = res.status === 404 && /model/i.test(detail) ? ' Check the model name (use “Load models”).' : '';
    throw new ChatError(`${host} answered ${res.status}: ${detail}${authHint}${modelHint}${toolHint}`, res.status);
  }
  try {
    return JSON.parse(text) as T;
  } catch (error) {
    throw new ChatError(`${host} returned something that is not JSON.`, res.status, { cause: error });
  }
}

const defaultFetch: typeof fetch = (...a) => fetch(...a);

/* ------------------------------------------------------------------ */
/* OpenAI-compatible                                                   */
/* ------------------------------------------------------------------ */

function normalizeCalls(raw: unknown): ToolCall[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((c, i): ToolCall[] => {
    const fn = (c as { function?: { name?: unknown; arguments?: unknown } })?.function;
    if (!fn || typeof fn.name !== 'string') return [];
    const args = typeof fn.arguments === 'string' ? fn.arguments : JSON.stringify(fn.arguments ?? {});
    const id = typeof (c as { id?: unknown }).id === 'string' && (c as { id: string }).id ? (c as { id: string }).id : `call_${Date.now()}_${i}`;
    return [{ id, type: 'function', function: { name: fn.name, arguments: args } }];
  });
}

export interface OpenAIChatOptions {
  provider: ProviderKind;
  baseUrl: string;
  model: string;
  apiKey?: string;
  authHeader?: 'bearer' | 'api-key';
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export function createOpenAIChatClient(o: OpenAIChatOptions): ChatClient {
  const url = chatEndpoint(o.provider, o.baseUrl);
  const headers = authHeaders({ protocol: 'openai', apiKey: o.apiKey, authHeader: o.authHeader ?? 'bearer', baseUrl: o.baseUrl });
  return {
    label: `${o.model} @ ${hostOf(url)}`,
    async chat(messages, tools, signal) {
      const data = await requestJson<{ model?: string; choices?: { message?: { content?: unknown; tool_calls?: unknown } }[] }>({
        url,
        method: 'POST',
        headers,
        body: {
          model: o.model,
          messages: toOpenAIMessages(messages),
          temperature: 0.2,
          stream: false,
          ...(tools.length ? { tools: tools.map((t) => ({ type: 'function', function: t })), tool_choice: 'auto' } : {}),
        },
        signal,
        timeoutMs: o.timeoutMs ?? 180_000,
        fetchImpl: o.fetchImpl ?? defaultFetch,
      });
      const msg = data.choices?.[0]?.message;
      if (!msg) throw new ChatError(`${hostOf(url)} returned no message.`);
      return { content: typeof msg.content === 'string' ? msg.content : '', toolCalls: normalizeCalls(msg.tool_calls), model: data.model ?? o.model };
    },
  };
}

/* ------------------------------------------------------------------ */
/* Anthropic Messages API                                              */
/* ------------------------------------------------------------------ */

type AnthropicBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } }
  | { type: 'tool_use'; id: string; name: string; input: unknown }
  | { type: 'tool_result'; tool_use_id: string; content: string };

/** Convert OpenAI-style messages to Anthropic's system + alternating turns. */
export function toAnthropicMessages(messages: readonly ChatMessage[]): { system: string; messages: { role: 'user' | 'assistant'; content: AnthropicBlock[] }[] } {
  const system: string[] = [];
  const out: { role: 'user' | 'assistant'; content: AnthropicBlock[] }[] = [];
  const push = (role: 'user' | 'assistant', blocks: AnthropicBlock[]) => {
    if (!blocks.length) return;
    const last = out[out.length - 1];
    if (last && last.role === role) last.content.push(...blocks);
    else out.push({ role, content: blocks });
  };
  for (const m of messages) {
    if (m.role === 'system') system.push(m.content);
    else if (m.role === 'user') {
      if (typeof m.content === 'string') push('user', m.content.trim() ? [{ type: 'text', text: m.content }] : []);
      else
        push(
          'user',
          m.content.flatMap((p): AnthropicBlock[] =>
            p.type === 'text' ? (p.text.trim() ? [{ type: 'text', text: p.text }] : []) : [{ type: 'image', source: { type: 'base64', media_type: p.mime, data: p.data } }],
          ),
        );
    }
    else if (m.role === 'tool') push('user', [{ type: 'tool_result', tool_use_id: m.tool_call_id, content: m.content }]);
    else if (m.role === 'assistant') {
      const blocks: AnthropicBlock[] = m.content?.trim() ? [{ type: 'text', text: m.content }] : [];
      for (const c of m.tool_calls ?? []) {
        let input: unknown;
        try {
          input = c.function.arguments.trim() ? JSON.parse(c.function.arguments) : {};
        } catch {
          input = {};
        }
        blocks.push({ type: 'tool_use', id: c.id, name: c.function.name, input });
      }
      push('assistant', blocks);
    }
  }
  return { system: system.join('\n\n'), messages: out };
}

export interface AnthropicChatOptions {
  baseUrl: string;
  model: string;
  apiKey?: string;
  maxTokens?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export function createAnthropicChatClient(o: AnthropicChatOptions): ChatClient {
  const url = `${o.baseUrl.replace(/\/+$/, '')}/messages`;
  const headers = authHeaders({ protocol: 'anthropic', apiKey: o.apiKey, authHeader: 'bearer', baseUrl: o.baseUrl });
  return {
    label: `${o.model} @ ${hostOf(url)}`,
    async chat(messages, tools, signal) {
      const { system, messages: turns } = toAnthropicMessages(messages);
      const data = await requestJson<{ model?: string; content?: { type: string; text?: string; id?: string; name?: string; input?: unknown }[] }>({
        url,
        method: 'POST',
        headers,
        body: {
          model: o.model,
          max_tokens: o.maxTokens ?? 4096,
          temperature: 0.2,
          ...(system ? { system } : {}),
          messages: turns,
          ...(tools.length ? { tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })) } : {}),
        },
        signal,
        timeoutMs: o.timeoutMs ?? 180_000,
        fetchImpl: o.fetchImpl ?? defaultFetch,
      });
      const blocks = data.content ?? [];
      return {
        content: blocks
          .filter((b) => b.type === 'text' && typeof b.text === 'string')
          .map((b) => b.text)
          .join(''),
        toolCalls: blocks
          .filter((b) => b.type === 'tool_use' && typeof b.name === 'string')
          .map((b, i) => ({ id: b.id || `toolu_${Date.now()}_${i}`, type: 'function' as const, function: { name: b.name!, arguments: JSON.stringify(b.input ?? {}) } })),
        model: data.model ?? o.model,
      };
    },
  };
}

/* ------------------------------------------------------------------ */
/* Offline mock (deterministic; for tests and trying the panel)        */
/* ------------------------------------------------------------------ */

const SHAPES: Record<string, string> = { cube: 'box', box: 'box', sphere: 'sphere', ball: 'sphere', plane: 'plane', floor: 'plane', cylinder: 'cylinder', cone: 'cone', torus: 'torus', donut: 'torus', ring: 'torus' };
const COLORS: Record<string, string> = { red: '#e5484d', green: '#30a46c', blue: '#3e63dd', yellow: '#f5d90a', orange: '#f76b15', purple: '#8e4ec6', pink: '#d6409f', white: '#ffffff', black: '#111111', gray: '#8b8d98', grey: '#8b8d98', gold: '#ffc53d' };

export const MOCK_HELP =
  'Offline mock — no AI model. It understands: "add a red cube" (cube, sphere, plane, cylinder, cone, torus; basic colours), "add a light", "add a camera", "add 3d scene to the page", "list objects". Pick a real AI service in the chat settings (⚙) for real conversations.';

/** Deterministic stand-in that maps a few phrases to tool calls. */
export function createMockChatClient(): ChatClient {
  let n = 0;
  return {
    label: 'Offline mock',
    async chat(messages) {
      const last = messages[messages.length - 1];
      if (last?.role === 'tool') {
        const results: string[] = [];
        for (let i = messages.length - 1; i >= 0 && messages[i].role === 'tool'; i--) {
          try {
            const r = JSON.parse((messages[i] as { content: string }).content) as { message?: string; error?: string };
            results.unshift(r.error ? `Failed: ${r.error}` : (r.message ?? 'Done.'));
          } catch {
            results.unshift('Done.');
          }
        }
        return { content: results.join(' '), toolCalls: [], model: 'mock' };
      }
      const text = last && last.role === 'user' ? messageText(last.content).toLowerCase() : '';
      const call = (name: string, args: Record<string, unknown>): ChatReply => ({
        content: '',
        toolCalls: [{ id: `mock_${++n}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }],
        model: 'mock',
      });
      if (/\b(list|what'?s in|show|overview)\b/.test(text)) return call('get_project_overview', {});
      if (/\b3d scene\b|\bscene3d\b/.test(text) && /\bpage\b/.test(text)) return call('add_page_element', { type: 'scene3d' });
      if (/\badd\b/.test(text)) {
        const color = Object.keys(COLORS).find((c) => new RegExp(`\\b${c}\\b`).test(text));
        if (/\blight\b/.test(text)) return call('add_scene_object', { kind: 'light', lightType: 'point', position: { x: 2, y: 4, z: 2 }, ...(color ? { color: COLORS[color] } : {}) });
        if (/\bcamera\b/.test(text)) return call('add_scene_object', { kind: 'camera', position: { x: 0, y: 2, z: 6 } });
        const shape = Object.keys(SHAPES).find((s) => new RegExp(`\\b${s}\\b`).test(text));
        if (shape) return call('add_scene_object', { kind: 'mesh', geometry: SHAPES[shape], ...(color ? { color: COLORS[color] } : {}) });
      }
      return { content: MOCK_HELP, toolCalls: [], model: 'mock' };
    },
  };
}

function connectionOf(s: ClientSettings): Connection {
  try {
    return resolveConnection({ ...s, preset: s.preset ?? '' });
  } catch (error) {
    throw new ChatError((error as Error).message, undefined, { cause: error });
  }
}

/** Build the chat client for the shared AI settings. */
export function createChatClient(s: ClientSettings, fetchImpl?: typeof fetch): ChatClient {
  const c = connectionOf(s);
  if (c.protocol === 'mock') return createMockChatClient();
  if (c.protocol === 'anthropic') return createAnthropicChatClient({ baseUrl: c.baseUrl, model: c.model, apiKey: c.apiKey, fetchImpl });
  return createOpenAIChatClient({ provider: c.protocol === 'ollama' ? 'ollama' : 'openai-compatible', baseUrl: c.baseUrl, model: c.model, apiKey: c.apiKey, authHeader: c.authHeader, fetchImpl });
}

/** Model ids from the provider's `GET /models` (OpenAI-compatible or Anthropic). */
export async function listModels(s: ClientSettings, fetchImpl: typeof fetch = defaultFetch): Promise<string[]> {
  // The model may still be empty while browsing models; resolve with a placeholder.
  const c = connectionOf({ ...s, model: s.model.trim() || 'list-models' });
  if (c.protocol === 'mock') return [];
  const url = c.protocol === 'anthropic' ? `${c.baseUrl}/models?limit=100` : chatEndpoint(c.protocol === 'ollama' ? 'ollama' : 'openai-compatible', c.baseUrl).replace(/\/chat\/completions$/, '/models');
  const data = await requestJson<{ data?: { id?: unknown }[] }>({ url, method: 'GET', headers: authHeaders(c), timeoutMs: 30_000, fetchImpl });
  return (data.data ?? [])
    .map((m) => m.id)
    .filter((id): id is string => typeof id === 'string')
    .sort((a, b) => a.localeCompare(b));
}

const PING_TOOL: ToolSpec = { name: 'ping', description: 'Connectivity check. Call it whenever you are asked to.', parameters: { type: 'object', properties: {}, additionalProperties: false } };

/** Check that the configured model answers AND calls tools (what the Chat needs). */
export async function testToolCalling(s: ClientSettings, fetchImpl?: typeof fetch, signal?: AbortSignal): Promise<{ ok: boolean; message: string }> {
  try {
    const client = createChatClient(s, fetchImpl);
    const reply = await client.chat(
      [
        { role: 'system', content: 'This is a connection test. Call the ping tool now. Do not answer with text.' },
        { role: 'user', content: 'Call the ping tool.' },
      ],
      [PING_TOOL],
      signal,
    );
    if (reply.toolCalls.some((c) => c.function.name === 'ping')) return { ok: true, message: `Tool calling works (${reply.model}). The Chat can use this model.` };
    return { ok: false, message: `${reply.model} answered but did not call the tool. It may not support tool calling — the Chat needs a model that does.` };
  } catch (error) {
    return { ok: false, message: (error as Error).message };
  }
}
