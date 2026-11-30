/**
 * Ollama provider (local models). Uses the documented `POST /api/chat`
 * endpoint with `stream: false` and `format: "json"`.
 *
 * Config (env): OLLAMA_BASE_URL (default http://127.0.0.1:11434), OLLAMA_MODEL (required),
 * AI_TIMEOUT_MS (default 120000).
 */
import { postJson } from './http.ts';
import { ProviderError } from './types.ts';
import type { AIProvider, CompletionRequest, CompletionResponse, FetchLike } from './types.ts';

export interface OllamaOptions {
  readonly baseUrl?: string;
  readonly model: string;
  readonly timeoutMs?: number;
  readonly fetch?: FetchLike;
}

export function createOllamaProvider(options: OllamaOptions): AIProvider {
  if (!options.model) throw new ProviderError('ollama', 'OLLAMA_MODEL is not set (e.g. OLLAMA_MODEL=llama3.1).');
  const baseUrl = (options.baseUrl ?? 'http://127.0.0.1:11434').replace(/\/+$/, '');
  const fetchImpl = options.fetch ?? (globalThis.fetch as unknown as FetchLike);
  const timeoutMs = options.timeoutMs ?? 120_000;
  return {
    id: 'ollama',
    label: `Ollama (${options.model})`,
    async complete(req: CompletionRequest): Promise<CompletionResponse> {
      const data = (await postJson(
        'ollama',
        fetchImpl,
        `${baseUrl}/api/chat`,
        {
          model: options.model,
          messages: req.messages.map((m) => ({ role: m.role, content: m.content })),
          stream: false,
          ...(req.json ? { format: 'json' } : {}),
          options: { temperature: req.temperature, num_predict: req.maxTokens },
        },
        { timeoutMs, ...(req.signal ? { signal: req.signal } : {}) },
      )) as { message?: { content?: unknown }; model?: unknown; prompt_eval_count?: number; eval_count?: number; error?: unknown };
      if (typeof data.message?.content !== 'string') {
        throw new ProviderError('ollama', `unexpected response shape${typeof data.error === 'string' ? `: ${data.error}` : ''}`);
      }
      return {
        text: data.message.content,
        model: typeof data.model === 'string' ? data.model : options.model,
        usage: { promptTokens: data.prompt_eval_count, completionTokens: data.eval_count },
      };
    },
  };
}
