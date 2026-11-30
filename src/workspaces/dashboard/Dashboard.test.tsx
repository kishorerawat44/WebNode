import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Dashboard } from './Dashboard';
import { useDocumentStore } from '../../core/store/documentStore';
import { useSessionStore } from '../../core/store/sessionStore';
import type { ProjectRef, ProjectSummary, StorageBackend } from '../../core/persistence/types';
import { createEmptyProject } from '../../core/document/factory';
import type { ProjectDocument } from '../../core/document/types';

interface FakeBackendState {
  entries: Map<string, { ref: ProjectRef; doc: ProjectDocument }>;
}

function createFakeBackend(state: FakeBackendState): StorageBackend {
  return {
    kind: 'browser',
    async listProjects(): Promise<ProjectSummary[]> {
      return [...state.entries.values()].map(({ ref, doc }) => ({
        id: ref.id,
        name: ref.name,
        modified: doc.meta.updatedAt,
        counts: {
          scenes: doc.scene.objects.length,
          sections: doc.website.sections.length,
          nodes: doc.nodeGraph.nodes.length,
        },
      }));
    },
    async createProject(name: string, doc: ProjectDocument): Promise<ProjectRef> {
      const ref: ProjectRef = { id: `ref-${doc.meta.id}`, name };
      state.entries.set(ref.id, { ref, doc: JSON.parse(JSON.stringify(doc)) as ProjectDocument });
      return ref;
    },
    async openProject(ref: ProjectRef): Promise<ProjectDocument> {
      const entry = state.entries.get(ref.id);
      if (!entry) throw new Error(`Project "${ref.name}" was not found`);
      return JSON.parse(JSON.stringify(entry.doc)) as ProjectDocument;
    },
    async saveProject(ref: ProjectRef, doc: ProjectDocument): Promise<void> {
      state.entries.set(ref.id, { ref, doc: JSON.parse(JSON.stringify(doc)) as ProjectDocument });
    },
    async deleteProject(ref: ProjectRef): Promise<void> {
      state.entries.delete(ref.id);
    },
  };
}

let state: FakeBackendState;
let backend: StorageBackend;

vi.mock('../../core/persistence/backend', () => ({
  getBackend: () => backend,
}));

describe('Dashboard', () => {
  beforeEach(() => {
    state = { entries: new Map() };
    backend = createFakeBackend(state);
    useDocumentStore.setState({
      document: null,
      projectRef: null,
      dirty: false,
      saving: false,
      loadError: null,
      savedSnapshot: null,
    });
    useSessionStore.setState({ workspace: 'dashboard' });
  });

  it('shows the welcome empty state when there are no projects', async () => {
    render(<Dashboard />);
    await waitFor(() => {
      expect(screen.getByText('Welcome to NODEWEB')).toBeInTheDocument();
    });
  });

  it('creates a project through the dialog and opens the canvas', async () => {
    const user = userEvent.setup();
    render(<Dashboard />);

    await user.click(screen.getByRole('button', { name: /New Project/ }));
    const dialog = screen.getByRole('dialog', { name: 'New Project' });
    await user.type(within(dialog).getByLabelText(/Project name/), 'My First Site');
    await user.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(useDocumentStore.getState().document?.meta.name).toBe('My First Site');
    });
    expect(useSessionStore.getState().workspace).toBe('canvas');
    expect(state.entries.size).toBe(1);
  });

  it('validates an empty project name', async () => {
    const user = userEvent.setup();
    render(<Dashboard />);

    await user.click(screen.getByRole('button', { name: /New Project/ }));
    await user.click(screen.getByRole('button', { name: 'Create' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Please enter a project name.');
  });

  it('lists, searches and opens stored projects', async () => {
    const doc = createEmptyProject('Alpha Site');
    state.entries.set('ref-1', { ref: { id: 'ref-1', name: 'Alpha Site' }, doc });

    const user = userEvent.setup();
    render(<Dashboard />);

    await waitFor(() => expect(screen.getByText('Alpha Site')).toBeInTheDocument());

    // Search filters the list.
    await user.type(screen.getByLabelText(/Search projects/), 'zzz');
    expect(screen.queryByText('Alpha Site')).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText(/Search projects/));
    await user.type(screen.getByLabelText(/Search projects/), 'alpha');
    expect(screen.getByText('Alpha Site')).toBeInTheDocument();

    // Open loads the document into the store.
    await user.click(screen.getByRole('button', { name: /Open project Alpha Site/ }));
    await waitFor(() => {
      expect(useDocumentStore.getState().document).toEqual(doc);
    });
    expect(useSessionStore.getState().workspace).toBe('canvas');
  });

  it('deletes a project after confirmation', async () => {
    const doc = createEmptyProject('Doomed');
    state.entries.set('ref-2', { ref: { id: 'ref-2', name: 'Doomed' }, doc });

    const user = userEvent.setup();
    render(<Dashboard />);

    await waitFor(() => expect(screen.getByText('Doomed')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /Delete project Doomed/ }));
    await user.click(screen.getByTestId('confirm-delete'));

    await waitFor(() => {
      expect(state.entries.size).toBe(0);
    });
    expect(screen.queryByText('Doomed')).not.toBeInTheDocument();
  });
});
