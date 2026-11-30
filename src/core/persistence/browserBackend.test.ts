import { beforeEach, describe, expect, it } from 'vitest';
import { browserBackend, putRawEntryForTests, resetBrowserStoreForTests } from './browserBackend';
import { PersistenceError } from './errors';
import { createEmptyProject } from '../document/factory';
import { serializeDocument } from '../document/serialize';

/** Resolve the hidden file input the backend creates, then act on it. */
async function withFileInput(act: (input: HTMLInputElement) => void): Promise<void> {
  await Promise.resolve();
  const input = document.querySelector<HTMLInputElement>('[data-testid="project-file-input"]');
  if (!input) throw new Error('file input not created');
  act(input);
}

function choose(input: HTMLInputElement, file: File) {
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new Event('change'));
}

describe('browserBackend (memory store — jsdom has no IndexedDB)', () => {
  it('reports volatile storage when IndexedDB is unavailable', () => {
    // vitest.setup leaves indexedDB undefined, so the memory store is used.
    expect(browserBackend.storageNotice?.()).toMatch(/kept only until this tab is closed/);
  });

  beforeEach(() => {
    resetBrowserStoreForTests();
  });

  it('reports its kind and that removal deletes', () => {
    expect(browserBackend.kind).toBe('browser');
    expect(browserBackend.removal).toBe('delete');
  });

  it('creates, lists, opens, saves and removes projects', async () => {
    const doc = createEmptyProject('Browser Project');
    const ref = await browserBackend.createProject(doc.meta.name, doc);
    expect(ref).not.toBeNull();
    expect(ref!.path).toBeUndefined();

    const list = await browserBackend.listProjects();
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe('Browser Project');
    expect(list[0].counts).toEqual({ objects: 0, elements: 0, nodes: 0 });

    expect(await browserBackend.openProject(ref!)).toEqual(doc);

    doc.meta.name = 'Renamed Project';
    await browserBackend.saveProject(ref!, doc);
    expect((await browserBackend.openProject(ref!)).meta.name).toBe('Renamed Project');
    expect((await browserBackend.listProjects())[0].name).toBe('Renamed Project');

    await browserBackend.removeProject(ref!);
    expect(await browserBackend.listProjects()).toHaveLength(0);
  });

  it('rejects opening a missing project with a not_found PersistenceError', async () => {
    const error = await browserBackend.openProject({ id: 'missing', name: 'Missing' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PersistenceError);
    expect((error as PersistenceError).kind).toBe('not_found');
  });

  it('keeps damaged entries listed with a reason instead of failing the whole list', async () => {
    const good = createEmptyProject('Good');
    await browserBackend.createProject('Good', good);
    await putRawEntryForTests({ id: 'broken', name: 'Broken' }, '{ not json');

    const list = await browserBackend.listProjects();
    expect(list).toHaveLength(2);
    const broken = list.find((p) => p.id === 'broken')!;
    expect(broken.counts).toBeNull();
    expect(broken.unavailableReason).toMatch(/damaged/);

    const error = await browserBackend.openProject({ id: 'broken', name: 'Broken' }).catch((e: unknown) => e);
    expect((error as PersistenceError).kind).toBe('invalid_document');
  });

  it('Open… imports a valid project file chosen in the file picker', async () => {
    const doc = createEmptyProject('Imported');
    const picking = browserBackend.pickProjectFile();
    await withFileInput((input) => {
      expect(input.accept).toContain('.nodeweb.json');
      choose(input, new File([serializeDocument(doc)], 'Imported.nodeweb.json', { type: 'application/json' }));
    });
    const ref = await picking;
    expect(ref?.name).toBe('Imported');
    expect(await browserBackend.openProject(ref!)).toEqual(doc);
    expect(document.querySelector('[data-testid="project-file-input"]')).toBeNull();
  });

  it('Open… resolves null when the picker is cancelled', async () => {
    const picking = browserBackend.pickProjectFile();
    await withFileInput((input) => input.dispatchEvent(new Event('cancel')));
    expect(await picking).toBeNull();
    expect(await browserBackend.listProjects()).toHaveLength(0);
  });

  it('Open… rejects a corrupted file with a helpful error and stores nothing', async () => {
    const picking = browserBackend.pickProjectFile();
    await withFileInput((input) => choose(input, new File(['{"meta": 42}'], 'broken.nodeweb.json')));
    const error = await picking.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PersistenceError);
    expect((error as PersistenceError).kind).toBe('invalid_document');
    expect((error as Error).message).toMatch(/broken\.nodeweb\.json.*not a valid NODEWEB project/);
    expect(await browserBackend.listProjects()).toHaveLength(0);
  });

  it('Open… rejects files over the size limit without reading them', async () => {
    const picking = browserBackend.pickProjectFile();
    await withFileInput((input) => {
      const file = new File(['{}'], 'huge.nodeweb.json');
      Object.defineProperty(file, 'size', { value: 65 * 1024 * 1024 });
      choose(input, file);
    });
    const error = await picking.catch((e: unknown) => e);
    expect((error as PersistenceError).kind).toBe('too_large');
  });

  it('Save As creates a new entry for a name; an empty name is a cancel', async () => {
    const ref = await browserBackend.pickSavePath('  Copy  ');
    expect(ref).toMatchObject({ name: 'Copy' });
    expect(ref!.id).toMatch(/^proj_/);
    expect(await browserBackend.pickSavePath('   ')).toBeNull();
  });
});
