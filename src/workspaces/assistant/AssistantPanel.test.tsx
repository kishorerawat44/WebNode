import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useDocumentStore } from '../../core/store/documentStore';
import { createMesh } from '../../core/document/factory';
import { createGraphNode } from '../../engine/graphOps';
import { createFakeBackend, type FakeBackend } from '../../test/fakeBackend';
import { resetStores, toastMessages } from '../../test/resetStores';
import { resetAISettingsForTests } from '../../ai/aiSettings';
import { AssistantPanel } from './AssistantPanel';
import { RightDock } from '../../shell/RightDock';

let backend: FakeBackend;
vi.mock('../../core/persistence/backend', () => ({ getBackend: () => backend }));

const PROMPT = 'On click, tilt the card to a random rotation between -15 and 15 degrees and smooth it.';

beforeEach(async () => {
  backend = createFakeBackend();
  resetStores();
  resetAISettingsForTests();
  await act(async () => {
    await useDocumentStore.getState().createProject('AI Panel');
  });
  act(() =>
    useDocumentStore.getState().updateDocument((d) => {
      d.scene.objects.push(createMesh('box', 'Card', 'card'));
      d.nodeGraph.nodes.push(createGraphNode('logic.number', {}, { x: 0, y: 0 }, 'existing'));
    }),
  );
});

describe('AI assistant panel', () => {
  it('generates with the mock provider, reviews, applies as one undo step', async () => {
    const user = userEvent.setup();
    render(<AssistantPanel />);
    await user.type(screen.getByLabelText('Prompt'), PROMPT);
    await user.click(screen.getByRole('button', { name: /Generate/ }));
    await waitFor(() => expect(screen.getByTestId('ai-proposal')).toBeInTheDocument());
    expect(document.querySelector('[data-stage="validate"]')).toHaveAttribute('data-status', 'done');
    // Nothing applied before approval.
    expect(useDocumentStore.getState().document!.nodeGraph.nodes).toHaveLength(1);

    await user.click(screen.getByRole('radio', { name: /Replace the whole graph/ }));
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
    await user.click(screen.getByRole('radio', { name: /Add to the current graph/ }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));

    const g = useDocumentStore.getState().document!.nodeGraph;
    expect(g.nodes.map((n) => n.id)).toContain('existing');
    const sink = g.nodes.find((n) => n.type === 'output.setProperty');
    expect(sink?.params).toMatchObject({ object: 'card', property: 'rotation.y' });
    expect(toastMessages().join(' ')).toMatch(/Applied/);

    act(() => useDocumentStore.getState().undo());
    expect(useDocumentStore.getState().document!.nodeGraph.nodes.map((n) => n.id)).toEqual(['existing']);
  });

  it('shows validation failures and applies nothing for unsupported prompts', async () => {
    const user = userEvent.setup();
    render(<AssistantPanel />);
    await user.type(screen.getByLabelText('Prompt'), 'write me a poem about the sea');
    await user.click(screen.getByRole('button', { name: /Generate/ }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/Nothing was applied/));
    expect(screen.queryByTestId('ai-proposal')).toBeNull();
    expect(useDocumentStore.getState().document!.nodeGraph.nodes).toHaveLength(1);
  });

  it('settings: switches provider and tests the connection', async () => {
    const user = userEvent.setup();
    render(<AssistantPanel />);
    await user.click(screen.getByRole('button', { name: 'AI settings' }));
    await user.click(screen.getByRole('button', { name: 'Test connection' }));
    await waitFor(() => expect(screen.getByTestId('ai-test-result')).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('AI service'), 'openai');
    expect(screen.getByLabelText('API key')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('AI base URL')).toHaveAttribute('placeholder', 'https://api.openai.com/v1');
  });

  it('is reachable as the AI tab of the right dock (lazy loaded)', async () => {
    const user = userEvent.setup();
    render(<RightDock />);
    await user.click(screen.getByRole('tab', { name: 'AI' }));
    expect(await screen.findByTestId('assistant-panel')).toBeInTheDocument();
  });
});
