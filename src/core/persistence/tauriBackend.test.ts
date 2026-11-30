import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import type { InvokeArgs } from '@tauri-apps/api/core';
import { COMMANDS, tauriBackend, type RecentProjectEntry } from './tauriBackend';
import { PersistenceError } from './errors';
import { createEmptyProject } from '../document/factory';
import { serializeDocument } from '../document/serialize';

/**
 * Simulated Rust side: a file map, the recent index, scripted dialog
 * results and scripted command errors ({ kind, message } like projects.rs).
 */
interface FakeRust {
  files: Map<string, string>;
  recent: RecentProjectEntry[];
  pickOpen: string | null;
  pickSave: string | null;
  errors: Map<string, { kind: string; message: string }>;
  calls: { cmd: string; args: Record<string, unknown> }[];
}

let rust: FakeRust;

function install() {
  mockIPC((cmd: string, payload?: InvokeArgs) => {
    const args = (payload ?? {}) as Record<string, unknown>;
    rust.calls.push({ cmd, args });
    const scripted = rust.errors.get(`${cmd}:${String(args.path ?? '')}`) ?? rust.errors.get(cmd);
    if (scripted) throw scripted;
    switch (cmd) {
      case COMMANDS.pickOpen:
        return rust.pickOpen;
      case COMMANDS.pickSave:
        return rust.pickSave;
      case COMMANDS.read: {
        const text = rust.files.get(args.path as string);
        if (text === undefined) throw { kind: 'not_found', message: `No such file (${String(args.path)})` };
        return text;
      }
      case COMMANDS.write:
        rust.files.set(args.path as string, args.contents as string);
        return null;
      case COMMANDS.listRecent:
        return rust.recent;
      case COMMANDS.recordRecent: {
        const entry = args.entry as RecentProjectEntry;
        rust.recent = [entry, ...rust.recent.filter((e) => e.path !== entry.path)];
        return null;
      }
      case COMMANDS.forgetRecent:
        rust.recent = rust.recent.filter((e) => e.path !== args.path);
        return null;
      default:
        throw new Error(`unexpected command ${cmd}`);
    }
  });
}

const callsOf = (cmd: string) => rust.calls.filter((c) => c.cmd === cmd);

describe('tauriBackend (Rust commands via mockIPC)', () => {
  beforeEach(() => {
    rust = { files: new Map(), recent: [], pickOpen: null, pickSave: null, errors: new Map(), calls: [] };
    install();
  });
  afterEach(() => clearMocks());

  it('forgets (never deletes) projects removed from the Dashboard', async () => {
    expect(tauriBackend.removal).toBe('forget');
    const path = '/home/ana/site.nodeweb.json';
    rust.files.set(path, serializeDocument(createEmptyProject('Site')));
    rust.recent = [{ id: path, name: 'Site', path, modified: 1 }];
    await tauriBackend.removeProject({ id: path, name: 'Site', path });
    expect(rust.recent).toHaveLength(0);
    expect(rust.files.has(path)).toBe(true);
    expect(callsOf(COMMANDS.forgetRecent)[0].args).toEqual({ path });
    expect(callsOf(COMMANDS.write)).toHaveLength(0);
  });

  it('Save As asks Rust for a location with a Windows-safe suggested file name', async () => {
    rust.pickSave = 'C:\\Users\\Ana\\Documents\\Client: Site?.nodeweb.json';
    const ref = await tauriBackend.pickSavePath('Client: Site?');
    expect(callsOf(COMMANDS.pickSave)[0].args).toEqual({ suggestedName: 'Client- Site.nodeweb.json' });
    expect(ref).toEqual({
      id: 'C:\\Users\\Ana\\Documents\\Client: Site?.nodeweb.json',
      name: 'Client: Site?',
      path: 'C:\\Users\\Ana\\Documents\\Client: Site?.nodeweb.json',
    });
  });

  it('cancelled dialogs resolve null and write nothing', async () => {
    rust.pickSave = null;
    rust.pickOpen = null;
    expect(await tauriBackend.pickSavePath('X')).toBeNull();
    expect(await tauriBackend.pickProjectFile()).toBeNull();
    expect(await tauriBackend.createProject('X', createEmptyProject('X'))).toBeNull();
    expect(callsOf(COMMANDS.write)).toHaveLength(0);
  });

  it('creates a project at the picked path and records it as recent', async () => {
    const path = '/home/ana/Projects/New Site.nodeweb.json';
    rust.pickSave = path;
    const doc = createEmptyProject('New Site');
    const ref = await tauriBackend.createProject('New Site', doc);
    expect(ref).toEqual({ id: path, name: 'New Site', path });
    expect(rust.files.get(path)).toBe(serializeDocument(doc));
    expect(rust.recent[0]).toMatchObject({ path, name: 'New Site' });
  });

  it('opens a picked project file (Windows UNC path) and restores its content', async () => {
    const path = '\\\\server\\share\\Portfolio.nodeweb.json';
    const doc = createEmptyProject('Portfolio');
    rust.files.set(path, serializeDocument(doc));
    rust.pickOpen = path;
    const ref = await tauriBackend.pickProjectFile();
    expect(ref).toEqual({ id: path, name: 'Portfolio', path });
    expect(await tauriBackend.openProject(ref!)).toEqual(doc);
    expect(rust.recent[0].path).toBe(path);
  });

  it('saves to the reference path and updates the recent entry', async () => {
    const path = '/tmp/p.nodeweb.json';
    const doc = createEmptyProject('P');
    await tauriBackend.saveProject({ id: path, name: 'P', path }, doc);
    expect(callsOf(COMMANDS.write)[0].args).toEqual({ path, contents: serializeDocument(doc) });
    expect(rust.recent).toHaveLength(1);
  });

  it('rejects a corrupted file with an invalid_document error naming the file', async () => {
    const path = '/home/ana/broken.nodeweb.json';
    rust.files.set(path, '{"meta": {"id": 5}}');
    const error = await tauriBackend.openProject({ id: path, name: 'broken', path }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PersistenceError);
    expect((error as PersistenceError).kind).toBe('invalid_document');
    expect((error as Error).message).toMatch(/“broken” is not a valid NODEWEB project/);
    expect(rust.recent).toHaveLength(0);
  });

  it.each([
    ['permission_denied', /does not have permission/],
    ['forbidden', /has not been granted access/],
    ['not_found', /could not be found/],
    ['invalid_path', /not a valid NODEWEB project file location/],
    ['too_large', /too large/],
  ])('maps Rust %s errors to actionable messages', async (kind, message) => {
    const path = '/locked/p.nodeweb.json';
    rust.errors.set(COMMANDS.write, { kind, message: 'os detail' });
    const error = await tauriBackend
      .saveProject({ id: path, name: 'p', path }, createEmptyProject('p'))
      .catch((e: unknown) => e);
    expect((error as PersistenceError).kind).toBe(kind);
    expect((error as Error).message).toMatch(message);
    expect((error as Error).message).toContain('os detail');
  });

  it('refuses references without a file path', async () => {
    const error = await tauriBackend.openProject({ id: 'x', name: 'x' }).catch((e: unknown) => e);
    expect((error as PersistenceError).kind).toBe('invalid_path');
    expect(callsOf(COMMANDS.read)).toHaveLength(0);
  });

  it('lists recent projects with counts and keeps unreadable ones with a reason', async () => {
    const good = '/a/Good.nodeweb.json';
    const gone = 'D:\\Moved\\Gone.nodeweb.json';
    const doc = createEmptyProject('Good');
    rust.files.set(good, serializeDocument(doc));
    rust.recent = [
      { id: gone, name: 'Gone', path: gone, modified: 5 },
      { id: good, name: 'Good', path: good, modified: 10 },
    ];
    const list = await tauriBackend.listProjects();
    expect(list.map((p) => p.name)).toEqual(['Good', 'Gone']);
    expect(list[0].counts).toEqual({ objects: 0, sections: 0, nodes: 0 });
    expect(list[1].counts).toBeNull();
    expect(list[1].unavailableReason).toMatch(/could not be found/);
  });
});
