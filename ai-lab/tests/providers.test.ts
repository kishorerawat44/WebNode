import { describe, expect, it } from 'vitest';
import {
  createMockProvider,
  createOllamaProvider,
  createOpenAICompatibleProvider,
  createProviderFromEnv,
  providerNames,
  readPlanFromMessages,
  redact,
  registerProvider,
  ProviderError,
} from '../src/providers/index.ts';
import type { AIProvider, CompletionRequest, FetchLike } from '../src/providers/index.ts';

const req = (content = 'hi'): CompletionRequest => ({ messages: [{ role: 'system', content: 'sys' }, { role: 'user', content }], json: true, temperature: 0.2, maxTokens: 100 });

interface Call {
  url: string;
  init: { method: string; headers: Record<string, string>; body: string };
}
function fakeFetch(status: number, body: unknown, calls: Call[] = []): FetchLike {
  return async (url, init) => {
    calls.push({ url, init });
    return { ok: status >= 200 && status < 300, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) };
  };
}

describe('mock provider', () => {
  it('is deterministic and offline, and records requests', async () => {
    const m = createMockProvider();
    const a = await m.complete(req());
    const b = await m.complete(req());
    expect(a.text).toBe(b.text);
    expect(m.requests).toHaveLength(2);
    expect(JSON.parse(a.text)).toMatchObject({ version: 1, unsupported: true });
  });
  it('returns the plan found in the prompt', async () => {
    const plan = { title: 'T', graph: { nodes: [{ id: 'n', type: 'logic.number', params: {} }], edges: [] }, outputs: [{ nodeId: 'n', port: 'value', label: 'v' }], notes: ['x'] };
    const content = `## Graph plan\n\`\`\`json\n${JSON.stringify(plan)}\n\`\`\``;
    const res = JSON.parse((await createMockProvider().complete(req(content))).text);
    expect(res.graph).toEqual(plan.graph);
    expect(res.outputs).toEqual(plan.outputs);
    expect(readPlanFromMessages(req(content).messages)?.title).toBe('T');
  });
  it('follows a script', async () => {
    const m = createMockProvider({ script: ['a', 'b'] });
    expect((await m.complete(req())).text).toBe('a');
    expect((await m.complete(req())).text).toBe('b');
    expect((await m.complete(req())).text).toBe('b');
  });
});

describe('Ollama provider (fake fetch, no network)', () => {
  it('posts to /api/chat with JSON format and returns the message', async () => {
    const calls: Call[] = [];
    const p = createOllamaProvider({ model: 'llama3.1', baseUrl: 'http://host:11434/', fetch: fakeFetch(200, { model: 'llama3.1', message: { content: '{"a":1}' }, eval_count: 5 }, calls) });
    const res = await p.complete(req());
    expect(res.text).toBe('{"a":1}');
    expect(calls[0]?.url).toBe('http://host:11434/api/chat');
    const body = JSON.parse(calls[0]?.init.body ?? '{}');
    expect(body).toMatchObject({ model: 'llama3.1', stream: false, format: 'json', options: { temperature: 0.2, num_predict: 100 } });
    expect(body.messages).toHaveLength(2);
  });
  it('requires a model and reports HTTP errors and bad shapes', async () => {
    expect(() => createOllamaProvider({ model: '' })).toThrow(/OLLAMA_MODEL/);
    await expect(createOllamaProvider({ model: 'm', fetch: fakeFetch(404, 'model not found') }).complete(req())).rejects.toThrow(/HTTP 404.*model name/);
    await expect(createOllamaProvider({ model: 'm', fetch: fakeFetch(200, { error: 'boom' }) }).complete(req())).rejects.toThrow(/unexpected response shape: boom/);
    await expect(createOllamaProvider({ model: 'm', fetch: fakeFetch(200, 'not json') }).complete(req())).rejects.toThrow(/not JSON/);
  });
  it('reports unreachable servers and timeouts as retryable ProviderErrors', async () => {
    const down: FetchLike = async () => {
      throw new TypeError('fetch failed');
    };
    const err = await createOllamaProvider({ model: 'm', fetch: down }).complete(req()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect((err as ProviderError).retryable).toBe(true);
    expect((err as Error).message).toMatch(/cannot reach http:\/\/127\.0\.0\.1:11434/);
    const slow: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('t'), { name: 'TimeoutError' }))));
    await expect(createOllamaProvider({ model: 'm', fetch: slow, timeoutMs: 20 }).complete(req())).rejects.toThrow(/timed out/);
  });
});

describe('OpenAI-compatible provider (fake fetch, no network)', () => {
  it('posts chat/completions with auth, JSON mode and extra headers', async () => {
    const calls: Call[] = [];
    const p = createOpenAICompatibleProvider({
      model: 'gpt-x',
      apiKey: 'sk-test-1234567890',
      baseUrl: 'https://example.test/v1',
      extraHeaders: { 'X-Title': 'NODEWEB' },
      fetch: fakeFetch(200, { model: 'gpt-x', choices: [{ message: { content: '{}' } }], usage: { prompt_tokens: 3, completion_tokens: 1 } }, calls),
    });
    const res = await p.complete(req());
    expect(res).toMatchObject({ text: '{}', model: 'gpt-x', usage: { promptTokens: 3, completionTokens: 1 } });
    expect(calls[0]?.url).toBe('https://example.test/v1/chat/completions');
    expect(calls[0]?.init.headers.Authorization).toBe('Bearer sk-test-1234567890');
    expect(calls[0]?.init.headers['X-Title']).toBe('NODEWEB');
    expect(JSON.parse(calls[0]?.init.body ?? '{}')).toMatchObject({ model: 'gpt-x', response_format: { type: 'json_object' }, max_tokens: 100 });
    expect(p.label).not.toContain('sk-test');
  });
  it('can disable JSON mode and works without a key (local servers)', async () => {
    const calls: Call[] = [];
    const p = createOpenAICompatibleProvider({ model: 'local', jsonMode: false, baseUrl: 'http://127.0.0.1:1234/v1', fetch: fakeFetch(200, { choices: [{ message: { content: 'x' } }] }, calls) });
    await p.complete(req());
    expect(calls[0]?.init.headers.Authorization).toBeUndefined();
    expect(JSON.parse(calls[0]?.init.body ?? '{}').response_format).toBeUndefined();
  });
  it('never leaks the API key in errors', async () => {
    const key = 'sk-secret-abcdefghijkl';
    const p = createOpenAICompatibleProvider({ model: 'm', apiKey: key, fetch: fakeFetch(401, `invalid key ${key}`) });
    const err = (await p.complete(req()).catch((e: unknown) => e)) as Error;
    expect(err.message).toMatch(/HTTP 401.*API key/);
    expect(err.message).not.toContain(key);
    expect(redact('Authorization: Bearer abc.def')).toBe('Authorization: Bearer [redacted]');
  });
  it('flags rate limits as retryable and rejects missing choices', async () => {
    const err = (await createOpenAICompatibleProvider({ model: 'm', fetch: fakeFetch(429, 'slow down') }).complete(req()).catch((e: unknown) => e)) as ProviderError;
    expect(err.retryable).toBe(true);
    await expect(createOpenAICompatibleProvider({ model: 'm', fetch: fakeFetch(200, { error: { message: 'bad' } }) }).complete(req())).rejects.toThrow(/no choices.*bad/);
  });
});

describe('environment factory', () => {
  it('defaults to the mock provider without any env', () => {
    expect(createProviderFromEnv({}).id).toBe('mock');
    expect(createProviderFromEnv({ AI_PROVIDER: ' MOCK ' }).id).toBe('mock');
  });
  it('builds Ollama and OpenAI-compatible providers from env', async () => {
    expect(createProviderFromEnv({ AI_PROVIDER: 'ollama', OLLAMA_MODEL: 'qwen2.5' }).label).toBe('Ollama (qwen2.5)');
    const calls: Call[] = [];
    const p = createProviderFromEnv({ AI_PROVIDER: 'openrouter', OPENAI_MODEL: 'meta/llama', OPENROUTER_API_KEY: 'or-key-123456789', OPENAI_EXTRA_HEADERS: '{"HTTP-Referer":"https://x.test"}' }, fakeFetch(200, { choices: [{ message: { content: 'x' } }] }, calls));
    await p.complete(req());
    expect(calls[0]?.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(calls[0]?.init.headers.Authorization).toBe('Bearer or-key-123456789');
    expect(calls[0]?.init.headers['HTTP-Referer']).toBe('https://x.test');
  });
  it('explains missing configuration', () => {
    expect(() => createProviderFromEnv({ AI_PROVIDER: 'ollama' })).toThrow(/OLLAMA_MODEL/);
    expect(() => createProviderFromEnv({ AI_PROVIDER: 'openai' })).toThrow(/OPENAI_MODEL/);
    expect(() => createProviderFromEnv({ AI_PROVIDER: 'openai', OPENAI_MODEL: 'm', OPENAI_EXTRA_HEADERS: '[1]' })).toThrow(/JSON object/);
    expect(() => createProviderFromEnv({ AI_PROVIDER: 'skynet' })).toThrow(/unknown AI_PROVIDER.*mock/);
  });
  it('new providers plug in without engine changes', async () => {
    const custom: AIProvider = { id: 'custom', label: 'Custom', complete: async () => ({ text: '{}', model: 'c' }) };
    registerProvider('custom-test', () => custom);
    expect(providerNames()).toContain('custom-test');
    expect(createProviderFromEnv({ AI_PROVIDER: 'custom-test' })).toBe(custom);
    expect(() => registerProvider('Bad Name', () => custom)).toThrow();
  });
});
