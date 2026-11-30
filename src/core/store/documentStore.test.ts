import { beforeEach, describe, expect, it, vi } from 'vitest';
import { documentContentKey, resetDocumentStoreForTests, useDocumentStore } from './documentStore';
import type { ProjectRef } from '../persistence/types';
import { PersistenceError } from '../persistence/errors';
import type { WebsiteSection } from '../document/types';
import { createEmptyProject } from '../document/factory';
import { createFakeBackend, type FakeBackend } from '../../test/fakeBackend';

let backend: FakeBackend;

vi.mock('../persistence/backend', () => ({
  getBackend: () => backend,
}));

const state = () => useDocumentStore.getState();

function section(id: string): WebsiteSection {
  return {
    id,
    type: 'container',
    children: [],
    content: {},
    layout: {
      mode: 'flow',
      direction: 'column',
      wrap: false,
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
      gap: 0,
      alignItems: 'stretch',
      justifyContent: 'start',
      width: 'full',
      height: 'auto',
      visible: true,
      locked: false,
    },
    responsive: { overrides: {} },
  };
}

describe('documentStore', () => {
  beforeEach(() => {
    backend = createFakeBackend();
    resetDocumentStoreForTests();
  });

  describe('create / open', () => {
    it('creates a project and opens it with clean history', async () => {
      expect(await state().createProject('New Site')).toBe('ok');
      expect(state().document?.meta.name).toBe('New Site');
      expect(state().projectRef).not.toBeNull();
      expect(state().dirty).toBe(false);
      expect(state().canUndo).toBe(false);
      expect(backend.entries.size).toBe(1);
    });

    it('treats a cancelled location dialog as a silent no-op (not an error)', async () => {
      backend = createFakeBackend({ kind: 'tauri', removal: 'forget' });
      backend.nextPickSave = null; // user cancels the native save dialog
      expect(await state().createProject('Cancelled')).toBe('cancelled');
      expect(state().loadError).toBeNull();
      expect(state().document).toBeNull();
      expect(state().busy).toBeNull();
      expect(backend.entries.size).toBe(0);
    });

    it('creates at the chosen location on desktop and keeps the typed name', async () => {
      backend = createFakeBackend({ kind: 'tauri', removal: 'forget' });
      const path = 'C:\\Users\\Ana\\Sites\\site-file.nodeweb.json';
      backend.nextPickSave = { id: path, name: 'site-file', path };
      expect(await state().createProject('My Site')).toBe('ok');
      expect(state().projectRef).toEqual({ id: path, name: 'My Site', path });
      expect(backend.read(path).meta.name).toBe('My Site');
    });

    it('reports a failed create with the backend message', async () => {
      backend.failNext.create = new PersistenceError('storage_unavailable', 'Browser storage is full.');
      expect(await state().createProject('Full')).toBe('failed');
      expect(state().loadError).toBe('Browser storage is full.');
      expect(state().busy).toBeNull();
    });

    it('opens a stored project by reference', async () => {
      const doc = createEmptyProject('Stored');
      const ref: ProjectRef = { id: 'r1', name: 'Stored' };
      backend.put(ref, doc);
      expect(await state().openProject(ref)).toBe('ok');
      expect(state().document).toEqual(doc);
      expect(state().dirty).toBe(false);
    });

    it('keeps the current project when opening a corrupted file fails', async () => {
      await state().createProject('Current');
      const current = state().document;
      backend.put({ id: 'bad', name: 'Bad' }, '{"meta": "not an object"}');
      expect(await state().openProject({ id: 'bad', name: 'Bad' })).toBe('failed');
      expect(state().loadError).toMatch(/not a valid NODEWEB project/);
      expect(state().document).toBe(current);
    });

    it('Open… picks a file then loads it; cancelling changes nothing', async () => {
      const doc = createEmptyProject('Picked');
      backend.put({ id: 'p1', name: 'Picked' }, doc);

      backend.nextPickFile = null;
      expect(await state().openProjectFile()).toBe('cancelled');
      expect(state().document).toBeNull();
      expect(state().loadError).toBeNull();

      backend.nextPickFile = { id: 'p1', name: 'file-name' };
      expect(await state().openProjectFile()).toBe('ok');
      expect(state().document).toEqual(doc);
      expect(state().projectRef?.name).toBe('Picked');
    });

    it('rejects a second file operation while one is in flight (no duplicate dialogs)', async () => {
      const first = state().createProject('One');
      const second = state().createProject('Two');
      expect(await second).toBe('unavailable');
      expect(await first).toBe('ok');
      expect(backend.calls.filter((c) => c === 'create')).toHaveLength(1);
    });
  });

  describe('history and dirty state', () => {
    it('updateDocument mutates the document, marks dirty, and is undoable', async () => {
      await state().createProject('Editable');
      state().updateDocument((doc) => {
        doc.website.sections.push(section('sec1'));
      });
      expect(state().document?.website.sections).toHaveLength(1);
      expect(state().dirty).toBe(true);
      expect(state().canUndo).toBe(true);

      state().undo();
      expect(state().document?.website.sections).toHaveLength(0);
      expect(state().canRedo).toBe(true);

      state().redo();
      expect(state().document?.website.sections).toHaveLength(1);
    });

    it('a no-op edit creates no history entry and does not mark dirty', async () => {
      await state().createProject('Same');
      const before = state().document;
      state().setProjectName('Same');
      state().updateDocument(() => {});
      expect(state().canUndo).toBe(false);
      expect(state().dirty).toBe(false);
      expect(state().document).toBe(before);
    });

    it('undoing back to the saved content is clean; redoing away is dirty again', async () => {
      await state().createProject('Clean');
      state().setProjectName('Edited');
      expect(state().dirty).toBe(true);
      state().undo();
      expect(state().dirty).toBe(false);
      state().redo();
      expect(state().dirty).toBe(true);
    });

    it('redoing to the saved content after a save is clean (timestamps ignored)', async () => {
      await state().createProject('Doc');
      state().setProjectName('Saved name');
      expect(await state().saveProject()).toBe('ok');
      state().undo();
      expect(state().dirty).toBe(true);
      state().redo();
      expect(state().dirty).toBe(false);
    });

    it('save, open and create never add undo entries', async () => {
      await state().createProject('No history');
      await state().saveProject();
      expect(state().canUndo).toBe(false);
      backend.put({ id: 'other', name: 'Other' }, createEmptyProject('Other'));
      state().setProjectName('Edited');
      expect(state().canUndo).toBe(true);
      await state().openProject({ id: 'other', name: 'Other' });
      expect(state().canUndo).toBe(false);
      expect(state().canRedo).toBe(false);
    });
  });

  describe('save', () => {
    it('clears the dirty flag and persists the latest document', async () => {
      await state().createProject('Saveable');
      state().setProjectName('Renamed');
      expect(state().dirty).toBe(true);
      expect(await state().saveProject()).toBe('ok');
      expect(state().dirty).toBe(false);
      expect(backend.read(state().projectRef!.id).meta.name).toBe('Renamed');
    });

    it('is unavailable (not an error) when no project is open', async () => {
      expect(await state().saveProject()).toBe('unavailable');
      expect(state().loadError).toBeNull();
      expect(backend.calls).not.toContain('save');
    });

    it('keeps the document dirty and reports the error when the write fails', async () => {
      await state().createProject('Fails');
      state().setProjectName('Unsaved');
      backend.failNext.save = new PersistenceError('permission_denied', 'No permission to write here.');
      expect(await state().saveProject()).toBe('failed');
      expect(state().dirty).toBe(true);
      expect(state().loadError).toBe('No permission to write here.');
      expect(state().busy).toBeNull();
    });

    it('keeps edits made while a save is in flight', async () => {
      await state().createProject('Racing');
      state().setProjectName('Saved version');
      const release = backend.holdSave();
      const saving = state().saveProject();
      expect(state().busy).toBe('saving');
      state().setProjectName('Newer edit');
      release();
      expect(await saving).toBe('ok');
      expect(state().document?.meta.name).toBe('Newer edit');
      expect(state().dirty).toBe(true);
      expect(backend.read(state().projectRef!.id).meta.name).toBe('Saved version');
    });

    it('savedKey matches the persisted content after save', async () => {
      await state().createProject('Snapshot');
      await state().saveProject();
      expect(state().savedKey).toBe(documentContentKey(state().document!));
    });
  });

  describe('save as', () => {
    it('writes to a new reference and leaves the original untouched', async () => {
      await state().createProject('Original');
      const originalRef = state().projectRef!;
      backend.nextPickSave = { id: 'copy-ref', name: 'Copy' };

      expect(await state().saveProjectAs('Copy')).toBe('ok');
      expect(state().projectRef).toEqual({ id: 'copy-ref', name: 'Copy' });
      expect(state().document?.meta.name).toBe('Copy');
      expect(state().dirty).toBe(false);
      expect(backend.read('copy-ref').meta.name).toBe('Copy');
      expect(backend.read(originalRef.id).meta.name).toBe('Original');
    });

    it('adds no history entry, and undo cannot resurrect the old name', async () => {
      await state().createProject('Original');
      state().updateDocument((doc) => {
        doc.website.sections.push(section('s1'));
      });
      backend.nextPickSave = { id: 'copy-ref', name: 'Copy' };
      await state().saveProjectAs('Copy');

      // One undo entry (the section edit) — Save As did not add one.
      state().undo();
      expect(state().document?.website.sections).toHaveLength(0);
      expect(state().document?.meta.name).toBe('Copy');
      expect(state().canUndo).toBe(false);
      state().redo();
      expect(state().document?.meta.name).toBe('Copy');
      expect(state().dirty).toBe(false);
    });

    it('drops undo steps that only changed the old name', async () => {
      await state().createProject('Original');
      state().setProjectName('Renamed');
      backend.nextPickSave = { id: 'copy-ref', name: 'Copy' };
      await state().saveProjectAs('Copy');
      expect(state().canUndo).toBe(false);
      expect(state().document?.meta.name).toBe('Copy');
    });

    it('cancelling changes nothing', async () => {
      await state().createProject('Original');
      state().setProjectName('Edited');
      const before = { ...state() };
      backend.nextPickSave = null;
      expect(await state().saveProjectAs('Copy')).toBe('cancelled');
      expect(state().projectRef).toEqual(before.projectRef);
      expect(state().document).toBe(before.document);
      expect(state().dirty).toBe(true);
      expect(state().canUndo).toBe(true);
      expect(state().loadError).toBeNull();
    });

    it('a failed write keeps the old location and dirty state', async () => {
      await state().createProject('Original');
      state().setProjectName('Edited');
      const ref = state().projectRef;
      backend.nextPickSave = { id: 'copy-ref', name: 'Copy' };
      backend.failNext.save = new PersistenceError('io', 'Disk full');
      expect(await state().saveProjectAs()).toBe('failed');
      expect(state().projectRef).toEqual(ref);
      expect(state().document?.meta.name).toBe('Edited');
      expect(state().dirty).toBe(true);
    });

    it('desktop Save As takes the chosen file name as the project name', async () => {
      backend = createFakeBackend({ kind: 'tauri', removal: 'forget' });
      const first = '/home/ana/a.nodeweb.json';
      backend.nextPickSave = { id: first, name: 'a', path: first };
      await state().createProject('A');
      const second = '/home/ana/Copy of A.nodeweb.json';
      backend.nextPickSave = { id: second, name: 'Copy of A', path: second };
      expect(await state().saveProjectAs()).toBe('ok');
      expect(state().projectRef?.path).toBe(second);
      expect(state().document?.meta.name).toBe('Copy of A');
    });
  });

  it('closeProject clears the document and history', async () => {
    await state().createProject('Closable');
    state().setProjectName('Edited');
    state().closeProject();
    expect(state().document).toBeNull();
    expect(state().projectRef).toBeNull();
    expect(state().canUndo).toBe(false);
    expect(state().dirty).toBe(false);
  });
});
