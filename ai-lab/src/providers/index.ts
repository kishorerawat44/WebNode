/**
 * Provider registry + environment factory.
 *
 *   AI_PROVIDER=mock               (default) deterministic, offline
 *   AI_PROVIDER=ollama             OLLAMA_MODEL, OLLAMA_BASE_URL
 *   AI_PROVIDER=openai-compatible  OPENAI_MODEL, OPENAI_API_KEY, OPENAI_BASE_URL, OPENAI_EXTRA_HEADERS, AI_JSON_MODE
 *   (aliases: openai, openrouter — openrouter defaults the base URL to https://openrouter.ai/api/v1
 *    and reads OPENROUTER_API_KEY when OPENAI_API_KEY is unset)
 *   AI_TIMEOUT_MS                  request timeout for network providers (default 120000)
 *
 * New providers: call `registerProvider('name', (env) => provider)`. The engine
 * only sees the `AIProvider` interface, so nothing else changes.
 */
import { createMockProvider } from './mock.ts';
import { createOllamaProvider } from './ollama.ts';
import { createOpenAICompatibleProvider } from './openaiCompatible.ts';
import { ProviderError } from './types.ts';
import type { AIProvider, FetchLike } from './types.ts';

export type Env = Readonly<Record<string, string | undefined>>;
export type ProviderFactory = (env: Env, fetch?: FetchLike) => AIProvider;

const timeout = (env: Env): number | undefined => {
  const v = env.AI_TIMEOUT_MS ? Number(env.AI_TIMEOUT_MS) : undefined;
  return v !== undefined && Number.isFinite(v) && v > 0 ? v : undefined;
};

function extraHeaders(env: Env): Record<string, string> | undefined {
  if (!env.OPENAI_EXTRA_HEADERS) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(env.OPENAI_EXTRA_HEADERS);
  } catch {
    throw new ProviderError('openai-compatible', 'OPENAI_EXTRA_HEADERS must be a JSON object of strings.');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed) || !Object.values(parsed).every((v) => typeof v === 'string')) {
    throw new ProviderError('openai-compatible', 'OPENAI_EXTRA_HEADERS must be a JSON object of strings.');
  }
  return parsed as Record<string, string>;
}

function openAI(env: Env, fetch: FetchLike | undefined, defaults: { baseUrl?: string; keyVar?: string } = {}): AIProvider {
  const t = timeout(env);
  const headers = extraHeaders(env);
  const apiKey = env.OPENAI_API_KEY ?? (defaults.keyVar ? env[defaults.keyVar] : undefined);
  const baseUrl = env.OPENAI_BASE_URL ?? defaults.baseUrl;
  return createOpenAICompatibleProvider({
    model: env.OPENAI_MODEL ?? '',
    ...(baseUrl ? { baseUrl } : {}),
    ...(apiKey ? { apiKey } : {}),
    jsonMode: env.AI_JSON_MODE !== '0',
    ...(headers ? { extraHeaders: headers } : {}),
    ...(t ? { timeoutMs: t } : {}),
    ...(fetch ? { fetch } : {}),
  });
}

const factories = new Map<string, ProviderFactory>([
  ['mock', () => createMockProvider()],
  [
    'ollama',
    (env, fetch) => {
      const t = timeout(env);
      return createOllamaProvider({
        model: env.OLLAMA_MODEL ?? '',
        ...(env.OLLAMA_BASE_URL ? { baseUrl: env.OLLAMA_BASE_URL } : {}),
        ...(t ? { timeoutMs: t } : {}),
        ...(fetch ? { fetch } : {}),
      });
    },
  ],
  ['openai-compatible', (env, fetch) => openAI(env, fetch)],
  ['openai', (env, fetch) => openAI(env, fetch)],
  ['openrouter', (env, fetch) => openAI(env, fetch, { baseUrl: 'https://openrouter.ai/api/v1', keyVar: 'OPENROUTER_API_KEY' })],
]);

export function registerProvider(name: string, factory: ProviderFactory): void {
  if (!/^[a-z][a-z0-9-]{0,31}$/.test(name)) throw new Error(`Invalid provider name “${name}”.`);
  factories.set(name, factory);
}

export function providerNames(): string[] {
  return [...factories.keys()];
}

/** Create the provider selected by `AI_PROVIDER` (default `mock`). */
export function createProviderFromEnv(env: Env = process.env, fetch?: FetchLike): AIProvider {
  const name = (env.AI_PROVIDER ?? 'mock').trim().toLowerCase();
  const factory = factories.get(name);
  if (!factory) throw new ProviderError(name, `unknown AI_PROVIDER “${name}”. Available: ${providerNames().join(', ')}.`);
  return factory(env, fetch);
}

export { createMockProvider, MOCK_FAULTS, readPlanFromMessages } from './mock.ts';
export type { MockFault, MockOptions, MockProvider } from './mock.ts';
export { createOllamaProvider } from './ollama.ts';
export type { OllamaOptions } from './ollama.ts';
export { createOpenAICompatibleProvider } from './openaiCompatible.ts';
export type { OpenAICompatibleOptions } from './openaiCompatible.ts';
export { ProviderError, redact } from './types.ts';
export type { AIProvider, ChatMessage, ChatRole, CompletionRequest, CompletionResponse, FetchLike } from './types.ts';
