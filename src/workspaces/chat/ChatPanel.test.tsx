import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useDocumentStore } from '../../core/store/documentStore';
import { createFakeBackend, type FakeBackend } from '../../test/fakeBackend';
import { resetStores } from '../../test/resetStores';
import { resetAISettingsForTests, useAISettings } from '../../ai/aiSettings';
import { ChatPanel, resetChatForTests, useChatStore, WEBSITE_PROMPT } from './ChatPanel';
import { useErrorLog } from '../../diagnostics/errorLog';
import { RightDock } from '../../shell/RightDock';
import { PROVIDER_PRESETS } from '../../ai/providers';

let backend: FakeBackend;
vi.mock('../../core/persistence/backend', () => ({ getBackend: () => backend }));

beforeEach(async () => {
  backend = createFakeBackend();
  resetStores();
  resetAISettingsForTests();
  resetChatForTests();
  await act(async () => {
    await useDocumentStore.getState().createProject('Chat Panel');
  });
});

const objects = () => useDocumentStore.getState().document!.scene.objects;

describe('Chat panel', () => {
  it('edits the project through tools with the offline mock, as one undo step', async () => {
    const user = userEvent.setup();
    render(<ChatPanel />);
    expect(screen.getByText(/Offline mock — no AI model/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Message the assistant'), 'add a blue torus{Enter}');
    await waitFor(() => expect(screen.getByText(/one undo step/)).toBeInTheDocument());
    expect(screen.getByTestId('chat-user')).toHaveTextContent('add a blue torus');
    expect(screen.getByTestId('chat-tool-step')).toHaveTextContent('add_scene_object');
    expect(screen.getByTestId('chat-assistant')).toHaveTextContent(/Added mesh “Torus”/);
    expect(objects()).toHaveLength(1);
    expect(objects()[0].material?.color).toBe('#3e63dd');
    act(() => useDocumentStore.getState().undo());
    expect(objects()).toHaveLength(0);
  });

  it('only reads the project when “Allow edits” is off', async () => {
    const user = userEvent.setup();
    render(<ChatPanel />);
    await user.click(screen.getByLabelText('Allow edits'));
    await user.type(screen.getByLabelText('Message the assistant'), 'add a cube');
    await user.click(screen.getByRole('button', { name: /Send/ }));
    await waitFor(() => expect(screen.getByTestId('chat-assistant')).toBeInTheDocument());
    expect(screen.getByTestId('chat-tool-step')).toHaveTextContent(/Refused: edits are off/);
    expect(objects()).toHaveLength(0);
  });

  it('shows provider errors instead of failing silently', async () => {
    const user = userEvent.setup();
    act(() => useAISettings.getState().update({ provider: 'openai-compatible', baseUrl: 'http://localhost:1234/v1', model: 'local' }));
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    render(<ChatPanel />);
    await user.type(screen.getByLabelText('Message the assistant'), 'hello{Enter}');
    await waitFor(() => expect(screen.getByTestId('chat-error')).toHaveTextContent(/Cannot reach localhost:1234/));
    fetchSpy.mockRestore();
    // The failure is in the bug-report log and the report is one click away.
    expect(useErrorLog.getState().entries).toEqual([expect.objectContaining({ source: 'ai', message: expect.stringMatching(/Cannot reach localhost:1234/) })]);
    await user.click(within(screen.getByTestId('chat-error')).getByRole('button', { name: /Create bug report/ }));
    expect(useErrorLog.getState().open).toBe(true);
  });

  it('starts a website build from the template; the Web toggle controls internet tools', async () => {
    const user = userEvent.setup();
    render(<ChatPanel />);
    await user.click(screen.getByRole('button', { name: /Build a website/ }));
    expect((screen.getByLabelText('Message the assistant') as HTMLTextAreaElement).value).toBe(WEBSITE_PROMPT);
    expect(screen.getByLabelText(/Web/)).toBeChecked();
    await user.click(screen.getByLabelText(/Web/));
    expect(useChatStore.getState().web).toBe(false);
    await user.click(screen.getByLabelText('Allow edits'));
    expect(screen.getByRole('button', { name: /Build a website/ })).toBeDisabled();
  });

  it('does not apply AI changes if the user edited the project meanwhile', async () => {
    const user = userEvent.setup();
    act(() => useAISettings.getState().update({ provider: 'openai-compatible', baseUrl: 'http://localhost:1234/v1', model: 'local' }));
    const replies = [
      { choices: [{ message: { content: null, tool_calls: [{ id: 'a', type: 'function', function: { name: 'add_scene_object', arguments: '{"kind":"mesh"}' } }] } }] },
      { choices: [{ message: { content: 'Added a cube.' } }] },
    ];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      // The user edits while the model is "thinking".
      useDocumentStore.getState().setProjectName('Renamed meanwhile');
      return new Response(JSON.stringify(replies.shift()), { status: 200 });
    });
    render(<ChatPanel />);
    await user.type(screen.getByLabelText('Message the assistant'), 'add a cube{Enter}');
    await waitFor(() => expect(screen.getByTestId('chat-error')).toHaveTextContent(/NOT applied/));
    expect(objects()).toHaveLength(0);
    expect(useDocumentStore.getState().document!.meta.name).toBe('Renamed meanwhile');
    fetchSpy.mockRestore();
  });

  it('is a tab in the right dock with provider presets', async () => {
    const user = userEvent.setup();
    render(<RightDock />);
    await user.click(screen.getByRole('tab', { name: 'Chat' }));
    expect(await screen.findByTestId('chat-panel')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Chat AI settings' }));
    const service = screen.getByLabelText('AI service');
    // Every catalog entry is offered, grouped local / cloud / other.
    expect(within(service).getAllByRole('option').map((o) => o.textContent)).toEqual(PROVIDER_PRESETS.map((p) => p.label));
    await user.selectOptions(service, 'lmstudio');
    expect(useAISettings.getState()).toMatchObject({ preset: 'lmstudio', provider: 'openai-compatible', baseUrl: 'http://localhost:1234/v1' });
    expect(screen.queryByLabelText('API key')).toBeNull(); // local server: no key
    await user.selectOptions(service, 'openrouter');
    expect(useAISettings.getState()).toMatchObject({ baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' });
    await user.type(screen.getByLabelText('API key'), 'sk-or-1');
    await user.selectOptions(service, 'anthropic');
    expect(useAISettings.getState()).toMatchObject({ provider: 'anthropic', apiKey: '' }); // keys never cross services
    expect(screen.getByTestId('ai-preset-notes')).toHaveTextContent('console.anthropic.com');
    await user.selectOptions(service, 'openrouter');
    expect(useAISettings.getState().apiKey).toBe('sk-or-1');
  });

  it('tests tool calling for the Chat and shows the MCP config for other AI apps', async () => {
    const user = userEvent.setup();
    act(() => useAISettings.getState().selectPreset('lmstudio'));
    act(() => useAISettings.getState().update({ model: 'qwen2.5-7b-instruct' }));
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ model: 'qwen2.5-7b-instruct', choices: [{ message: { content: null, tool_calls: [{ id: '1', type: 'function', function: { name: 'ping', arguments: '{}' } }] } }] })),
    );
    render(<ChatPanel />);
    expect(screen.getByText(/LM Studio · qwen2.5-7b-instruct/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Chat AI settings' }));
    await user.click(screen.getByRole('button', { name: 'Test connection' }));
    await waitFor(() => expect(screen.getByTestId('ai-test-result')).toHaveTextContent(/Tool calling works/));
    const body = JSON.parse((fetchSpy.mock.calls[0][1] as RequestInit).body as string);
    expect(body.tools[0].function.name).toBe('ping');
    fetchSpy.mockRestore();
    await user.click(screen.getByRole('button', { name: /Use NODEWEB from other AI apps/ }));
    const config = JSON.parse(screen.getByTestId('mcp-config').textContent!);
    expect(config.mcpServers.nodeweb).toMatchObject({ command: 'node' });
    expect(config.mcpServers.nodeweb.args).toContain('--project');
    expect(screen.getByText(/browser storage, which MCP cannot reach/)).toBeInTheDocument();
  });

  it('offers a connect button while on the offline mock', async () => {
    const user = userEvent.setup();
    render(<ChatPanel />);
    await user.click(screen.getByRole('button', { name: 'Connect an AI…' }));
    expect(screen.getByLabelText('AI service')).toBeInTheDocument();
  });
});
