import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { cloudOrigins, findPreset, PROVIDER_PRESETS, presetFor, resolveConnection } from './providers';
import { createProvider, resetAISettingsForTests, useAISettings } from './aiSettings';
import { createAnthropicChatClient, createChatClient, listModels, testToolCalling, toAnthropicMessages, type ChatMessage } from '../agent/chatClient';
import { toolSpecs } from '../agent/chat';

const conn = (preset: string, extra: Partial<{ baseUrl: string; model: string; apiKey: string }> = {}) => ({
  preset,
  provider: 'openai-compatible' as const,
  baseUrl: '',
  model: '',
  apiKey: '',
  ...extra,
});

describe('provider catalog', () => {
  it('has unique ids, valid URLs and covers local, cloud and custom services', () => {
    const ids = PROVIDER_PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of PROVIDER_PRESETS) {
      if (p.protocol === 'mock' || p.id === 'custom') continue;
      expect(() => new URL(p.baseUrl.replace('YOUR-RESOURCE', 'x')), p.id).not.toThrow();
      expect(p.baseUrl.endsWith('/'), p.id).toBe(false);
      if (p.group === 'cloud') {
        expect(p.baseUrl.startsWith('https://'), p.id).toBe(true);
        expect(p.needsKey, p.id).toBe(true);
      }
      if (p.group === 'local') expect(p.baseUrl, p.id).toMatch(/^http:\/\/(localhost|127\.0\.0\.1):\d+/);
    }
    for (const id of ['ollama', 'lmstudio', 'openai', 'anthropic', 'gemini', 'openrouter', 'groq', 'mistral', 'deepseek', 'xai', 'azure', 'custom', 'mock']) {
      expect(findPreset(id), id).toBeDefined();
    }
  });

  it('is allowed by the desktop Content-Security-Policy (kept in sync)', () => {
    const conf = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
    for (const key of ['csp', 'devCsp']) {
      const sources = (conf.app.security[key]['connect-src'] as string).split(/\s+/);
      for (const origin of cloudOrigins()) expect(sources, `${key} ${origin}`).toContain(origin);
      expect(sources).toEqual(expect.arrayContaining(['http://localhost:*', 'http://127.0.0.1:*']));
      expect(sources).not.toContain('https:');
      expect(sources).not.toContain('*');
    }
  });

  it('resolves settings into connections with readable errors', () => {
    expect(resolveConnection(conn('groq', { apiKey: 'k' }))).toMatchObject({ protocol: 'openai', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', authHeader: 'bearer' });
    expect(resolveConnection(conn('azure', { baseUrl: 'https://acme.openai.azure.com/openai/v1/', model: 'my-deploy', apiKey: 'k' }))).toMatchObject({ authHeader: 'api-key', baseUrl: 'https://acme.openai.azure.com/openai/v1' });
    expect(() => resolveConnection(conn('openai'))).toThrow(/OpenAI needs an API key.*platform\.openai\.com/);
    expect(() => resolveConnection(conn('lmstudio'))).toThrow(/Choose a model for LM Studio/);
    expect(() => resolveConnection(conn('custom', { model: 'm' }))).toThrow(/base URL/);
    expect(() => resolveConnection(conn('azure', { model: 'd', apiKey: 'k' }))).toThrow(/YOUR-RESOURCE/);
    expect(() => resolveConnection(conn('custom', { baseUrl: 'ftp://x', model: 'm' }))).toThrow(/http/);
    expect(resolveConnection({ ...conn('mock'), provider: 'mock' }).protocol).toBe('mock');
    // Older settings without a preset fall back by kind.
    expect(presetFor({ preset: '', provider: 'ollama' }).id).toBe('ollama');
  });
});

describe('AI settings with presets', () => {
  beforeEach(() => resetAISettingsForTests());

  it('keeps one key per service and only persists keys when remembered', () => {
    const s = () => useAISettings.getState();
    s().selectPreset('openai');
    s().update({ apiKey: 'sk-openai' });
    s().selectPreset('groq');
    expect(s().apiKey).toBe('');
    s().update({ apiKey: 'gsk-groq' });
    expect(localStorage.getItem('nodeweb.ai.settings')).not.toMatch(/sk-openai|gsk-groq/);
    s().update({ rememberKey: true });
    expect(localStorage.getItem('nodeweb.ai.settings')).toMatch(/sk-openai/);
    s().selectPreset('openai');
    expect(s()).toMatchObject({ apiKey: 'sk-openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4.1-mini', provider: 'openai-compatible' });
  });

  it('migrates settings saved before presets existed', async () => {
    localStorage.setItem('nodeweb.ai.settings', JSON.stringify({ provider: 'openai-compatible', baseUrl: 'https://openrouter.ai/api/v1', model: 'x/y', rememberKey: true, apiKey: 'sk-old' }));
    vi.resetModules();
    const { useAISettings: fresh } = await import('./aiSettings');
    expect(fresh.getState()).toMatchObject({ preset: 'openrouter', apiKey: 'sk-old', model: 'x/y' });
    localStorage.setItem('nodeweb.ai.settings', JSON.stringify({ provider: 'openai-compatible', baseUrl: 'http://10.0.0.5:9000/v1' }));
    vi.resetModules();
    expect((await import('./aiSettings')).useAISettings.getState().preset).toBe('custom');
  });

  it('gives the AI Assistant a provider for Anthropic and api-key services too', async () => {
    const anthropic = createProvider({ preset: 'anthropic', provider: 'anthropic', baseUrl: '', model: '', apiKey: 'sk-ant', rememberKey: false });
    expect(anthropic.id).toBe('anthropic');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ model: 'claude-sonnet-4-5', content: [{ type: 'text', text: '{"ok":true}' }] })));
    const res = await anthropic.complete({ messages: [{ role: 'system', content: 'json' }, { role: 'user', content: 'hi' }], json: true, temperature: 0, maxTokens: 20 });
    expect(res.text).toBe('{"ok":true}');
    fetchSpy.mockRestore();
    expect(createProvider({ preset: 'azure', provider: 'openai-compatible', baseUrl: 'https://a.openai.azure.com/openai/v1', model: 'd', apiKey: 'k', rememberKey: false }).id).toBe('openai-compatible');
  });
});

describe('Anthropic Messages client', () => {
  it('converts tool conversations to alternating turns', () => {
    const msgs: ChatMessage[] = [
      { role: 'system', content: 'rules' },
      { role: 'user', content: 'add a ball' },
      { role: 'assistant', content: null, tool_calls: [{ id: 't1', type: 'function', function: { name: 'add_scene_object', arguments: '{"kind":"mesh"}' } }, { id: 't2', type: 'function', function: { name: 'list_scene_objects', arguments: '' } }] },
      { role: 'tool', tool_call_id: 't1', content: '{"message":"ok"}' },
      { role: 'tool', tool_call_id: 't2', content: '{"objects":[]}' },
    ];
    const r = toAnthropicMessages(msgs);
    expect(r.system).toBe('rules');
    expect(r.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(r.messages[1].content).toEqual([
      { type: 'tool_use', id: 't1', name: 'add_scene_object', input: { kind: 'mesh' } },
      { type: 'tool_use', id: 't2', name: 'list_scene_objects', input: {} },
    ]);
    expect(r.messages[2].content.map((b) => b.type)).toEqual(['tool_result', 'tool_result']);
  });

  it('sends native headers and tools and parses tool_use blocks', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ model: 'claude-sonnet-4-5', content: [{ type: 'text', text: 'Adding.' }, { type: 'tool_use', id: 'toolu_1', name: 'add_scene_object', input: { kind: 'light' } }] })),
    );
    const client = createAnthropicChatClient({ baseUrl: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-5', apiKey: 'sk-ant', fetchImpl });
    const reply = await client.chat([{ role: 'system', content: 'sys' }, { role: 'user', content: 'light' }], toolSpecs(true));
    expect(reply).toMatchObject({ content: 'Adding.', toolCalls: [{ id: 'toolu_1', function: { name: 'add_scene_object', arguments: '{"kind":"light"}' } }] });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.headers).toMatchObject({ 'x-api-key': 'sk-ant', 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' });
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ model: 'claude-sonnet-4-5', system: 'sys', max_tokens: 4096 });
    expect(body.tools[0]).toMatchObject({ name: 'get_project_overview', input_schema: { type: 'object' } });
  });
});

describe('per-service requests', () => {
  const ok = () => new Response(JSON.stringify({ model: 'm', choices: [{ message: { content: 'hi' } }] }));

  it('uses the right endpoint and auth header for each service', async () => {
    const cases: [string, Partial<{ baseUrl: string; model: string; apiKey: string }>, string, Record<string, string>][] = [
      ['gemini', { apiKey: 'g' }, 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', { Authorization: 'Bearer g' }],
      ['deepinfra', { apiKey: 'd' }, 'https://api.deepinfra.com/v1/openai/chat/completions', { Authorization: 'Bearer d' }],
      ['github', { apiKey: 'gh' }, 'https://models.github.ai/inference/chat/completions', { Authorization: 'Bearer gh' }],
      ['azure', { baseUrl: 'https://acme.openai.azure.com/openai/v1', model: 'dep', apiKey: 'az' }, 'https://acme.openai.azure.com/openai/v1/chat/completions', { 'api-key': 'az' }],
      ['openrouter', { apiKey: 'or' }, 'https://openrouter.ai/api/v1/chat/completions', { Authorization: 'Bearer or', 'X-Title': 'NODEWEB' }],
      ['llamacpp', { model: 'local' }, 'http://localhost:8080/v1/chat/completions', {}],
    ];
    for (const [preset, extra, url, headers] of cases) {
      const fetchImpl = vi.fn(async () => ok());
      await createChatClient(conn(preset, extra), fetchImpl).chat([{ role: 'user', content: 'x' }], []);
      const [u, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
      expect(u, preset).toBe(url);
      expect(init.headers, preset).toMatchObject(headers);
      if (!('Authorization' in headers)) expect((init.headers as Record<string, string>).Authorization, preset).toBeUndefined();
    }
  });

  it('lists Anthropic models with native headers and reports models that skip tools', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ data: [{ id: 'claude-sonnet-4-5' }, { id: 'claude-haiku-4-5' }] })));
    expect(await listModels({ ...conn('anthropic', { apiKey: 'k' }), provider: 'anthropic' }, fetchImpl)).toEqual(['claude-haiku-4-5', 'claude-sonnet-4-5']);
    const [u, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(u).toBe('https://api.anthropic.com/v1/models?limit=100');
    expect(init.headers).toMatchObject({ 'x-api-key': 'k' });
    const noTools = await testToolCalling(conn('llamacpp', { model: 'tiny' }), async () => ok());
    expect(noTools).toMatchObject({ ok: false, message: expect.stringMatching(/did not call the tool/) });
    const missingKey = await testToolCalling(conn('openai'));
    expect(missingKey).toMatchObject({ ok: false, message: expect.stringMatching(/needs an API key/) });
  });
});
