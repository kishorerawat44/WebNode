import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { useDocumentStore } from '../core/store/documentStore';
import { useSessionStore } from '../core/store/sessionStore';
import { browserBackend } from '../core/persistence/browserBackend';
import { resetStores, toastMessages } from '../test/resetStores';

/** Create and open a project through the real store + browser backend. */
async function openNewProject(name: string) {
  await act(async () => {
    await useDocumentStore.getState().createProject(name);
  });
}

describe('Shell', () => {
  beforeEach(() => {
    resetStores();
  });

  it('renders the brand, workspace tabs and status bar', () => {
    render(<App />);
    expect(screen.getByText('NODEWEB')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Workspaces' })).toBeInTheDocument();
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.getByText('No selection')).toBeInTheDocument();
  });

  it('switches workspaces via the top-bar tabs', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /3D/ }));
    expect(screen.getByTestId('workspace-area')).toHaveTextContent('3D Viewport');

    await user.click(screen.getByRole('button', { name: /Nodes/ }));
    expect(screen.getByTestId('workspace-area')).toHaveTextContent('Node Editor');
  });

  it('opens the New Project dialog with Ctrl+N', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.keyboard('{Control>}n{/Control}');
    expect(await screen.findByRole('dialog', { name: 'New Project' })).toBeInTheDocument();
  });

  it('closes the New Project dialog with Esc', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.keyboard('{Control>}n{/Control}');
    await screen.findByRole('dialog', { name: 'New Project' });
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'New Project' })).not.toBeInTheDocument();
  });

  it('Ctrl+N never stacks dialogs and does not reopen after the Dashboard remounts', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.keyboard('{Control>}n{/Control}');
    await screen.findByRole('dialog', { name: 'New Project' });
    await user.keyboard('{Control>}n{/Control}');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);

    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: /Canvas/ }));
    await user.click(screen.getByRole('button', { name: /Dashboard/ }));
    await screen.findByText('No projects yet — create your first project.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('works from the editor: Ctrl+N shows the dialog without leaving the workspace', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /Canvas/ }));
    await user.keyboard('{Control>}n{/Control}');
    expect(await screen.findByRole('dialog', { name: 'New Project' })).toBeInTheDocument();
    expect(useSessionStore.getState().workspace).toBe('canvas');
  });

  it('undo/redo buttons reflect history after a document edit', async () => {
    await openNewProject('History Test');
    const user = userEvent.setup();
    render(<App />);

    const undoButton = screen.getByRole('button', { name: 'Undo (Ctrl+Z)' });
    expect(undoButton).toBeDisabled();
    expect(undoButton).toHaveAttribute('title', 'Undo (Ctrl+Z) — nothing to undo');

    act(() => {
      useDocumentStore.getState().setProjectName('Renamed');
    });
    expect(undoButton).toBeEnabled();

    await user.click(undoButton);
    expect(useDocumentStore.getState().document?.meta.name).toBe('History Test');

    await user.click(screen.getByRole('button', { name: 'Redo (Ctrl+Y)' }));
    expect(useDocumentStore.getState().document?.meta.name).toBe('Renamed');
  });

  describe('project rename (top bar)', () => {
    it('commits one undoable edit on Enter and marks the project unsaved', async () => {
      await openNewProject('Before');
      const user = userEvent.setup();
      render(<App />);
      await user.click(screen.getByRole('button', { name: /Rename project/ }));
      const input = screen.getByRole('textbox', { name: 'Project name' });
      await user.clear(input);
      await user.type(input, 'After{Enter}');
      expect(useDocumentStore.getState().document?.meta.name).toBe('After');
      expect(useDocumentStore.getState().dirty).toBe(true);
      expect(screen.getAllByText('Unsaved changes').length).toBeGreaterThan(0);

      await user.keyboard('{Control>}z{/Control}');
      expect(useDocumentStore.getState().document?.meta.name).toBe('Before');
      expect(useDocumentStore.getState().dirty).toBe(false);
      expect(useDocumentStore.getState().canUndo).toBe(false);
    });

    it('Ctrl+Z and Ctrl+P while editing the name act on the field, not the app', async () => {
      await openNewProject('Typed');
      act(() => useDocumentStore.getState().setProjectName('Typed 2'));
      const user = userEvent.setup();
      render(<App />);
      await user.click(screen.getByRole('button', { name: /Rename project/ }));
      const input = screen.getByRole('textbox', { name: 'Project name' });
      await user.keyboard('{Control>}z{/Control}{Control>}p{/Control}');
      expect(useDocumentStore.getState().document?.meta.name).toBe('Typed 2');
      expect(useSessionStore.getState().workspace).toBe('dashboard');
      expect(input).toHaveFocus();
    });

    it('Esc cancels and an empty or unchanged name is not an edit', async () => {
      await openNewProject('Stable');
      const user = userEvent.setup();
      render(<App />);
      await user.click(screen.getByRole('button', { name: /Rename project/ }));
      await user.type(screen.getByRole('textbox', { name: 'Project name' }), 'xyz{Escape}');
      expect(useDocumentStore.getState().document?.meta.name).toBe('Stable');

      await user.click(screen.getByRole('button', { name: /Rename project/ }));
      await user.clear(screen.getByRole('textbox', { name: 'Project name' }));
      await user.keyboard('{Enter}');
      await user.click(screen.getByRole('button', { name: /Rename project/ }));
      await user.keyboard('{Enter}');
      expect(useDocumentStore.getState().document?.meta.name).toBe('Stable');
      expect(useDocumentStore.getState().canUndo).toBe(false);
    });
  });

  it('Ctrl+Shift+G focuses the Node Editor workspace', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.keyboard('{Control>}{Shift>}g{/Shift}{/Control}');
    expect(useSessionStore.getState().workspace).toBe('nodeEditor');
  });

  describe('File menu', () => {
    it('lists the file commands and explains why project commands are disabled', async () => {
      const user = userEvent.setup();
      render(<App />);
      await user.click(screen.getByRole('button', { name: 'File' }));
      const menu = screen.getByRole('menu', { name: 'File' });
      const items = within(menu).getAllByRole('menuitem');
      expect(items.map((item) => item.textContent)).toEqual([
        'New Project…Ctrl+N',
        'Open…Ctrl+O',
        'Import Project Package…',
        'SaveCtrl+S',
        'Save As…Ctrl+Shift+S',
        'Close Project',
        'Settings…',
      ]);
      expect(within(menu).getByRole('menuitem', { name: /^SaveCtrl\+S$/ })).toBeDisabled();
      expect(within(menu).getByRole('menuitem', { name: /^Save As/ })).toBeDisabled();
      expect(within(menu).getByRole('menuitem', { name: /^New Project/ })).toBeEnabled();
      expect(within(menu).getByText('Save, Save As and Close need an open project.')).toBeInTheDocument();
      expect(document.activeElement).toBe(items[0]);

      await user.keyboard('{Escape}');
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'File' }));
    });

    it('Save writes the open project and updates the status', async () => {
      await openNewProject('Menu Save');
      act(() => useDocumentStore.getState().setProjectName('Menu Save 2'));
      const user = userEvent.setup();
      render(<App />);
      expect(screen.getAllByText('Unsaved changes').length).toBeGreaterThan(0);
      await user.click(screen.getByRole('button', { name: 'File' }));
      await user.click(screen.getByRole('menuitem', { name: /^SaveCtrl\+S/ }));
      await waitFor(() => expect(useDocumentStore.getState().dirty).toBe(false));
      expect(screen.getByText('All changes saved')).toBeInTheDocument();
      const stored = await browserBackend.openProject(useDocumentStore.getState().projectRef!);
      expect(stored.meta.name).toBe('Menu Save 2');
    });

    it('Save As (browser) asks for a name and makes the copy the open project', async () => {
      await openNewProject('Original');
      const originalRef = useDocumentStore.getState().projectRef!;
      const user = userEvent.setup();
      render(<App />);
      await user.click(screen.getByRole('button', { name: 'File' }));
      await user.click(screen.getByRole('menuitem', { name: /Save As/ }));
      const dialog = await screen.findByRole('dialog', { name: 'Save Project As' });
      const input = within(dialog).getByLabelText('New project name');
      expect(input).toHaveValue('Original copy');
      await user.clear(input);
      await user.type(input, 'Second{Enter}');

      await waitFor(() => expect(useDocumentStore.getState().document?.meta.name).toBe('Second'));
      expect(useDocumentStore.getState().projectRef?.id).not.toBe(originalRef.id);
      expect(useDocumentStore.getState().canUndo).toBe(false);
      expect((await browserBackend.openProject(originalRef)).meta.name).toBe('Original');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe('unsaved-changes guard', () => {
    async function renderDirty() {
      await openNewProject('Dirty');
      act(() => useDocumentStore.getState().setProjectName('Dirty edited'));
      const user = userEvent.setup();
      render(<App />);
      return user;
    }

    it('Cancel keeps the project and does not continue', async () => {
      const user = await renderDirty();
      await user.keyboard('{Control>}n{/Control}');
      const prompt = await screen.findByRole('alertdialog', { name: 'Unsaved changes' });
      expect(prompt).toHaveTextContent('“Dirty edited” has unsaved changes. Save them before creating a new project?');
      await user.click(within(prompt).getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(useDocumentStore.getState().dirty).toBe(true);
    });

    it('Don’t Save continues without saving', async () => {
      const user = await renderDirty();
      const ref = useDocumentStore.getState().projectRef!;
      await user.keyboard('{Control>}n{/Control}');
      await user.click(await screen.findByRole('button', { name: 'Don’t Save' }));
      expect(await screen.findByRole('dialog', { name: 'New Project' })).toBeInTheDocument();
      expect((await browserBackend.openProject(ref)).meta.name).toBe('Dirty');
    });

    it('Save saves first, then continues', async () => {
      const user = await renderDirty();
      const ref = useDocumentStore.getState().projectRef!;
      await user.keyboard('{Control>}n{/Control}');
      await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Save' }));
      expect(await screen.findByRole('dialog', { name: 'New Project' })).toBeInTheDocument();
      expect((await browserBackend.openProject(ref)).meta.name).toBe('Dirty edited');
    });

    it('guards Close Project and returns to the Dashboard after Don’t Save', async () => {
      const user = await renderDirty();
      act(() => useSessionStore.getState().setWorkspace('canvas'));
      await user.click(screen.getByRole('button', { name: 'File' }));
      await user.click(screen.getByRole('menuitem', { name: 'Close Project' }));
      await user.click(await screen.findByRole('button', { name: 'Don’t Save' }));
      await waitFor(() => expect(useDocumentStore.getState().document).toBeNull());
      expect(useSessionStore.getState().workspace).toBe('dashboard');
    });

    it('blocks a browser unload only while there are unsaved changes', async () => {
      await renderDirty();
      const dirtyEvent = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(dirtyEvent);
      expect(dirtyEvent.defaultPrevented).toBe(true);

      await act(async () => {
        await useDocumentStore.getState().saveProject();
      });
      const cleanEvent = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(cleanEvent);
      expect(cleanEvent.defaultPrevented).toBe(false);
    });
  });

  it('Ctrl+S without an open project does nothing (no false "Save failed")', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.keyboard('{Control>}s{/Control}');
    expect(toastMessages()).toEqual([]);
  });

  it('the bottom dock shows its panel and never navigates the main workspace', async () => {
    render(<App />);
    const dock = screen.getByTestId('bottom-dock');
    expect(within(dock).getByTestId('validation-panel')).toBeInTheDocument();
    expect(within(dock).queryByRole('tab')).not.toBeInTheDocument();
    expect(within(dock).queryByText('Timeline')).not.toBeInTheDocument();
    expect(within(dock).getByText('Open a project to see validation results.')).toBeInTheDocument();
    expect(useSessionStore.getState().workspace).toBe('dashboard');
  });

  it('shows human labels, not internal ids or placeholder versions', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.queryByText(/schema v—/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /3D/ }));
    expect(screen.queryByText(/viewport3d/)).not.toBeInTheDocument();
    expect(within(screen.getByRole('complementary', { name: 'Presets' })).getByText(/Open or create a project to use presets/)).toBeInTheDocument();
  });

  it('the right dock tabs expose the active tab', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByRole('tab', { name: 'Properties' })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: 'Outline' }));
    expect(screen.getByRole('tab', { name: 'Outline' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Properties' })).toHaveAttribute('aria-selected', 'false');
  });
});
