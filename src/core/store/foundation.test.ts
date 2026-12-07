/**
 * Phase A foundation tests: gesture edits, whole-document replace, the
 * format-upgrade path, multi-selection + pruning, crash recovery,
 * autosave, duplicate, and the browser v1 backup.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDocumentStoreForTests, useDocumentStore, UPGRADE_NOTICE } from './documentStore';
import { useSessionStore } from './sessionStore';
import { useToastStore } from './toastStore';
import { autosaveTick, clearRecovery, installStoreSync, pruneSelection, readRecovery, RECOVERY_KEY } from './sync';
import { createMesh } from '../document/factory';
import { createFakeBackend, type FakeBackend } from '../../test/fakeBackend';
import { browserBackend, putRawEntryForTests, resetBrowserStoreForTests, V1_BACKUP_SUFFIX } from '../persistence/browserBackend';
import { duplicateStoredProject } from '../files/fileActions';
import v1Fixture from '../document/fixtures/v1-objects-parents.json';

let backend: FakeBackend;
vi.mock('../persistence/backend', () => ({ getBackend: () => backend }));

const docs = () => useDocumentStore.getState();

beforeEach(async () => {
  backend = createFakeBackend();
  resetDocumentStoreForTests();
  useSessionStore.getState().select(null);
  localStorage.clear();
  await docs().createProject('Foundation');
});

describe('gesture edits', () => {
  it('a drag with many previews makes exactly one undo step', () => {
    docs().updateDocument((d) => void d.scene.objects.push(createMesh('box', 'Cube', 'c1')));
    docs().beginEdit('Move');
    for (let i = 1; i <= 50; i++) docs().previewEdit((d) => void (d.scene.objects[0].position.x = i / 10));
    expect(docs().document?.scene.objects[0].position.x).toBe(5);
    docs().commitEdit();
    docs().undo();
    expect(docs().document?.scene.objects[0].position.x).toBe(0);
    docs().redo();
    expect(docs().document?.scene.objects[0].position.x).toBe(5);
  });

  it('cancel restores the start and leaves no history', () => {
    const before = docs().document;
    docs().beginEdit('Scrub');
    docs().previewEdit((d) => void (d.meta.name = 'Temp'));
    docs().cancelEdit();
    expect(docs().document).toBe(before);
    expect(docs().canUndo).toBe(false);
  });

  it('a gesture that ends where it started adds no undo step', () => {
    docs().beginEdit('Nothing');
    docs().previewEdit((d) => void (d.meta.name = 'X'));
    docs().previewEdit((d) => void (d.meta.name = 'Foundation'));
    docs().commitEdit();
    expect(docs().canUndo).toBe(false);
    expect(docs().dirty).toBe(false);
  });

  it('undo during an open gesture commits it first', () => {
    docs().beginEdit('Rename');
    docs().previewEdit((d) => void (d.meta.name = 'Renamed'));
    docs().undo();
    expect(docs().document?.meta.name).toBe('Foundation');
    expect(docs().canRedo).toBe(true);
  });
});

describe('replaceDocument', () => {
  it('replaces content as one undoable edit and keeps the project id', () => {
    const id = docs().document!.meta.id;
    const other = structuredClone(docs().document!);
    other.meta.id = 'someone-else';
    other.scene.objects.push(createMesh('sphere', 'Ball', 'b1'));
    docs().replaceDocument(other);
    expect(docs().document?.meta.id).toBe(id);
    expect(docs().document?.scene.objects).toHaveLength(1);
    docs().undo();
    expect(docs().document?.scene.objects).toHaveLength(0);
  });
});

describe('format upgrade (§8.3)', () => {
  it('opening a v1 project shows the upgrade notice, never autosaves it, and saves v2 without the marker', async () => {
    backend.put({ id: 'old', name: 'Objects' }, JSON.stringify(v1Fixture));
    expect(await docs().openProject({ id: 'old', name: 'Objects' })).toBe('ok');
    expect(useToastStore.getState().toasts.map((t) => t.message)).toContain(UPGRADE_NOTICE);
    expect(docs().document?.meta.migratedFrom).toBe(1);
    expect(docs().dirty).toBe(false);

    docs().updateDocument((d) => void (d.meta.name = 'Edited'));
    expect(await autosaveTick()).toBe(false); // must be saved explicitly once
    expect(await docs().saveProject()).toBe('ok');
    const written = JSON.parse(backend.entries.get('old')!.json);
    expect(written.meta.schemaVersion).toBe(3);
    expect(written.meta.migratedFrom).toBeUndefined();
    expect(docs().document?.meta.migratedFrom).toBeUndefined();
    expect(docs().dirty).toBe(false);
  });

  it('browser storage keeps a v1 backup entry before the first v2 save', async () => {
    resetBrowserStoreForTests();
    await putRawEntryForTests({ id: 'p1', name: 'Old Site' }, JSON.stringify(v1Fixture));
    const doc = await browserBackend.openProject({ id: 'p1', name: 'Old Site' });
    await browserBackend.saveProject({ id: 'p1', name: 'Old Site' }, doc);
    const list = await browserBackend.listProjects();
    const backup = list.find((p) => p.id === `p1${V1_BACKUP_SUFFIX}`);
    expect(backup?.name).toBe('Old Site (v1 backup)');
    const reopened = await browserBackend.openProject({ id: `p1${V1_BACKUP_SUFFIX}`, name: 'b' });
    expect(reopened.meta.migratedFrom).toBe(1); // the backup still holds the original v1 bytes
    // A second save does not overwrite the backup.
    await browserBackend.saveProject({ id: 'p1', name: 'Old Site' }, doc);
    expect((await browserBackend.listProjects()).filter((p) => p.id.endsWith(V1_BACKUP_SUFFIX))).toHaveLength(1);
  });
});

describe('selection', () => {
  it('toggles and selects many of one kind; another kind replaces', () => {
    const s = useSessionStore.getState;
    s().select({ kind: 'object', id: 'a' });
    s().toggleSelect({ kind: 'object', id: 'b' });
    expect(s().selected).toEqual(['a', 'b']);
    expect(s().selection).toEqual({ kind: 'object', id: 'b' });
    s().toggleSelect({ kind: 'object', id: 'b' });
    expect(s().selected).toEqual(['a']);
    s().toggleSelect({ kind: 'node', id: 'n' });
    expect(s().selected).toEqual(['n']);
    s().selectMany('object', ['x', 'y', 'x']);
    expect(s().selected).toEqual(['x', 'y']);
  });

  it('prunes ids that no longer exist after a document change', () => {
    docs().updateDocument((d) => {
      d.scene.objects.push(createMesh('box', 'A', 'a'), createMesh('box', 'B', 'b'));
    });
    useSessionStore.getState().selectMany('object', ['a', 'b']);
    docs().updateDocument((d) => void (d.scene.objects = d.scene.objects.filter((o) => o.id !== 'b')));
    pruneSelection(docs().document);
    expect(useSessionStore.getState().selected).toEqual(['a']);
  });
});

describe('crash recovery and autosave', () => {
  let uninstall: () => void;
  beforeEach(() => {
    vi.useFakeTimers();
    uninstall = installStoreSync(100);
  });
  afterEach(() => {
    uninstall();
    vi.useRealTimers();
    clearRecovery();
  });

  it('snapshots unsaved changes and clears the snapshot on save', async () => {
    docs().updateDocument((d) => void (d.meta.name = 'Unsaved'));
    vi.advanceTimersByTime(150);
    const snap = readRecovery();
    expect(snap?.ref.id).toBe(docs().projectRef?.id);
    expect(JSON.parse(snap!.json).meta.name).toBe('Unsaved');
    await docs().saveProject();
    expect(localStorage.getItem(RECOVERY_KEY)).toBeNull();
  });

  it('autosave saves a dirty project and skips a clean one', async () => {
    expect(await autosaveTick()).toBe(false);
    docs().updateDocument((d) => void (d.meta.name = 'Auto'));
    expect(await autosaveTick()).toBe(true);
    expect(docs().dirty).toBe(false);
    expect(backend.read(docs().projectRef!.id).meta.name).toBe('Auto');
  });
});

describe('duplicate project', () => {
  it('creates a copy with a new id and name', async () => {
    await docs().saveProject();
    const ref = docs().projectRef!;
    expect(await duplicateStoredProject(ref)).toBe('ok');
    const copies = [...backend.entries.values()].filter((e) => e.ref.id !== ref.id);
    expect(copies).toHaveLength(1);
    const copy = JSON.parse(copies[0].json);
    expect(copy.meta.name).toBe('Foundation copy');
    expect(copy.meta.id).not.toBe(docs().document?.meta.id);
  });
});
