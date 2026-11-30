import { describe, expect, it } from 'vitest';
import { createEmptyProject } from '../core/document/factory';
import { isVisionUnsupported, runChatTurn, systemPrompt } from './chat';
import { ChatError, createOpenAIChatClient, hasImages, messageText, toAnthropicMessages, toOpenAIMessages, withoutImages, type ChatClient, type ChatMessage, type ContentPart } from './chatClient';

const img: ContentPart = { type: 'image', mime: 'image/jpeg', data: 'QUJD', name: 'cafe.jpg' };
const multi: ChatMessage = { role: 'user', content: [{ type: 'text', text: 'Use my photo' }, img] };

describe('multimodal messages', () => {
  it('converts image parts to the OpenAI and Anthropic formats', () => {
    expect(toOpenAIMessages([multi])).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'Use my photo' }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,QUJD' } }] },
    ]);
    expect(toAnthropicMessages([{ role: 'system', content: 'S' }, multi]).messages).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'Use my photo' }, { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'QUJD' } }] },
    ]);
    expect(toOpenAIMessages([{ role: 'user', content: 'plain' }])).toEqual([{ role: 'user', content: 'plain' }]);
  });

  it('can strip images to text', () => {
    expect(hasImages([multi])).toBe(true);
    expect(withoutImages([multi])).toEqual([{ role: 'user', content: 'Use my photo\n[image: cafe.jpg]' }]);
    expect(hasImages(withoutImages([multi]))).toBe(false);
    expect(messageText(null)).toBe('');
  });

  it('sends images over the OpenAI-compatible wire', async () => {
    let body: { messages: unknown[] } | undefined;
    const client = createOpenAIChatClient({
      provider: 'openai-compatible',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o',
      apiKey: 'sk-test',
      fetchImpl: (async (_u: string, init: RequestInit) => {
        body = JSON.parse(String(init.body));
        return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
      }) as typeof fetch,
    });
    await client.chat([multi], []);
    expect(JSON.stringify(body!.messages)).toContain('data:image/jpeg;base64,QUJD');
  });

  it('recognises “model cannot read images” errors only', () => {
    expect(isVisionUnsupported(new ChatError('Invalid content type. image_url is only supported by certain models.', 400))).toBe(true);
    expect(isVisionUnsupported(new ChatError('This model does not support vision', 400))).toBe(true);
    expect(isVisionUnsupported(new ChatError('Invalid API key', 401))).toBe(false);
    expect(isVisionUnsupported(new ChatError('rate limited', 429))).toBe(false);
  });
});

describe('chat turn with attachments', () => {
  it('sends images in the first request and keeps history text-only', async () => {
    const seen: ChatMessage[][] = [];
    const client: ChatClient = { label: 't', chat: async (m) => (seen.push(m.slice()), { content: 'Nice photo.', toolCalls: [], model: 'm' }) };
    const r = await runChatTurn({ client, history: [], userText: 'Put my photo in the hero', attachments: [img], doc: createEmptyProject('P', 1), allowEdits: true });
    const sent = seen[0][seen[0].length - 1];
    expect(sent).toEqual({ role: 'user', content: [{ type: 'text', text: 'Put my photo in the hero' }, img] });
    expect(r.added[0]).toEqual({ role: 'user', content: 'Put my photo in the hero\n[image: cafe.jpg]' });
    expect(r.imagesDropped).toBe(false);
  });

  it('retries without images when the model rejects them and tells the user', async () => {
    const seen: ChatMessage[][] = [];
    const notices: string[] = [];
    const client: ChatClient = {
      label: 't',
      chat: async (m) => {
        seen.push(m.slice());
        if (hasImages(m)) throw new ChatError('image input is not supported for this model', 400);
        return { content: 'Done without seeing it.', toolCalls: [], model: 'm' };
      },
    };
    const r = await runChatTurn({ client, history: [], userText: 'Hi', attachments: [img], doc: createEmptyProject('P', 1), allowEdits: true, onNotice: (n) => notices.push(n) });
    expect(seen).toHaveLength(2);
    expect(hasImages(seen[1])).toBe(false);
    expect(r.reply).toBe('Done without seeing it.');
    expect(r.imagesDropped).toBe(true);
    expect(notices[0]).toMatch(/cannot read images/);
  });

  it('does not hide other errors', async () => {
    const client: ChatClient = { label: 't', chat: async () => Promise.reject(new ChatError('Invalid API key', 401)) };
    await expect(runChatTurn({ client, history: [], userText: 'Hi', attachments: [img], doc: createEmptyProject('P', 1), allowEdits: true })).rejects.toThrow('Invalid API key');
  });

  it('lists the asset library and the user-assets rule in the system prompt', () => {
    const doc = createEmptyProject('P', 1);
    doc.assets.push({ id: 'asset_r', name: 'robot.glb', kind: 'model', mime: 'model/gltf-binary', size: 1, hash: 'h', createdAt: 1, animations: ['Wave'], bounds: { min: [0, 0, 0], max: [1, 2, 1] } });
    const p = systemPrompt(doc, true, false);
    expect(p).toContain('robot.glb (model, id asset_r, 1×2×1 m, clips: Wave)');
    expect(p).toMatch(/USER ASSETS come first/);
    expect(systemPrompt(createEmptyProject('E', 1), true, false)).toContain('Asset library: empty.');
  });
});
