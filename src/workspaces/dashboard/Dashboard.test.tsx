import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Dashboard } from './Dashboard';
import { FileDialogs } from '../../shell/FileDialogs';
import { useDocumentStore } from '../../core/store/documentStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { PersistenceError } from '../../core/persistence/errors';
import { createEmptyProject } from '../../core/document/factory';
import { createFakeBackend, type FakeBackend } from '../../test/fakeBackend';
import { resetStores, toastMessages } from '../../test/resetStores';

let backend: FakeBackend;

vi.mock('../../core/persistence/backend', () => ({
  getBackend: () => backend,
}));

function renderDashboard() {
  return render(
    <>
      <Dashboard />
      <FileDialogs />
    </>,
  );
}

describe('Dashboard', () => {
  beforeEach(() => {
    backend = createFakeBackend();
    resetStores();
  });

  it('shows a loading skeleton, then the empty state with the design copy', async () => {
    renderDashboard();
    expect(screen.getByTestId('dashboard-loading')).toHaveAttribute('aria-busy', 'true');
    expect(await screen.findByText('No projects yet — create your first project.')).toBeInTheDocument();
    expect(screen.queryByTestId('dashboard-loading')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create your first project/ })).toBeEnabled();
  });

  it('warns when the backend reports volatile storage, and only then', async () => {
    const { unmount } = renderDashboard();
    await screen.findByText('No projects yet — create your first project.');
    expect(screen.queryByTestId('storage-notice')).not.toBeInTheDocument();
    unmount();

    backend.storageNotice = () => 'Projects are kept only until this tab is closed.';
    renderDashboard();
    expect(await screen.findByTestId('storage-notice')).toHaveTextContent('kept only until this tab is closed');
  });

  it('shows an error state with a working Retry', async () => {
    backend.failNext.list = new PersistenceError('storage_unavailable', 'Browser storage failed: blocked');
    backend.put({ id: 'r', name: 'Back' }, createEmptyProject('Back'));
    const user = userEvent.setup();
    renderDashboard();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load projects: Browser storage failed: blocked');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Back')).toBeInTheDocument();
  });

  it('creates a project through the dialog and opens the canvas', async () => {
    const user = userEvent.setup();
    renderDashboard();

    await user.click(await screen.findByRole('button', { name: /New Project/ }));
    const dialog = await screen.findByRole('dialog', { name: 'New Project' });
    await user.type(within(dialog).getByLabelText(/Project name/), 'My First Site');
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(useDocumentStore.getState().document?.meta.name).toBe('My First Site');
    });
    expect(useSessionStore.getState().workspace).toBe('canvas');
    expect(backend.entries.size).toBe(1);
    expect(screen.queryByRole('dialog', { name: 'New Project' })).not.toBeInTheDocument();
  });

  it('validates an empty project name', async () => {
    const user = userEvent.setup();
    renderDashboard();

    await user.click(await screen.findByRole('button', { name: /New Project/ }));
    const dialog = await screen.findByRole('dialog', { name: 'New Project' });
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Please enter a project name.');
    expect(backend.calls).not.toContain('create');
  });

  it('keeps the New dialog open without an error when the desktop location dialog is cancelled', async () => {
    backend = createFakeBackend({ kind: 'tauri', removal: 'forget' });
    backend.nextPickSave = null;
    const user = userEvent.setup();
    renderDashboard();

    await user.click(await screen.findByRole('button', { name: /New Project/ }));
    const dialog = await screen.findByRole('dialog', { name: 'New Project' });
    expect(within(dialog).getByText(/choose the folder and file name/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Project name/), 'Desk');
    await user.click(within(dialog).getByRole('button', { name: 'Choose Location…' }));

    await waitFor(() => expect(backend.calls).toContain('pickSave'));
    expect(screen.getByRole('dialog', { name: 'New Project' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    expect(useDocumentStore.getState().document).toBeNull();
  });

  it('lists, searches and opens stored projects', async () => {
    const doc = createEmptyProject('Alpha Site');
    backend.put({ id: 'ref-1', name: 'Alpha Site' }, doc);

    const user = userEvent.setup();
    renderDashboard();

    expect(await screen.findByText('Alpha Site')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Search projects/), 'zzz');
    expect(screen.queryByText('Alpha Site')).not.toBeInTheDocument();
    expect(screen.getByText(/No projects match/)).toBeInTheDocument();

    await user.clear(screen.getByLabelText(/Search projects/));
    await user.type(screen.getByLabelText(/Search projects/), 'alpha');
    expect(screen.getByText('Alpha Site')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Open project Alpha Site/ }));
    await waitFor(() => {
      expect(useDocumentStore.getState().document).toEqual(doc);
    });
    expect(useSessionStore.getState().workspace).toBe('canvas');
  });

  it('labels counts with the real document collections', async () => {
    const doc = createEmptyProject('Counted');
    doc.nodeGraph.nodes.push({ id: 'n', type: 'x', typeVersion: 1, category: 'logic', params: {}, position: { x: 0, y: 0 }, collapsed: false });
    backend.put({ id: 'c', name: 'Counted' }, doc);
    renderDashboard();
    expect(await screen.findByTestId('project-counts')).toHaveTextContent('0 objects · 0 elements · 1 node');
    expect(screen.queryByText(/scenes/)).not.toBeInTheDocument();
  });

  it('keeps unreadable projects listed with the reason', async () => {
    backend.put({ id: 'bad', name: 'Damaged' }, '{ not json');
    renderDashboard();
    expect(await screen.findByText('Damaged')).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(/Can’t be read: .*not valid JSON/);
  });

  it('Open… opens a picked file; cancel does nothing; a corrupt file shows the reason', async () => {
    const user = userEvent.setup();
    backend.put({ id: 'f', name: 'Picked' }, createEmptyProject('Picked'));
    backend.put({ id: 'bad', name: 'Bad' }, '{"meta": 1}');
    renderDashboard();
    await screen.findByText('Picked');
    const openButton = screen.getAllByRole('button', { name: /Open…/ })[0];

    backend.nextPickFile = null;
    await user.click(openButton);
    await waitFor(() => expect(backend.calls).toContain('pickFile'));
    expect(useDocumentStore.getState().document).toBeNull();
    expect(toastMessages()).toEqual([]);

    backend.nextPickFile = { id: 'bad', name: 'Bad' };
    await user.click(openButton);
    await waitFor(() => expect(toastMessages()[0]).toMatch(/not a valid NODEWEB project/));
    expect(useDocumentStore.getState().document).toBeNull();

    backend.nextPickFile = { id: 'f', name: 'Picked' };
    await user.click(openButton);
    await waitFor(() => expect(useDocumentStore.getState().document?.meta.name).toBe('Picked'));
    expect(useSessionStore.getState().workspace).toBe('canvas');
  });

  it('deletes a browser project after confirmation', async () => {
    backend.put({ id: 'ref-2', name: 'Doomed' }, createEmptyProject('Doomed'));
    const user = userEvent.setup();
    renderDashboard();

    await screen.findByText('Doomed');
    await user.click(screen.getByRole('button', { name: /Delete project Doomed/ }));
    const confirm = screen.getByRole('alertdialog', { name: 'Delete project?' });
    expect(confirm).toHaveTextContent('permanently deleted from browser storage');
    await user.click(within(confirm).getByTestId('confirm-delete'));

    await waitFor(() => expect(backend.entries.size).toBe(0));
    expect(screen.queryByText('Doomed')).not.toBeInTheDocument();
  });

  it('cannot delete the project that is currently open', async () => {
    backend.put({ id: 'open-1', name: 'Busy' }, createEmptyProject('Busy'));
    await useDocumentStore.getState().openProject({ id: 'open-1', name: 'Busy' });
    renderDashboard();
    await screen.findByText('Busy');
    const remove = screen.getByRole('button', { name: /Delete project Busy/ });
    expect(remove).toBeDisabled();
    expect(remove).toHaveAttribute('title', 'Close this project before deleting it');
  });

  it('desktop removal only forgets the recent entry and says the file stays', async () => {
    backend = createFakeBackend({ kind: 'tauri', removal: 'forget' });
    const path = 'C:\\Users\\Ana\\Keep.nodeweb.json';
    backend.put({ id: path, name: 'Keep', path }, createEmptyProject('Keep'));
    const user = userEvent.setup();
    renderDashboard();

    expect(await screen.findByText(path)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Remove Keep from recent projects/ }));
    const confirm = screen.getByRole('alertdialog', { name: 'Remove from recent projects?' });
    expect(confirm).toHaveTextContent(`The project file stays on disk at ${path}`);
    await user.click(within(confirm).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(backend.calls).toContain('remove'));
    expect(toastMessages()).toContain('Removed “Keep” from recent projects');
  });
});
