import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../App';
import { handleShortcutKeyDown, isTextEntryTarget, resolveShortcut } from './useShortcuts';
import { useDocumentStore } from '../store/documentStore';
import { useSessionStore } from '../store/sessionStore';
import { browserBackend } from '../persistence/browserBackend';
import { resetStores, toastMessages } from '../../test/resetStores';

const key = (init: KeyboardEventInit) => new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });

async function openEditedProject() {
  await act(async () => {
    await useDocumentStore.getState().createProject('Shortcut Project');
  });
  act(() => useDocumentStore.getState().setProjectName('Shortcut Project edited'));
}

describe('resolveShortcut', () => {
  it.each([
    [{ key: 's', ctrlKey: true }, 'save'],
    [{ key: 'S', ctrlKey: true, shiftKey: true }, 'saveAs'],
    [{ key: 'o', ctrlKey: true }, 'open'],
    [{ key: 'n', metaKey: true }, 'newProject'],
    [{ key: 'z', ctrlKey: true }, 'undo'],
    [{ key: 'Z', ctrlKey: true, shiftKey: true }, 'redo'],
    [{ key: 'y', ctrlKey: true }, 'redo'],
    [{ key: 'G', ctrlKey: true, shiftKey: true }, 'nodeEditor'],
    [{ key: 'p', ctrlKey: true }, 'preview'],
    [{ key: 'e', ctrlKey: true }, 'export'],
    [{ key: 'Escape' }, 'deselect'],
    [{ key: 'n' }, null],
    [{ key: 's', ctrlKey: true, altKey: true }, null],
    [{ key: 'g', ctrlKey: true }, null],
  ] as [KeyboardEventInit, string | null][])('%o → %s', (init, command) => {
    expect(resolveShortcut(key(init))).toBe(command);
  });
});

describe('isTextEntryTarget', () => {
  it('recognises fields where the user types', () => {
    const text = document.createElement('input');
    const checkbox = Object.assign(document.createElement('input'), { type: 'checkbox' });
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    const child = document.createElement('span');
    editable.appendChild(child);
    const notEditable = document.createElement('div');
    notEditable.setAttribute('contenteditable', 'false');

    expect(isTextEntryTarget(text)).toBe(true);
    expect(isTextEntryTarget(document.createElement('textarea'))).toBe(true);
    expect(isTextEntryTarget(document.createElement('select'))).toBe(true);
    expect(isTextEntryTarget(child)).toBe(true);
    expect(isTextEntryTarget(checkbox)).toBe(false);
    expect(isTextEntryTarget(notEditable)).toBe(false);
    expect(isTextEntryTarget(document.createElement('button'))).toBe(false);
    expect(isTextEntryTarget(null)).toBe(false);
  });
});

describe('shortcut focus context', () => {
  beforeEach(() => {
    resetStores();
  });

  it('Ctrl+Z in the editor undoes the document', async () => {
    await openEditedProject();
    const user = userEvent.setup();
    render(<App />);
    await user.keyboard('{Control>}z{/Control}');
    expect(useDocumentStore.getState().document?.meta.name).toBe('Shortcut Project');
  });

  it('Ctrl+Z / Ctrl+Y in a text field are left to the field (document untouched)', async () => {
    await openEditedProject();
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /Dashboard/ }));
    const search = await screen.findByLabelText('Search projects');
    await user.click(search);
    await user.type(search, 'abc');

    const undo = key({ key: 'z', ctrlKey: true });
    search.dispatchEvent(undo);
    expect(undo.defaultPrevented).toBe(false); // native text undo still runs
    const redo = key({ key: 'y', ctrlKey: true });
    search.dispatchEvent(redo);
    expect(redo.defaultPrevented).toBe(false);
    expect(useDocumentStore.getState().document?.meta.name).toBe('Shortcut Project edited');
    expect(useDocumentStore.getState().canUndo).toBe(true);
  });

  it('Ctrl+P / Ctrl+E / Ctrl+Shift+G while typing never navigate away', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'File' }));
    await user.click(screen.getByRole('menuitem', { name: /New Project/ }));
    const name = await screen.findByLabelText('Project name');
    // Inside the (modal) New Project dialog:
    await user.type(name, 'My site');
    await user.keyboard('{Control>}p{/Control}{Control>}e{/Control}{Control>}{Shift>}g{/Shift}{/Control}');
    expect(useSessionStore.getState().workspace).toBe('dashboard');
    expect(name).toHaveValue('My site');
  });

  it('Ctrl+P while editing a non-modal field does nothing; outside a field it navigates', async () => {
    await openEditedProject();
    const user = userEvent.setup();
    render(<App />);
    const search = await screen.findByLabelText('Search projects');
    await user.click(search);
    await user.keyboard('{Control>}p{/Control}');
    expect(useSessionStore.getState().workspace).toBe('dashboard');

    search.blur();
    await user.keyboard('{Control>}p{/Control}');
    expect(useSessionStore.getState().workspace).toBe('preview');
  });

  it('Ctrl+S still saves while a field has focus', async () => {
    await openEditedProject();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByLabelText('Search projects'));
    await user.keyboard('{Control>}s{/Control}');
    await vi.waitFor(() => expect(useDocumentStore.getState().dirty).toBe(false));
    const stored = await browserBackend.openProject(useDocumentStore.getState().projectRef!);
    expect(stored.meta.name).toBe('Shortcut Project edited');
    expect(toastMessages()).toContain('Project saved');
  });

  it('no app command runs while a dialog is open', async () => {
    await openEditedProject();
    const user = userEvent.setup();
    render(<App />);
    act(() => useSessionStore.getState().setSettingsOpen(true));
    await screen.findByRole('dialog', { name: 'Settings' });
    await user.keyboard('{Control>}p{/Control}{Control>}z{/Control}{Control>}n{/Control}');
    expect(useSessionStore.getState().workspace).toBe('dashboard');
    expect(useDocumentStore.getState().document?.meta.name).toBe('Shortcut Project edited');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('key auto-repeat never re-triggers Ctrl+N', async () => {
    render(<App />);
    act(() => {
      window.dispatchEvent(key({ key: 'n', ctrlKey: true, repeat: true }));
    });
    expect(useSessionStore.getState().fileDialog).toBeNull();
  });

  it('Esc clears the selection outside dialogs', async () => {
    const user = userEvent.setup();
    render(<App />);
    act(() => useSessionStore.getState().select({ kind: 'object', id: 'o1' }));
    expect(screen.getByText('object: o1')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(useSessionStore.getState().selection).toBeNull();
  });
});

describe('shortcut listener lifecycle', () => {
  const added = vi.fn();
  const removed = vi.fn();
  let addSpy: ReturnType<typeof vi.spyOn>;
  let removeSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    resetStores();
    added.mockReset();
    removed.mockReset();
    const originalAdd = window.addEventListener.bind(window);
    const originalRemove = window.removeEventListener.bind(window);
    addSpy = vi.spyOn(window, 'addEventListener').mockImplementation((...args: Parameters<Window['addEventListener']>) => {
      if (args[0] === 'keydown' && args[1] === handleShortcutKeyDown) added();
      originalAdd(...args);
    });
    removeSpy = vi
      .spyOn(window, 'removeEventListener')
      .mockImplementation((...args: Parameters<Window['removeEventListener']>) => {
        if (args[0] === 'keydown' && args[1] === handleShortcutKeyDown) removed();
        originalRemove(...args);
      });
  });

  afterEach(() => {
    addSpy.mockRestore();
    removeSpy.mockRestore();
  });

  it('installs exactly one listener (even in StrictMode and across re-renders) and removes it on unmount', async () => {
    const { rerender, unmount } = render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    rerender(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    act(() => useSessionStore.getState().setWorkspace('canvas'));
    expect(added.mock.calls.length - removed.mock.calls.length).toBe(1);

    unmount();
    expect(added.mock.calls.length - removed.mock.calls.length).toBe(0);
    act(() => {
      window.dispatchEvent(key({ key: 'p', ctrlKey: true }));
    });
    expect(useSessionStore.getState().workspace).toBe('canvas');
  });
});
