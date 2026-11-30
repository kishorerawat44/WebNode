/**
 * Tool-calling chat transport for the NODEWEB chat bot.
 *
 * The AI Lab provider contract (`ai-lab/src/providers`) is text/JSON only,
 * so the chat bot uses this small OpenAI-compatible `/chat/completions`
 * client with `tools`. Ollama, LM Studio, OpenRouter, OpenAI, Groq, vLLM, …
 * all serve that endpoint. Settings (provider, base URL, model, key) are the
 * same `nodeweb.ai.settings` the AI Assistant uses.
 */
import type { AISettings } from '../ai/aiSettings';
import { PROVIDER_DEFAULTS } from '../ai/aiSettings';
import type { JsonSchema } from './schema';

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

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

/** `/chat/completions` URL for a provider base URL (Ollama gets `/v1`). */
export function chatEndpoint(provider: AISettings['provider'], baseUrl: string): string {
  let base = baseUrl.trim().replace(/\/+$/, '');
  if (provider === 'ollama' && !/\/v1$/.test(base)) base += '/v1';
  return `${base}/chat/completions`;
}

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
  provider: AISettings['provider'];
  baseUrl: string;
  model: string;
  apiKey?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export function createOpenAIChatClient(o: OpenAIChatOptions): ChatClient {
  const url = chatEndpoint(o.provider, o.baseUrl);
  const doFetch = o.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const host = (() => {
    try {
      return new URL(url).host;
    } catch {
      return o.baseUrl;
    }
  })();
  return {
    label: `${o.model} @ ${host}`,
    async chat(messages, tools, signal) {
      const ctrl = new AbortController();
      const onAbort = () => ctrl.abort();
      signal?.addEventListener('abort', onAbort);
      const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 180_000);
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (o.apiKey) headers.Authorization = `Bearer ${o.apiKey}`;
      if (/openrouter\.ai$/i.test(host)) headers['X-Title'] = 'NODEWEB';
      const body = {
        model: o.model,
        messages,
        temperature: 0.2,
        stream: false,
        ...(tools.length ? { tools: tools.map((t) => ({ type: 'function', function: t })), tool_choice: 'auto' } : {}),
      };
      let res: Response;
      try {
        res = await doFetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal });
      } catch (error) {
        if (signal?.aborted) throw new ChatError('Stopped.', undefined, { cause: error });
        if (ctrl.signal.aborted) throw new ChatError('The model took too long to answer.', undefined, { cause: error });
        throw new ChatError(
          `Cannot reach ${host}: ${(error as Error).message}. Is the server running, and does it allow this app (CORS; desktop security policy)?`,
          undefined,
          { cause: error },
        );
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
      }
      const text = await res.text();
      if (!res.ok) {
        let detail = text.slice(0, 400);
        try {
          const j = JSON.parse(text) as { error?: { message?: string } | string };
          detail = typeof j.error === 'string' ? j.error : (j.error?.message ?? detail);
        } catch {
          // keep raw text
        }
        const toolHint = /tool|function/i.test(detail) ? ' This model may not support tool calling — pick one that does (e.g. Qwen 2.5/3, Llama 3.1+, Mistral, GPT-4o-mini).' : '';
        const authHint = res.status === 401 || res.status === 403 ? ' Check the API key.' : '';
        throw new ChatError(`${host} answered ${res.status}: ${detail}${authHint}${toolHint}`, res.status);
      }
      let data: { model?: string; choices?: { message?: { content?: unknown; tool_calls?: unknown } }[] };
      try {
        data = JSON.parse(text);
      } catch (error) {
        throw new ChatError(`${host} returned something that is not JSON.`, res.status, { cause: error });
      }
      const msg = data.choices?.[0]?.message;
      if (!msg) throw new ChatError(`${host} returned no message.`);
      return {
        content: typeof msg.content === 'string' ? msg.content : '',
        toolCalls: normalizeCalls(msg.tool_calls),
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
  'Offline mock — no AI model. It understands: "add a red cube" (cube, sphere, plane, cylinder, cone, torus; basic colours), "add a light", "add a camera", "add 3d scene to the page", "list objects". Pick Ollama, LM Studio or OpenRouter in settings for real conversations.';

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
      const text = last && last.role === 'user' ? last.content.toLowerCase() : '';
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

/** Build the chat client for the shared AI settings. */
export function createChatClient(s: AISettings, fetchImpl?: typeof fetch): ChatClient {
  if (s.provider === 'mock') return createMockChatClient();
  const d = PROVIDER_DEFAULTS[s.provider];
  const baseUrl = s.baseUrl.trim() || d.baseUrl;
  if (!/^https?:\/\//i.test(baseUrl)) throw new ChatError('The base URL must start with http:// or https://.');
  return createOpenAIChatClient({ provider: s.provider, baseUrl, model: s.model.trim() || d.model, apiKey: s.apiKey.trim() || undefined, fetchImpl });
}

/** Model ids from the provider's OpenAI-compatible `GET /models`. */
export async function listModels(s: AISettings, fetchImpl: typeof fetch = (...a) => fetch(...a)): Promise<string[]> {
  if (s.provider === 'mock') return [];
  const d = PROVIDER_DEFAULTS[s.provider];
  const url = chatEndpoint(s.provider, s.baseUrl.trim() || d.baseUrl).replace(/\/chat\/completions$/, '/models');
  const headers: Record<string, string> = {};
  if (s.apiKey.trim()) headers.Authorization = `Bearer ${s.apiKey.trim()}`;
  let res: Response;
  try {
    res = await fetchImpl(url, { headers });
  } catch (error) {
    throw new ChatError(`Cannot reach ${url}: ${(error as Error).message}`, undefined, { cause: error });
  }
  if (!res.ok) throw new ChatError(`${url} answered ${res.status}.`, res.status);
  const data = (await res.json()) as { data?: { id?: unknown }[] };
  return (data.data ?? []).map((m) => m.id).filter((id): id is string => typeof id === 'string').sort((a, b) => a.localeCompare(b));
}
