import { describe, expect, it } from 'vitest';
import { browserBackend } from './browserBackend';
import { createEmptyProject } from '../document/factory';

describe('browserBackend (memory fallback)', () => {
  it('reports its kind', () => {
    expect(browserBackend.kind).toBe('browser');
  });

  it('creates, lists, opens, saves and deletes projects', async () => {
    const doc = createEmptyProject('Browser Project');
    const ref = await browserBackend.createProject(doc.meta.name, doc);

    const list = await browserBackend.listProjects();
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe('Browser Project');
    expect(list[0].counts).toEqual({ scenes: 0, sections: 0, nodes: 0 });

    const loaded = await browserBackend.openProject(ref);
    expect(loaded).toEqual(doc);

    // Mutating and re-saving round-trips the change.
    doc.meta.name = 'Renamed Project';
    await browserBackend.saveProject(ref, doc);
    const reloaded = await browserBackend.openProject(ref);
    expect(reloaded.meta.name).toBe('Renamed Project');

    await browserBackend.deleteProject(ref);
    expect(await browserBackend.listProjects()).toHaveLength(0);
  });

  it('throws when opening a missing project', async () => {
    await expect(browserBackend.openProject({ id: 'missing', name: 'Missing' })).rejects.toThrow(
      /not found/,
    );
  });

  it('does not provide native pickers', () => {
    expect(browserBackend.pickProjectFile).toBeUndefined();
    expect(browserBackend.pickSavePath).toBeUndefined();
  });
});
