import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useDocumentStore } from '../../core/store/documentStore';
import { createFakeBackend, type FakeBackend } from '../../test/fakeBackend';
import { resetStores } from '../../test/resetStores';
import { resetAISettingsForTests, useAISettings } from '../../ai/aiSettings';
import { ChatPanel, resetChatForTests } from './ChatPanel';
import { RightDock } from '../../shell/RightDock';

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
    await user.click(screen.getByRole('button', { name: 'LM Studio' }));
    expect(useAISettings.getState()).toMatchObject({ provider: 'openai-compatible', baseUrl: 'http://localhost:1234/v1' });
    await user.click(screen.getByRole('button', { name: 'OpenRouter' }));
    expect(useAISettings.getState()).toMatchObject({ baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' });
    expect(screen.getByLabelText('API key')).toBeInTheDocument();
  });
});
