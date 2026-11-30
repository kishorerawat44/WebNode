/**
 * TauriBackend — production desktop persistence.
 *
 * All filesystem work happens in the Rust core (src-tauri/src/projects.rs);
 * this module is a thin typed wrapper over its commands. The web layer has
 * no general filesystem permission at all (no fs plugin, no fs scope):
 *
 *  - Paths are produced only by native dialogs (Rust/rfd) or read from the
 *    app-owned recent-projects index, which itself only ever records paths
 *    the user picked in a dialog.
 *  - Rust refuses to read/write any path that is not in that authorized set
 *    (PersistenceError 'forbidden'), validates that it is an absolute
 *    `*.json` file path, and joins/resolves paths with `PathBuf`.
 *  - Writes are atomic (temp file + rename) so a crash never truncates a
 *    project file.
 *
 * See docs/TECHNICAL_DECISIONS.md TD-018 for the security boundary.
 */
import { invoke } from '@tauri-apps/api/core';
import type { ProjectDocument } from '../document/types';
import { deserializeDocument, serializeDocument } from '../document/serialize';
import { countElements } from '../document/queries';
import { PersistenceError, toPersistenceError } from './errors';
import { projectNameFromPath, suggestedFileName } from './paths';
import type { ProjectRef, ProjectSummary, StorageBackend } from './types';

/** Recent-project entry as stored by the Rust index (camelCase over IPC). */
export interface RecentProjectEntry {
  id: string;
  name: string;
  path: string;
  modified: number;
}

/** Rust command names (single source for tests and implementation). */
export const COMMANDS = {
  pickOpen: 'pick_open_project',
  pickSave: 'pick_save_project',
  read: 'read_project_file',
  write: 'write_project_file',
  listRecent: 'list_recent_projects',
  recordRecent: 'record_recent_project',
  forgetRecent: 'forget_recent_project',
} as const;

async function call<T>(command: string, args: Record<string, unknown> | undefined, path?: string): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    throw toPersistenceError(error, path);
  }
}

function refFromPath(path: string): ProjectRef {
  return { id: path, name: projectNameFromPath(path), path };
}

function requirePath(ref: ProjectRef): string {
  if (!ref.path) {
    throw new PersistenceError('invalid_path', `Project “${ref.name}” has no file location.`);
  }
  return ref.path;
}

function parseDocument(json: string, path: string): ProjectDocument {
  try {
    return deserializeDocument(json);
  } catch (error) {
    throw new PersistenceError(
      'invalid_document',
      `“${projectNameFromPath(path)}” is not a valid NODEWEB project: ${(error as Error).message}`,
      { cause: error },
    );
  }
}

async function record(path: string, doc: ProjectDocument): Promise<void> {
  const entry: RecentProjectEntry = {
    id: path,
    name: doc.meta.name,
    path,
    modified: doc.meta.updatedAt,
  };
  await call<void>(COMMANDS.recordRecent, { entry }, path);
}

export const tauriBackend: StorageBackend = {
  kind: 'tauri',
  removal: 'forget',

  async listProjects(): Promise<ProjectSummary[]> {
    const entries = await call<RecentProjectEntry[]>(COMMANDS.listRecent, undefined);
    const summaries: ProjectSummary[] = [];
    for (const entry of entries) {
      try {
        const doc = parseDocument(await call<string>(COMMANDS.read, { path: entry.path }, entry.path), entry.path);
        summaries.push({
          id: entry.path,
          name: doc.meta.name,
          path: entry.path,
          modified: entry.modified,
          counts: {
            objects: doc.scene.objects.length,
            elements: countElements(doc),
            nodes: doc.nodeGraph.nodes.length,
          },
        });
      } catch (error) {
        // Keep the row so the user can see the problem and remove it.
        summaries.push({
          id: entry.path,
          name: entry.name,
          path: entry.path,
          modified: entry.modified,
          counts: null,
          unavailableReason: toPersistenceError(error, entry.path).message,
        });
      }
    }
    return summaries.sort((a, b) => b.modified - a.modified);
  },

  async createProject(name: string, doc: ProjectDocument): Promise<ProjectRef | null> {
    const ref = await this.pickSavePath(name);
    if (!ref) return null;
    await this.saveProject(ref, doc);
    return ref;
  },

  async openProject(ref: ProjectRef): Promise<ProjectDocument> {
    const path = requirePath(ref);
    const doc = parseDocument(await call<string>(COMMANDS.read, { path }, path), path);
    await record(path, doc);
    return doc;
  },

  async saveProject(ref: ProjectRef, doc: ProjectDocument): Promise<void> {
    const path = requirePath(ref);
    await call<void>(COMMANDS.write, { path, contents: serializeDocument(doc) }, path);
    await record(path, doc);
  },

  async removeProject(ref: ProjectRef): Promise<void> {
    // Desktop projects are user files: forget them, never delete from disk.
    await call<void>(COMMANDS.forgetRecent, { path: requirePath(ref) }, ref.path);
  },

  async pickProjectFile(): Promise<ProjectRef | null> {
    const path = await call<string | null>(COMMANDS.pickOpen, undefined);
    return path ? refFromPath(path) : null;
  },

  async pickSavePath(projectName: string): Promise<ProjectRef | null> {
    const path = await call<string | null>(COMMANDS.pickSave, {
      suggestedName: suggestedFileName(projectName),
    });
    return path ? refFromPath(path) : null;
  },
};
