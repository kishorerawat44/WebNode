/**
 * AI assistant settings — editor preferences, never in the project
 * document. The API key is kept in memory for the session unless the user
 * explicitly ticks "Remember key on this device" (stored in localStorage).
 */
import { create } from 'zustand';
import { createMockProvider, createOllamaProvider, createOpenAICompatibleProvider, type AIProvider } from './aiLab';

export type ProviderKind = 'mock' | 'ollama' | 'openai-compatible';

export interface AISettings {
  provider: ProviderKind;
  model: string;
  baseUrl: string;
  apiKey: string;
  rememberKey: boolean;
}

const KEY = 'nodeweb.ai.settings';

export const PROVIDER_DEFAULTS: Record<ProviderKind, { label: string; baseUrl: string; model: string }> = {
  mock: { label: 'Mock (offline, deterministic)', baseUrl: '', model: '' },
  ollama: { label: 'Ollama (local)', baseUrl: 'http://127.0.0.1:11434', model: 'llama3.1' },
  'openai-compatible': { label: 'OpenAI-compatible API', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
};

function load(): AISettings {
  const base: AISettings = { provider: 'mock', model: '', baseUrl: '', apiKey: '', rememberKey: false };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<AISettings> | null;
    if (!raw || typeof raw !== 'object') return base;
    const provider = raw.provider && raw.provider in PROVIDER_DEFAULTS ? raw.provider : 'mock';
    return {
      provider,
      model: typeof raw.model === 'string' ? raw.model : '',
      baseUrl: typeof raw.baseUrl === 'string' ? raw.baseUrl : '',
      rememberKey: raw.rememberKey === true,
      apiKey: raw.rememberKey === true && typeof raw.apiKey === 'string' ? raw.apiKey : '',
    };
  } catch {
    return base;
  }
}

function persist(s: AISettings): void {
  try {
    const { apiKey, ...rest } = s;
    localStorage.setItem(KEY, JSON.stringify(s.rememberKey ? { ...rest, apiKey } : rest));
  } catch {
    // Preference only.
  }
}

interface AISettingsStore extends AISettings {
  update(patch: Partial<AISettings>): void;
}

export const useAISettings = create<AISettingsStore>((set, get) => ({
  ...load(),
  update(patch) {
    set(patch);
    const { update: _u, ...s } = { ...get() };
    void _u;
    persist(s);
  },
}));

export function resetAISettingsForTests(): void {
  useAISettings.setState({ provider: 'mock', model: '', baseUrl: '', apiKey: '', rememberKey: false });
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

/** Build the configured provider (throws a readable error when misconfigured). */
export function createProvider(s: AISettings): AIProvider {
  const d = PROVIDER_DEFAULTS[s.provider];
  const model = s.model.trim() || d.model;
  const baseUrl = s.baseUrl.trim() || d.baseUrl;
  if (s.provider === 'mock') return createMockProvider();
  if (baseUrl && !/^https?:\/\//i.test(baseUrl)) throw new Error('The base URL must start with http:// or https://.');
  if (s.provider === 'ollama') return createOllamaProvider({ model, baseUrl, timeoutMs: 120_000 });
  return createOpenAICompatibleProvider({ model, baseUrl, apiKey: s.apiKey.trim() || undefined, jsonMode: true, timeoutMs: 120_000 });
}

/** Minimal round trip to check the provider answers. */
export async function testConnection(s: AISettings, signal?: AbortSignal): Promise<{ ok: boolean; message: string }> {
  try {
    const provider = createProvider(s);
    const res = await provider.complete({
      messages: [
        { role: 'system', content: 'Reply with the JSON object {"ok":true} and nothing else.' },
        { role: 'user', content: 'ping' },
      ],
      json: true,
      temperature: 0,
      maxTokens: 20,
      signal,
    });
    return { ok: true, message: `${provider.label} answered (${res.model || 'model'}).` };
  } catch (error) {
    const msg = (error as Error).message;
    const hint = /Failed to fetch|NetworkError|Load failed|fetch failed/i.test(msg)
      ? ' — the server is unreachable or blocked (CORS / Content-Security-Policy). For Ollama set OLLAMA_ORIGINS to allow this app.'
      : '';
    return { ok: false, message: `${msg}${hint}` };
  }
}
