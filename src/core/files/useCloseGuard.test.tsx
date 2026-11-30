import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type * as TauriCore from '@tauri-apps/api/core';

/**
 * Desktop close guard: simulate the Tauri runtime (isTauri + window API)
 * and fire a close request through the registered handler.
 */
const destroy = vi.fn(async () => {});
let closeHandler: ((event: { preventDefault: () => void }) => Promise<void>) | null = null;
const unlisten = vi.fn();

vi.mock('@tauri-apps/api/core', async (importOriginal) => ({
  ...(await importOriginal<typeof TauriCore>()),
  isTauri: () => true,
}));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    onCloseRequested: async (handler: typeof closeHandler) => {
      closeHandler = handler;
      return unlisten;
    },
    destroy,
  }),
}));

const { App } = await import('../../App');
const { useDocumentStore } = await import('../store/documentStore');
const { createFakeBackend } = await import('../../test/fakeBackend');
const { resetStores } = await import('../../test/resetStores');

const backend = createFakeBackend({ kind: 'tauri', removal: 'forget' });
vi.mock('../persistence/backend', () => ({ getBackend: () => backend }));

/** Fire a window close request; returns whether it was prevented. */
async function requestClose(): Promise<boolean> {
  let prevented = false;
  await act(async () => {
    const pending = closeHandler!({ preventDefault: () => (prevented = true) });
    await Promise.resolve();
    void pending;
  });
  return prevented;
}

describe('desktop close guard', () => {
  beforeEach(async () => {
    resetStores();
    destroy.mockClear();
    closeHandler = null;
    const path = '/home/ana/g.nodeweb.json';
    backend.nextPickSave = { id: path, name: 'g', path };
    await act(async () => {
      await useDocumentStore.getState().createProject('Guarded');
    });
  });
  afterEach(() => vi.clearAllMocks());

  it('lets the window close normally when everything is saved', async () => {
    render(<App />);
    expect(closeHandler).not.toBeNull();
    expect(await requestClose()).toBe(false);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('prevents the close with unsaved changes; Cancel keeps the window open', async () => {
    act(() => useDocumentStore.getState().setProjectName('Edited'));
    const user = userEvent.setup();
    render(<App />);
    expect(await requestClose()).toBe(true);
    const prompt = await screen.findByRole('alertdialog', { name: 'Unsaved changes' });
    expect(prompt).toHaveTextContent('before closing NODEWEB?');
    await user.click(within(prompt).getByRole('button', { name: 'Cancel' }));
    expect(destroy).not.toHaveBeenCalled();
  });

  it('destroys the window after Save succeeds', async () => {
    act(() => useDocumentStore.getState().setProjectName('Edited'));
    const user = userEvent.setup();
    render(<App />);
    await requestClose();
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Save' }));
    await vi.waitFor(() => expect(destroy).toHaveBeenCalledTimes(1));
    expect(backend.read('/home/ana/g.nodeweb.json').meta.name).toBe('Edited');
  });

  it('keeps the window open when the save fails', async () => {
    act(() => useDocumentStore.getState().setProjectName('Edited'));
    backend.failNext.save = new Error('disk full');
    const user = userEvent.setup();
    render(<App />);
    await requestClose();
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Save' }));
    await vi.waitFor(() => expect(useDocumentStore.getState().loadError).toBe('disk full'));
    expect(destroy).not.toHaveBeenCalled();
  });

  it('removes the listener on unmount', () => {
    const { unmount } = render(<App />);
    return vi.waitFor(() => {
      unmount();
      expect(unlisten).toHaveBeenCalled();
    });
  });
});
