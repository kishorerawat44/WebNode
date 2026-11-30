import { describe, expect, it, vi } from 'vitest';
import { createEmptyProject, createMesh } from '../core/document/factory';
import type { ProjectDocument } from '../core/document/types';
import { runChatTurn, systemPrompt, toolSpecs } from './chat';
import { chatEndpoint, createChatClient, createMockChatClient, createOpenAIChatClient, listModels, type ChatClient, type ChatMessage, type ChatReply } from './chatClient';

function project(): ProjectDocument {
  const doc = createEmptyProject('Chat', 1);
  doc.scene.objects.push(createMesh('box', 'Card', 'card'));
  return doc;
}

/** A client that plays back scripted replies and records what it was sent. */
function scripted(replies: ChatReply[]): ChatClient & { seen: ChatMessage[][]; tools: string[][] } {
  const seen: ChatMessage[][] = [];
  const tools: string[][] = [];
  return {
    label: 'scripted',
    seen,
    tools,
    async chat(messages, specs) {
      seen.push([...messages]);
      tools.push(specs.map((s) => s.name));
      const r = replies.shift();
      if (!r) throw new Error('no more scripted replies');
      return r;
    },
  };
}
const call = (id: string, name: string, args: unknown): ChatReply => ({ content: '', model: 'm', toolCalls: [{ id, type: 'function', function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } }] });
const say = (content: string): ChatReply => ({ content, toolCalls: [], model: 'm' });

describe('chat turn loop', () => {
  it('runs multi-step tool calls on a copy and returns the final document', async () => {
    const doc = project();
    const client = scripted([call('a', 'add_scene_object', { kind: 'mesh', geometry: 'sphere', name: 'Ball' }), call('b', 'update_scene_object', { id: 'card', visible: false }), say('Added a ball and hid the card.')]);
    const steps: string[] = [];
    const r = await runChatTurn({ client, history: [], userText: 'add a ball, hide the card', doc, allowEdits: true, onStep: (s) => steps.push(s.name) });
    expect(r.reply).toBe('Added a ball and hid the card.');
    expect(r.changed).toBe(true);
    expect(steps).toEqual(['add_scene_object', 'update_scene_object']);
    expect(doc.scene.objects).toHaveLength(1); // input untouched
    expect(r.doc.scene.objects.map((o) => o.name)).toEqual(['Card', 'Ball']);
    expect(r.doc.scene.objects[0].visible).toBe(false);
    // The model saw the system prompt and the tool results.
    expect(client.seen[0][0]).toMatchObject({ role: 'system' });
    const last = client.seen[2];
    expect(last.filter((m) => m.role === 'tool')).toHaveLength(2);
    expect(r.added.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'assistant', 'tool', 'assistant']);
  });

  it('feeds tool errors back so the model can correct itself', async () => {
    const client = scripted([call('a', 'add_scene_object', { kind: 'mesh', geometry: 'pyramid' }), call('b', 'add_scene_object', { kind: 'mesh', geometry: 'cone' }), say('Added a cone.')]);
    const r = await runChatTurn({ client, history: [], userText: 'pyramid', doc: project(), allowEdits: true });
    expect(r.steps.map((s) => s.ok)).toEqual([false, true]);
    const toolMsg = client.seen[1].find((m) => m.role === 'tool') as { content: string };
    expect(JSON.parse(toolMsg.content).error).toMatch(/must be one of/);
    expect(r.doc.scene.objects.some((o) => o.geometry?.type === 'cone')).toBe(true);
  });

  it('offers only read tools and refuses writes when edits are off', async () => {
    const client = scripted([call('a', 'delete_scene_objects', { ids: ['card'] }), say('I cannot.')]);
    const r = await runChatTurn({ client, history: [], userText: 'delete it', doc: project(), allowEdits: false });
    expect(client.tools[0]).not.toContain('delete_scene_objects');
    expect(client.tools[0]).toContain('get_project_overview');
    expect(r.changed).toBe(false);
    expect(r.steps[0]).toMatchObject({ ok: false, summary: 'Refused: edits are off' });
    expect(systemPrompt(project(), false)).toMatch(/Edits are turned OFF/);
  });

  it('handles malformed arguments, the step limit and aborts', async () => {
    const bad = await runChatTurn({ client: scripted([call('a', 'add_scene_object', '{oops'), say('Sorry.')]), history: [], userText: 'x', doc: project(), allowEdits: true });
    expect(bad.steps[0]).toMatchObject({ ok: false, summary: expect.stringMatching(/not valid JSON/) });
    const loop = scripted(Array.from({ length: 5 }, (_, i) => call(`c${i}`, 'get_project_overview', {})));
    const capped = await runChatTurn({ client: loop, history: [], userText: 'x', doc: project(), allowEdits: true, maxSteps: 3 });
    expect(capped.truncated).toBe(true);
    expect(capped.steps).toHaveLength(3);
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(runChatTurn({ client: scripted([say('hi')]), history: [], userText: 'x', doc: project(), allowEdits: true, signal: ctrl.signal })).rejects.toThrow(/Stopped/);
  });

  it('trims history to start at a user message', async () => {
    const client = scripted([say('ok')]);
    const history: ChatMessage[] = [{ role: 'tool', tool_call_id: 'orphan', content: '{}' }, { role: 'user', content: 'earlier' }, { role: 'assistant', content: 'yes' }];
    await runChatTurn({ client, history, userText: 'now', doc: project(), allowEdits: true });
    expect(client.seen[0].map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
  });

  it('exposes every agent tool to the model when edits are on', () => {
    expect(toolSpecs(true).length).toBeGreaterThan(toolSpecs(false).length);
  });
});

describe('OpenAI-compatible chat client', () => {
  it('builds endpoints for Ollama, LM Studio and OpenRouter', () => {
    expect(chatEndpoint('ollama', 'http://127.0.0.1:11434')).toBe('http://127.0.0.1:11434/v1/chat/completions');
    expect(chatEndpoint('ollama', 'http://127.0.0.1:11434/v1/')).toBe('http://127.0.0.1:11434/v1/chat/completions');
    expect(chatEndpoint('openai-compatible', 'http://localhost:1234/v1')).toBe('http://localhost:1234/v1/chat/completions');
    expect(chatEndpoint('openai-compatible', 'https://openrouter.ai/api/v1')).toBe('https://openrouter.ai/api/v1/chat/completions');
  });

  it('sends tools and parses tool calls (string or object arguments)', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ model: 'qwen', choices: [{ message: { content: null, tool_calls: [{ id: 'x', type: 'function', function: { name: 'get_project_overview', arguments: {} } }, { function: { name: 'list_scene_objects', arguments: '{}' } }] } }] }), { status: 200 }),
    );
    const client = createOpenAIChatClient({ provider: 'openai-compatible', baseUrl: 'https://openrouter.ai/api/v1', model: 'qwen', apiKey: 'sk-test', fetchImpl });
    const r = await client.chat([{ role: 'user', content: 'hi' }], toolSpecs(true));
    expect(r.toolCalls.map((c) => [c.function.name, c.function.arguments])).toEqual([['get_project_overview', '{}'], ['list_scene_objects', '{}']]);
    expect(r.toolCalls[1].id).toMatch(/^call_/);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk-test');
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ model: 'qwen', tool_choice: 'auto', stream: false });
    expect(body.tools[0]).toMatchObject({ type: 'function', function: { name: 'get_project_overview' } });
  });

  it('explains HTTP errors, unreachable servers and models without tool support', async () => {
    const make = (impl: typeof fetch) => createOpenAIChatClient({ provider: 'ollama', baseUrl: 'http://127.0.0.1:11434', model: 'tiny', fetchImpl: impl });
    await expect(make(async () => new Response(JSON.stringify({ error: { message: 'registry.ollama.ai/library/tiny does not support tools' } }), { status: 400 })).chat([], [])).rejects.toThrow(/does not support tools.*tool calling/);
    await expect(make(async () => new Response('nope', { status: 401 })).chat([], [])).rejects.toThrow(/401.*API key/);
    await expect(make(async () => { throw new TypeError('Failed to fetch'); }).chat([], [])).rejects.toThrow(/Cannot reach 127\.0\.0\.1:11434/);
  });

  it('lists models from GET /models', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ data: [{ id: 'qwen2.5-7b' }, { id: 'llama-3.1-8b' }] })));
    const models = await listModels({ provider: 'openai-compatible', baseUrl: 'http://localhost:1234/v1', model: '', apiKey: '', rememberKey: false }, fetchImpl);
    expect(models).toEqual(['llama-3.1-8b', 'qwen2.5-7b']);
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe('http://localhost:1234/v1/models');
  });

  it('validates the base URL and picks the mock offline', () => {
    expect(() => createChatClient({ provider: 'openai-compatible', baseUrl: 'ftp://x', model: '', apiKey: '', rememberKey: false })).toThrow(/http/);
    expect(createChatClient({ provider: 'mock', baseUrl: '', model: '', apiKey: '', rememberKey: false }).label).toBe('Offline mock');
  });
});

describe('offline mock chat client', () => {
  it('maps simple phrases to real tool calls end to end', async () => {
    const r = await runChatTurn({ client: createMockChatClient(), history: [], userText: 'Add a red sphere', doc: project(), allowEdits: true });
    const ball = r.doc.scene.objects.find((o) => o.geometry?.type === 'sphere');
    expect(ball?.material?.color).toBe('#e5484d');
    expect(r.reply).toMatch(/Added mesh/);
    const help = await runChatTurn({ client: createMockChatClient(), history: [], userText: 'write me a poem', doc: project(), allowEdits: true });
    expect(help.reply).toMatch(/Offline mock/);
    expect(help.changed).toBe(false);
  });
});
