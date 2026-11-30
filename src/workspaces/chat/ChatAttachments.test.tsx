import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useDocumentStore } from '../../core/store/documentStore';
import { resetBlobStoreForTests } from '../../core/assets/assetStore';
import { importFiles } from '../../core/assets/assetLibrary';
import { createFakeBackend, type FakeBackend } from '../../test/fakeBackend';
import { resetStores } from '../../test/resetStores';
import { resetAISettingsForTests, useAISettings } from '../../ai/aiSettings';
import { ChatPanel, resetChatForTests, useChatStore } from './ChatPanel';
import { buildAttachmentMessage, MAX_ATTACHED_TEXT, type Attachment } from './attachments';
import { glb, png } from '../../test/assetFixtures';

let backend: FakeBackend;
vi.mock('../../core/persistence/backend', () => ({ getBackend: () => backend }));

const file = (name: string, bytes: Uint8Array | string) => new File([bytes as BlobPart], name);
const assets = () => useDocumentStore.getState().document!.assets;

beforeEach(async () => {
  backend = createFakeBackend();
  resetStores();
  resetBlobStoreForTests();
  resetAISettingsForTests();
  resetChatForTests();
  await act(async () => {
    await useDocumentStore.getState().createProject('Attach');
  });
});

describe('Chat attachments', () => {
  it('imports images/models into the library, reads documents, and sends both to the AI', async () => {
    const user = userEvent.setup({ applyAccept: false });
    act(() => useAISettings.getState().update({ provider: 'openai-compatible', baseUrl: 'http://localhost:1234/v1', model: 'vision' }));
    const bodies: { messages: { role: string; content: unknown }[] }[] = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_u, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ choices: [{ message: { content: 'I see a cafe photo.' } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    render(<ChatPanel />);
    await user.upload(screen.getByTestId('chat-file-input'), [
      file('cafe.png', png(800, 600)),
      file('robot.glb', glb({ asset: { version: '2.0' }, animations: [{ name: 'Wave' }] })),
      file('about.md', '# Bean There\nOpen 7am'),
    ]);
    const tray = await screen.findByLabelText('Attachments');
    await waitFor(() => expect(within(tray).getAllByTestId('chat-file-chip')).toHaveLength(3));
    expect(assets().map((a) => a.name)).toEqual(['cafe.png', 'robot.glb']);

    await user.type(screen.getByLabelText('Message the assistant'), 'Build my site{Enter}');
    await waitFor(() => expect(screen.getByTestId('chat-assistant')).toHaveTextContent('I see a cafe photo.'));
    const user0 = bodies[0].messages.find((m) => m.role === 'user')!;
    const parts = user0.content as { type: string; text?: string; image_url?: { url: string } }[];
    expect(parts[0].text).toContain('Build my site');
    expect(parts[0].text).toContain(`cafe.png (image asset id ${assets()[0].id}, 800×600px)`);
    expect(parts[0].text).toContain('animation clips: Wave');
    expect(parts[0].text).toContain('--- Document: about.md ---\n# Bean There\nOpen 7am');
    expect(parts[1].image_url!.url).toMatch(/^data:image\/png;base64,/);
    // The sent message shows its files; the tray is empty; history keeps text only.
    expect(within(screen.getByTestId('chat-user')).getAllByTestId('chat-file-chip')).toHaveLength(3);
    expect(screen.queryByLabelText('Attachments')).toBeNull();
    expect(typeof useChatStore.getState().history[0].content).toBe('string');
    fetchSpy.mockRestore();
  });

  it('reuses duplicates, reports unsupported files, and attaches from the library', async () => {
    const user = userEvent.setup({ applyAccept: false });
    await act(async () => {
      await importFiles([file('logo.png', png(64, 64))]);
    });
    render(<ChatPanel />);
    await user.upload(screen.getByTestId('chat-file-input'), [file('copy.png', png(64, 64)), file('notes.rtf', '{\\rtf1}')]);
    await waitFor(() => expect(screen.getByText(/Already in the Assets library \(reused\): copy.png/)).toBeInTheDocument());
    expect(screen.getByTestId('chat-error')).toHaveTextContent(/notes.rtf/);
    expect(assets()).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Remove copy.png' }));
    expect(screen.queryByLabelText('Attachments')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Attach from Assets library' }));
    const picker = screen.getByRole('dialog', { name: 'Attach from Assets library' });
    await user.click(within(picker).getByRole('button', { name: /logo.png/ }));
    expect(within(screen.getByLabelText('Attachments')).getByText('logo.png')).toBeInTheDocument();
    expect(within(picker).getByRole('button', { name: /logo.png/ })).toBeDisabled();
  });

  it('caps document text and notes what was cut or missing', async () => {
    const atts: Attachment[] = [
      { key: 'a', kind: 'document', name: 'big.txt', text: 'x'.repeat(MAX_ATTACHED_TEXT - 10), truncated: false },
      { key: 'b', kind: 'document', name: 'more.txt', text: 'y'.repeat(100), truncated: false },
      { key: 'c', kind: 'asset', assetId: 'gone', name: 'gone.png' },
    ];
    const m = await buildAttachmentMessage('Hi', atts, []);
    expect(m.text.match(/y/g)?.length).toBe(10);
    expect(m.notes.join(' ')).toMatch(/more.txt” was too long/);
    expect(m.notes.join(' ')).toMatch(/No longer in the library: gone.png/);
    expect(m.images).toEqual([]);
  });
});
