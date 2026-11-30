/**
 * Catalog of AI services NODEWEB can talk to (AI Assistant and Chat).
 *
 * Every entry speaks one of three wire protocols:
 *  - `openai`    — OpenAI-compatible `POST {baseUrl}/chat/completions` (+ `GET /models`)
 *  - `anthropic` — Anthropic Messages API `POST {baseUrl}/messages`
 *  - `ollama`    — Ollama; the Chat uses its OpenAI-compatible `/v1`, the
 *                  AI Assistant its native API (AI Lab provider)
 * plus the offline `mock`.
 *
 * Base URLs were checked against the official provider SDK packages
 * (@ai-sdk/*) and public usage (2026-11-30). Default models are suggestions
 * — every field stays editable, and "Load models" asks the server.
 */
export type WireProtocol = 'mock' | 'ollama' | 'openai' | 'anthropic';
export type ProviderGroup = 'local' | 'cloud' | 'other';

export interface ProviderPreset {
  id: string;
  label: string;
  group: ProviderGroup;
  protocol: WireProtocol;
  baseUrl: string;
  /** Default model (empty: the user must pick one, e.g. LM Studio's loaded model). */
  model: string;
  /** Model suggestions shown in the Model box (the server list replaces them). */
  models?: string[];
  needsKey: boolean;
  /** Where to create a key (shown as text). */
  keyUrl?: string;
  /** How the key is sent. Default: `Authorization: Bearer`. */
  authHeader?: 'bearer' | 'api-key';
  /** The base URL contains a placeholder the user must replace. */
  urlTemplate?: boolean;
  /** One-line setup hint. */
  notes: string;
}

export const PROVIDER_PRESETS: readonly ProviderPreset[] = [
  /* ---------------- local (no key, runs on this computer) ---------------- */
  {
    id: 'ollama',
    label: 'Ollama',
    group: 'local',
    protocol: 'ollama',
    baseUrl: 'http://127.0.0.1:11434',
    model: 'qwen2.5',
    models: ['qwen2.5', 'qwen3', 'llama3.1', 'llama3.2', 'mistral-nemo', 'gpt-oss'],
    needsKey: false,
    notes: 'Install from ollama.com, run “ollama pull qwen2.5”. Allow the app with OLLAMA_ORIGINS (desktop: tauri://localhost,http://tauri.localhost).',
  },
  {
    id: 'lmstudio',
    label: 'LM Studio',
    group: 'local',
    protocol: 'openai',
    baseUrl: 'http://localhost:1234/v1',
    model: '',
    needsKey: false,
    notes: 'Developer tab → Start Server, turn on “Enable CORS”, load a tool-capable model, then Load models below.',
  },
  {
    id: 'jan',
    label: 'Jan',
    group: 'local',
    protocol: 'openai',
    baseUrl: 'http://localhost:1337/v1',
    model: '',
    needsKey: false,
    notes: 'Settings → Local API Server → Start. Allow this app in its CORS settings.',
  },
  {
    id: 'llamacpp',
    label: 'llama.cpp server',
    group: 'local',
    protocol: 'openai',
    baseUrl: 'http://localhost:8080/v1',
    model: '',
    needsKey: false,
    notes: 'Start “llama-server -m model.gguf --jinja” (--jinja enables tool calling).',
  },
  {
    id: 'vllm',
    label: 'vLLM',
    group: 'local',
    protocol: 'openai',
    baseUrl: 'http://localhost:8000/v1',
    model: '',
    needsKey: false,
    notes: 'Start “vllm serve <model> --enable-auto-tool-choice --tool-call-parser <parser>”, with --allowed-origins for this app.',
  },
  {
    id: 'localai',
    label: 'LocalAI',
    group: 'local',
    protocol: 'openai',
    baseUrl: 'http://localhost:8080/v1',
    model: '',
    needsKey: false,
    notes: 'Run LocalAI and load a model with function-calling support.',
  },

  /* ---------------- cloud (API key) ---------------- */
  {
    id: 'openai',
    label: 'OpenAI',
    group: 'cloud',
    protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4.1-mini',
    models: ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini', 'gpt-4o', 'gpt-5-mini', 'gpt-5'],
    needsKey: true,
    keyUrl: 'https://platform.openai.com/api-keys',
    notes: 'Pay-as-you-go API key from the OpenAI platform.',
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    group: 'cloud',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-sonnet-4-5',
    models: ['claude-sonnet-4-5', 'claude-haiku-4-5', 'claude-opus-4-5', 'claude-sonnet-4-6'],
    needsKey: true,
    keyUrl: 'https://console.anthropic.com/settings/keys',
    notes: 'Uses the native Messages API with browser access enabled.',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    group: 'cloud',
    protocol: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.5-flash-lite', 'gemini-3-flash-preview'],
    needsKey: true,
    keyUrl: 'https://aistudio.google.com/apikey',
    notes: 'Gemini’s OpenAI-compatible endpoint. Free tier keys from Google AI Studio.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    group: 'cloud',
    protocol: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
    models: ['openai/gpt-4o-mini', 'anthropic/claude-sonnet-4.5', 'google/gemini-2.5-flash', 'qwen/qwen3-coder', 'meta-llama/llama-3.3-70b-instruct'],
    needsKey: true,
    keyUrl: 'https://openrouter.ai/keys',
    notes: 'One key for hundreds of models. Pick models that list “tools” support.',
  },
  {
    id: 'groq',
    label: 'Groq',
    group: 'cloud',
    protocol: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'moonshotai/kimi-k2-instruct-0905', 'meta-llama/llama-4-scout-17b-16e-instruct'],
    needsKey: true,
    keyUrl: 'https://console.groq.com/keys',
    notes: 'Very fast inference, free tier available.',
  },
  {
    id: 'mistral',
    label: 'Mistral AI',
    group: 'cloud',
    protocol: 'openai',
    baseUrl: 'https://api.mistral.ai/v1',
    model: 'mistral-large-latest',
    models: ['mistral-large-latest', 'mistral-medium-latest', 'mistral-small-latest', 'codestral-latest'],
    needsKey: true,
    keyUrl: 'https://console.mistral.ai/api-keys',
    notes: 'La Plateforme API key.',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    group: 'cloud',
    protocol: 'openai',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-v4-flash',
    models: ['deepseek-v4-flash', 'deepseek-v4-pro', 'deepseek-chat'],
    needsKey: true,
    keyUrl: 'https://platform.deepseek.com/api_keys',
    notes: 'DeepSeek platform API key.',
  },
  {
    id: 'xai',
    label: 'xAI Grok',
    group: 'cloud',
    protocol: 'openai',
    baseUrl: 'https://api.x.ai/v1',
    model: 'grok-4-1-fast-non-reasoning',
    models: ['grok-4-1-fast-non-reasoning', 'grok-4', 'grok-3-mini', 'grok-code-fast-1'],
    needsKey: true,
    keyUrl: 'https://console.x.ai',
    notes: 'xAI console API key.',
  },
  {
    id: 'together',
    label: 'Together AI',
    group: 'cloud',
    protocol: 'openai',
    baseUrl: 'https://api.together.xyz/v1',
    model: 'Qwen/Qwen2.5-72B-Instruct-Turbo',
    models: ['Qwen/Qwen2.5-72B-Instruct-Turbo', 'deepseek-ai/DeepSeek-V3.1', 'meta-llama/Llama-3.3-70B-Instruct-Turbo'],
    needsKey: true,
    keyUrl: 'https://api.together.ai/settings/api-keys',
    notes: 'Open models in the cloud.',
  },
  {
    id: 'fireworks',
    label: 'Fireworks AI',
    group: 'cloud',
    protocol: 'openai',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    model: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
    models: ['accounts/fireworks/models/llama-v3p3-70b-instruct', 'accounts/fireworks/models/kimi-k2-instruct', 'accounts/fireworks/models/deepseek-v3'],
    needsKey: true,
    keyUrl: 'https://fireworks.ai/account/api-keys',
    notes: 'Open models in the cloud.',
  },
  {
    id: 'cerebras',
    label: 'Cerebras',
    group: 'cloud',
    protocol: 'openai',
    baseUrl: 'https://api.cerebras.ai/v1',
    model: 'gpt-oss-120b',
    needsKey: true,
    keyUrl: 'https://cloud.cerebras.ai',
    notes: 'Very fast inference.',
  },
  {
    id: 'deepinfra',
    label: 'DeepInfra',
    group: 'cloud',
    protocol: 'openai',
    baseUrl: 'https://api.deepinfra.com/v1/openai',
    model: 'meta-llama/Llama-3.3-70B-Instruct',
    needsKey: true,
    keyUrl: 'https://deepinfra.com/dash/api_keys',
    notes: 'Open models in the cloud.',
  },
  {
    id: 'huggingface',
    label: 'Hugging Face',
    group: 'cloud',
    protocol: 'openai',
    baseUrl: 'https://router.huggingface.co/v1',
    model: 'Qwen/Qwen2.5-72B-Instruct',
    needsKey: true,
    keyUrl: 'https://huggingface.co/settings/tokens',
    notes: 'Inference Providers router; use a token with “Make calls to Inference Providers”.',
  },
  {
    id: 'github',
    label: 'GitHub Models',
    group: 'cloud',
    protocol: 'openai',
    baseUrl: 'https://models.github.ai/inference',
    model: 'openai/gpt-4.1-mini',
    needsKey: true,
    keyUrl: 'https://github.com/settings/personal-access-tokens',
    notes: 'A GitHub token with the “models: read” permission. Free with rate limits.',
  },
  {
    id: 'nvidia',
    label: 'NVIDIA NIM',
    group: 'cloud',
    protocol: 'openai',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    model: 'meta/llama-3.3-70b-instruct',
    needsKey: true,
    keyUrl: 'https://build.nvidia.com',
    notes: 'API key from build.nvidia.com.',
  },
  {
    id: 'moonshot',
    label: 'Moonshot Kimi',
    group: 'cloud',
    protocol: 'openai',
    baseUrl: 'https://api.moonshot.ai/v1',
    model: 'kimi-k2-0905-preview',
    needsKey: true,
    keyUrl: 'https://platform.moonshot.ai/console/api-keys',
    notes: 'Moonshot platform API key.',
  },
  {
    id: 'qwen',
    label: 'Alibaba Qwen (DashScope)',
    group: 'cloud',
    protocol: 'openai',
    baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    models: ['qwen-plus', 'qwen-max', 'qwen-turbo'],
    needsKey: true,
    keyUrl: 'https://modelstudio.console.alibabacloud.com',
    notes: 'Model Studio (international) API key.',
  },
  {
    id: 'sambanova',
    label: 'SambaNova',
    group: 'cloud',
    protocol: 'openai',
    baseUrl: 'https://api.sambanova.ai/v1',
    model: 'Meta-Llama-3.3-70B-Instruct',
    needsKey: true,
    keyUrl: 'https://cloud.sambanova.ai/apis',
    notes: 'SambaNova Cloud API key.',
  },
  {
    id: 'azure',
    label: 'Azure OpenAI',
    group: 'cloud',
    protocol: 'openai',
    baseUrl: 'https://YOUR-RESOURCE.openai.azure.com/openai/v1',
    model: '',
    needsKey: true,
    authHeader: 'api-key',
    urlTemplate: true,
    keyUrl: 'https://portal.azure.com',
    notes: 'Replace YOUR-RESOURCE with your resource name; Model = your deployment name. The key is sent as “api-key”.',
  },

  /* ---------------- other ---------------- */
  {
    id: 'custom',
    label: 'Custom (OpenAI-compatible)',
    group: 'other',
    protocol: 'openai',
    baseUrl: '',
    model: '',
    needsKey: false,
    notes: 'Any server with an OpenAI-compatible /chat/completions endpoint. The key is optional.',
  },
  {
    id: 'mock',
    label: 'Offline mock (no AI)',
    group: 'other',
    protocol: 'mock',
    baseUrl: '',
    model: '',
    needsKey: false,
    notes: 'Deterministic and offline: built-in examples only. For trying the panels and for tests.',
  },
];

const BY_ID = new Map(PROVIDER_PRESETS.map((p) => [p.id, p]));

export const GROUP_LABELS: Record<ProviderGroup, string> = {
  local: 'On this computer (free, no key)',
  cloud: 'Cloud services (API key)',
  other: 'Other',
};

export function findPreset(id: string | undefined): ProviderPreset | undefined {
  return id ? BY_ID.get(id) : undefined;
}

/** Hosts the desktop CSP must allow for the cloud presets. */
export function cloudOrigins(): string[] {
  return [
    ...new Set(
      PROVIDER_PRESETS.filter((p) => p.group === 'cloud').map((p) => {
        const u = new URL(p.baseUrl.replace('YOUR-RESOURCE', 'resource'));
        return p.urlTemplate ? `https://*.${u.host.split('.').slice(1).join('.')}` : u.origin;
      }),
    ),
  ];
}

/* ------------------------------------------------------------------ */
/* Resolving settings into a concrete connection                       */
/* ------------------------------------------------------------------ */

/** Stored provider kind (kept for older settings and the AI Lab adapters). */
export type ProviderKind = 'mock' | 'ollama' | 'openai-compatible' | 'anthropic';

export const KIND_FOR_PROTOCOL: Record<WireProtocol, ProviderKind> = {
  mock: 'mock',
  ollama: 'ollama',
  openai: 'openai-compatible',
  anthropic: 'anthropic',
};

export interface ConnectionSettings {
  preset: string;
  provider: ProviderKind;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface Connection {
  preset: ProviderPreset;
  protocol: WireProtocol;
  baseUrl: string;
  model: string;
  apiKey?: string;
  authHeader: 'bearer' | 'api-key';
}

export class ConnectionError extends Error {}

const FALLBACK_PRESET: Record<ProviderKind, string> = { mock: 'mock', ollama: 'ollama', 'openai-compatible': 'custom', anthropic: 'anthropic' };

/** The preset for stored settings (older settings have no preset id). */
export function presetFor(s: Pick<ConnectionSettings, 'preset' | 'provider'>): ProviderPreset {
  return findPreset(s.preset) ?? findPreset(FALLBACK_PRESET[s.provider])!;
}

/** Turn settings into a usable connection or throw a readable ConnectionError. */
export function resolveConnection(s: ConnectionSettings): Connection {
  const preset = presetFor(s);
  const protocol = preset.protocol;
  const baseUrl = (s.baseUrl.trim() || preset.baseUrl).replace(/\/+$/, '');
  const model = s.model.trim() || preset.model;
  const apiKey = s.apiKey.trim() || undefined;
  if (protocol !== 'mock') {
    if (!baseUrl) throw new ConnectionError('Enter the server’s base URL (for example http://localhost:8080/v1).');
    if (!/^https?:\/\//i.test(baseUrl)) throw new ConnectionError('The base URL must start with http:// or https://.');
    if (/YOUR-RESOURCE/i.test(baseUrl)) throw new ConnectionError('Replace YOUR-RESOURCE in the base URL with your Azure resource name.');
    if (!model) throw new ConnectionError(`Choose a model for ${preset.label} (type its name or use “Load models”).`);
    if (preset.needsKey && !apiKey) throw new ConnectionError(`${preset.label} needs an API key${preset.keyUrl ? ` (create one at ${preset.keyUrl})` : ''}.`);
  }
  return { preset, protocol, baseUrl, model, apiKey, authHeader: preset.authHeader ?? 'bearer' };
}
