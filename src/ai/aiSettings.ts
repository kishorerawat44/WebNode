/**
 * AI settings — editor preferences, never in the project document. Shared
 * by the AI Assistant and the Chat. The chosen service is a preset from
 * src/ai/providers.ts; base URL and model stay editable.
 *
 * API keys are kept per service (switching from OpenAI to OpenRouter never
 * sends the OpenAI key elsewhere), in memory for the session unless the user
 * explicitly ticks "Remember keys on this device" (stored unencrypted in
 * localStorage).
 */
import { create } from 'zustand';
import { createMockProvider, createOllamaProvider, createOpenAICompatibleProvider, type AIProvider } from './aiLab';
import { findPreset, KIND_FOR_PROTOCOL, presetFor, PROVIDER_PRESETS, resolveConnection, type ProviderKind } from './providers';
import { createChatClient } from '../agent/chatClient';

export type { ProviderKind } from './providers';

export interface AISettings {
  /** Preset id (src/ai/providers.ts). Older settings may lack it. */
  preset?: string;
  provider: ProviderKind;
  model: string;
  baseUrl: string;
  /** Key of the current service. */
  apiKey: string;
  rememberKey: boolean;
  /** Keys by preset id (the current one mirrors `apiKey`). */
  keys?: Record<string, string>;
}

const KEY = 'nodeweb.ai.settings';

/** Default endpoint per wire kind (kept for older callers and labels). */
export const PROVIDER_DEFAULTS: Record<ProviderKind, { label: string; baseUrl: string; model: string }> = {
  mock: { label: 'Mock (offline, deterministic)', baseUrl: '', model: '' },
  ollama: { label: 'Ollama (local)', baseUrl: 'http://127.0.0.1:11434', model: 'llama3.1' },
  'openai-compatible': { label: 'OpenAI-compatible API', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  anthropic: { label: 'Anthropic Claude', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-5' },
};

const BASE: Required<AISettings> = { preset: 'mock', provider: 'mock', model: '', baseUrl: '', apiKey: '', rememberKey: false, keys: {} };

/** Older settings had only a provider kind: map them to a preset. */
function inferPreset(provider: ProviderKind, baseUrl: string): string {
  if (provider !== 'openai-compatible') return presetFor({ preset: '', provider }).id;
  const host = (() => {
    try {
      return new URL(baseUrl).host;
    } catch {
      return '';
    }
  })();
  const match = host && PROVIDER_PRESETS.find((p) => p.protocol === 'openai' && p.baseUrl && new URL(p.baseUrl.replace('YOUR-RESOURCE', 'x')).host === host);
  if (match) return match.id;
  // An empty base URL meant the OpenAI default before presets existed.
  return baseUrl.trim() ? 'custom' : 'openai';
}

function load(): Required<AISettings> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<AISettings> | null;
    if (!raw || typeof raw !== 'object') return { ...BASE };
    const provider = raw.provider && raw.provider in PROVIDER_DEFAULTS ? raw.provider : 'mock';
    const baseUrl = typeof raw.baseUrl === 'string' ? raw.baseUrl : '';
    const preset = findPreset(raw.preset)?.id ?? inferPreset(provider, baseUrl);
    const rememberKey = raw.rememberKey === true;
    const keys: Record<string, string> = {};
    if (rememberKey && raw.keys && typeof raw.keys === 'object') {
      for (const [k, v] of Object.entries(raw.keys)) if (findPreset(k) && typeof v === 'string') keys[k] = v;
    }
    if (rememberKey && typeof raw.apiKey === 'string' && raw.apiKey && !keys[preset]) keys[preset] = raw.apiKey;
    return {
      preset,
      provider: KIND_FOR_PROTOCOL[findPreset(preset)!.protocol],
      model: typeof raw.model === 'string' ? raw.model : '',
      baseUrl,
      rememberKey,
      keys,
      apiKey: keys[preset] ?? '',
    };
  } catch {
    return { ...BASE };
  }
}

function persist(s: Required<AISettings>): void {
  try {
    const { apiKey, keys, ...rest } = s;
    localStorage.setItem(KEY, JSON.stringify(s.rememberKey ? { ...rest, apiKey, keys } : rest));
  } catch {
    // Preference only.
  }
}

interface AISettingsStore extends Required<AISettings> {
  update(patch: Partial<AISettings>): void;
  /** Switch service: load its defaults and its own saved key. */
  selectPreset(id: string): void;
}

function snapshot(s: AISettingsStore): Required<AISettings> {
  return { preset: s.preset, provider: s.provider, model: s.model, baseUrl: s.baseUrl, apiKey: s.apiKey, rememberKey: s.rememberKey, keys: s.keys };
}

export const useAISettings = create<AISettingsStore>((set, get) => ({
  ...load(),
  update(patch) {
    const next: Partial<AISettings> = { ...patch };
    if (patch.preset !== undefined && patch.provider === undefined) {
      const p = findPreset(patch.preset);
      if (p) next.provider = KIND_FOR_PROTOCOL[p.protocol];
    }
    if (patch.provider !== undefined && patch.preset === undefined) {
      // Older callers set only the kind: keep the current service if it
      // speaks that protocol, otherwise use the kind's default service.
      const current = findPreset(get().preset);
      next.preset = current && KIND_FOR_PROTOCOL[current.protocol] === patch.provider ? current.id : presetFor({ preset: '', provider: patch.provider }).id;
    }
    if (patch.apiKey !== undefined) next.keys = { ...get().keys, [next.preset ?? get().preset]: patch.apiKey };
    set(next);
    persist(snapshot(get()));
  },
  selectPreset(id) {
    const p = findPreset(id);
    if (!p) return;
    const keys = get().keys;
    set({ preset: p.id, provider: KIND_FOR_PROTOCOL[p.protocol], baseUrl: p.baseUrl, model: p.model, apiKey: keys[p.id] ?? '' });
    persist(snapshot(get()));
  },
}));

export function resetAISettingsForTests(): void {
  useAISettings.setState({ ...BASE, keys: {} });
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

function connectionSettings(s: AISettings) {
  return { preset: s.preset ?? '', provider: s.provider, baseUrl: s.baseUrl, model: s.model, apiKey: s.apiKey };
}

/**
 * AI Lab provider for the AI Assistant. Ollama and Bearer-key
 * OpenAI-compatible services use the AI Lab's own providers; Anthropic and
 * services with other auth (Azure) are adapted from the Chat client.
 */
export function createProvider(s: AISettings): AIProvider {
  const c = resolveConnection(connectionSettings(s));
  if (c.protocol === 'mock') return createMockProvider();
  if (c.protocol === 'ollama') return createOllamaProvider({ model: c.model, baseUrl: c.baseUrl, timeoutMs: 120_000 });
  if (c.protocol === 'openai' && c.authHeader === 'bearer') {
    return createOpenAICompatibleProvider({ model: c.model, baseUrl: c.baseUrl, apiKey: c.apiKey, jsonMode: true, timeoutMs: 120_000 });
  }
  const client = createChatClient(connectionSettings(s));
  return {
    id: c.protocol === 'anthropic' ? 'anthropic' : 'openai-compatible',
    label: `${c.preset.label} (${c.model})`,
    async complete(req) {
      const reply = await client.chat(req.messages, [], req.signal);
      return { text: reply.content, model: reply.model };
    },
  };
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
