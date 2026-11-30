/**
 * OpenAI-compatible provider: OpenAI, OpenRouter, LM Studio, vLLM, Groq,
 * Together and any endpoint implementing `POST {baseUrl}/chat/completions`.
 *
 * Config (env): OPENAI_BASE_URL (default https://api.openai.com/v1), OPENAI_API_KEY
 * (optional for local servers), OPENAI_MODEL (required), AI_JSON_MODE (default 1;
 * set 0 for endpoints that reject `response_format`), OPENAI_EXTRA_HEADERS
 * (JSON object, e.g. OpenRouter's HTTP-Referer / X-Title), AI_TIMEOUT_MS.
 */
import { postJson } from './http.ts';
import { ProviderError } from './types.ts';
import type { AIProvider, CompletionRequest, CompletionResponse, FetchLike } from './types.ts';

export interface OpenAICompatibleOptions {
  readonly baseUrl?: string;
  readonly apiKey?: string;
  readonly model: string;
  /** Send `response_format: {type: "json_object"}` when JSON is requested. */
  readonly jsonMode?: boolean;
  readonly extraHeaders?: Readonly<Record<string, string>>;
  readonly timeoutMs?: number;
  readonly fetch?: FetchLike;
}

export function createOpenAICompatibleProvider(options: OpenAICompatibleOptions): AIProvider {
  if (!options.model) throw new ProviderError('openai-compatible', 'OPENAI_MODEL is not set (e.g. OPENAI_MODEL=gpt-4o-mini).');
  const baseUrl = (options.baseUrl ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
  const fetchImpl = options.fetch ?? (globalThis.fetch as unknown as FetchLike);
  const timeoutMs = options.timeoutMs ?? 120_000;
  const host = new URL(baseUrl).host;
  return {
    id: 'openai-compatible',
    label: `OpenAI-compatible (${options.model} @ ${host})`,
    async complete(req: CompletionRequest): Promise<CompletionResponse> {
      const headers: Record<string, string> = { ...options.extraHeaders };
      if (options.apiKey) headers.Authorization = `Bearer ${options.apiKey}`;
      const data = (await postJson(
        'openai-compatible',
        fetchImpl,
        `${baseUrl}/chat/completions`,
        {
          model: options.model,
          messages: req.messages.map((m) => ({ role: m.role, content: m.content })),
          temperature: req.temperature,
          max_tokens: req.maxTokens,
          ...(req.json && options.jsonMode !== false ? { response_format: { type: 'json_object' } } : {}),
        },
        { headers, timeoutMs, secrets: [options.apiKey], ...(req.signal ? { signal: req.signal } : {}) },
      )) as {
        choices?: { message?: { content?: unknown } }[];
        model?: unknown;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
        error?: { message?: unknown };
      };
      const content = data.choices?.[0]?.message?.content;
      if (typeof content !== 'string') {
        const msg = typeof data.error?.message === 'string' ? `: ${data.error.message}` : '';
        throw new ProviderError('openai-compatible', `unexpected response shape (no choices[0].message.content)${msg}`);
      }
      return {
        text: content,
        model: typeof data.model === 'string' ? data.model : options.model,
        usage: { promptTokens: data.usage?.prompt_tokens, completionTokens: data.usage?.completion_tokens },
      };
    },
  };
}
