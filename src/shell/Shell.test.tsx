import { describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { useDocumentStore } from '../core/store/documentStore';
import { useSessionStore } from '../core/store/sessionStore';
import { createEmptyProject } from '../core/document/factory';

describe('Shell', () => {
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
    expect(screen.getByRole('dialog', { name: 'New Project' })).toBeInTheDocument();
  });

  it('closes the New Project dialog with Esc', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.keyboard('{Control>}n{/Control}');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'New Project' })).not.toBeInTheDocument();
  });

  it('undo/redo buttons reflect history after a document edit', async () => {
    act(() => {
      useDocumentStore.setState({
        document: createEmptyProject('History Test'),
        projectRef: { id: 'r1', name: 'History Test' },
        dirty: false,
        savedSnapshot: null,
      });
    });
    const user = userEvent.setup();
    render(<App />);

    const undoButton = screen.getByRole('button', { name: /Undo/ });
    expect(undoButton).toBeDisabled();

    // A mutation pushes history, enabling undo.
    act(() => {
      useDocumentStore.getState().setProjectName('Renamed');
    });
    expect(undoButton).toBeEnabled();

    await user.click(undoButton);
    expect(useDocumentStore.getState().document?.meta.name).toBe('History Test');

    const redoButton = screen.getByRole('button', { name: /Redo/ });
    await user.click(redoButton);
    expect(useDocumentStore.getState().document?.meta.name).toBe('Renamed');
  });

  it('Ctrl+Shift+G focuses the Node Editor workspace', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.keyboard('{Control>}{Shift>}g{/Shift}{/Control}');
    expect(useSessionStore.getState().workspace).toBe('nodeEditor');
  });
});
