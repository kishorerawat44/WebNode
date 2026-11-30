/**
 * Preview: when the project has 3D objects but the page has no 3D Scene
 * element, a hint explains why nothing 3D is shown and adds one on request.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useDocumentStore } from '../../core/store/documentStore';
import { createCamera, createMesh } from '../../core/document/factory';
import { createFakeBackend, type FakeBackend } from '../../test/fakeBackend';
import { resetStores, toastMessages } from '../../test/resetStores';
import { addElement } from '../../website/elementOps';
import { PreviewWorkspace } from './PreviewWorkspace';

let backend: FakeBackend;
vi.mock('../../core/persistence/backend', () => ({ getBackend: () => backend }));

const docs = () => useDocumentStore.getState();
const page = () => docs().document!.website.pages[0];

beforeEach(async () => {
  backend = createFakeBackend();
  resetStores();
  await act(async () => {
    await docs().createProject('Preview');
  });
});

describe('preview: 3D scene placement hint', () => {
  it('explains a missing 3D Scene element and adds one as one undo step', async () => {
    act(() =>
      docs().updateDocument((d) => {
        d.scene.objects.push(createMesh('box', 'Cube', 'cube'), createCamera('Camera', 'cam'));
        addElement(d.website.pages[0], 'section', null).name = 'Text only';
      }),
    );
    const user = userEvent.setup();
    render(<PreviewWorkspace />);
    const hint = await screen.findByTestId('preview-scene-hint');
    expect(hint).toHaveTextContent('Your 3D scene (1 object) is not on this page');

    await user.click(screen.getByRole('button', { name: 'Add 3D Scene to this page' }));
    expect(page().elements.filter((e) => e.type === 'scene3d')).toHaveLength(1);
    expect(toastMessages().join(' ')).toMatch(/Added a 3D Scene/);
    await waitFor(() => expect(screen.queryByTestId('preview-scene-hint')).toBeNull());
    expect(screen.getByTestId('preview-frame')).toBeInTheDocument();

    act(() => docs().undo());
    expect(page().elements.some((e) => e.type === 'scene3d')).toBe(false);
  });

  it('shows no hint without 3D objects, or when the page already has a 3D Scene', async () => {
    const { unmount } = render(<PreviewWorkspace />);
    expect(screen.queryByTestId('preview-scene-hint')).toBeNull();
    unmount();
    act(() =>
      docs().updateDocument((d) => {
        d.scene.objects.push(createMesh('sphere', 'Ball', 'ball'));
        const s = addElement(d.website.pages[0], 'section', null);
        addElement(d.website.pages[0], 'scene3d', s.id);
      }),
    );
    render(<PreviewWorkspace />);
    expect(await screen.findByTestId('preview-frame')).toBeInTheDocument();
    expect(screen.queryByTestId('preview-scene-hint')).toBeNull();
  });
});
