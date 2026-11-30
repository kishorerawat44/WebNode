/**
 * TauriFsBackend — production desktop persistence.
 *
 * Real filesystem I/O via @tauri-apps/plugin-fs and native file dialogs
 * via the app's own rfd-based commands (`open_dialog` / `save_dialog`,
 * see src-tauri/src/lib.rs — the official dialog plugin does not yet
 * resolve against Tauri 2.13's gtk-sys 0.19 stack). Projects are single
 * versioned JSON files (TD-014a). A small JSON index in the app data
 * directory lets the Dashboard list created projects; deleting a project
 * removes both the file and its index entry.
 *
 * NOTE (Phase 3.1): the fs capability grants a broad scope because users
 * choose arbitrary project folders via native dialogs. The scope is
 * intentionally tightened per-feature in later phases (Phase 9+).
 */
import { invoke } from '@tauri-apps/api/core';
import {
  exists,
  mkdir,
  readTextFile,
  remove,
  writeTextFile,
} from '@tauri-apps/plugin-fs';
import { appDataDir } from '@tauri-apps/api/path';
import {
  PROJECT_FILE_EXTENSION,
  type ProjectDocument,
} from '../document/types';
import { deserializeDocument, serializeDocument } from '../document/serialize';
import { createId } from '../document/ids';
import type { ProjectRef, ProjectSummary, StorageBackend } from './types';

interface IndexEntry {
  id: string;
  name: string;
  path: string;
  modified: number;
}

const INDEX_DIR_NAME = 'nodeweb';
const INDEX_FILE = 'nodeweb-project-index.json';

/** Sanitize a project name for use as a file name. */
function toFileName(name: string): string {
  const base = name
    .trim()
    .replace(/[^a-zA-Z0-9一-鿿_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (base || 'untitled').slice(0, 80);
}

async function nodewebDir(): Promise<string> {
  const appData = await appDataDir();
  return `${appData}${INDEX_DIR_NAME}`;
}

async function indexPath(): Promise<string> {
  return `${await nodewebDir()}/${INDEX_FILE}`;
}

async function readIndex(): Promise<IndexEntry[]> {
  try {
    if (!(await exists(await indexPath()))) return [];
    const raw = await readTextFile(await indexPath());
    const parsed = JSON.parse(raw) as IndexEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeIndex(entries: IndexEntry[]): Promise<void> {
  const dir = await nodewebDir();
  await mkdir(dir, { recursive: true });
  await writeTextFile(await indexPath(), JSON.stringify(entries, null, 2));
}

/** Concrete type: the storage interface plus the internal index helper. */
interface TauriBackend extends StorageBackend {
  pickProjectFile(): Promise<ProjectRef | null>;
  pickSavePath(suggestedName: string): Promise<ProjectRef | null>;
  touchIndex(ref: ProjectRef, doc: ProjectDocument): Promise<void>;
}

const tauriBackendImpl: TauriBackend = {
  kind: 'tauri',

  async listProjects(): Promise<ProjectSummary[]> {
    const entries = await readIndex();
    const summaries: ProjectSummary[] = [];
    for (const entry of entries) {
      let counts = { scenes: 0, sections: 0, nodes: 0 };
      try {
        const doc = deserializeDocument(await readTextFile(entry.path));
        counts = {
          scenes: doc.scene.objects.length,
          sections: doc.website.sections.length,
          nodes: doc.nodeGraph.nodes.length,
        };
      } catch {
        // A missing/corrupt file keeps its summary row so the user can
        // see and remove it; counts fall back to zero.
      }
      summaries.push({ id: entry.id, name: entry.name, path: entry.path, modified: entry.modified, counts });
    }
    return summaries.sort((a, b) => b.modified - a.modified);
  },

  async createProject(name: string, doc: ProjectDocument): Promise<ProjectRef> {
    // Native save dialog: the user chooses where the project file lives.
    const chosen = await this.pickSavePath(`${toFileName(name)}.${PROJECT_FILE_EXTENSION}`);
    if (!chosen) {
      throw new Error('Project creation cancelled');
    }
    await this.saveProject(chosen, doc);
    return chosen;
  },

  async openProject(ref: ProjectRef): Promise<ProjectDocument> {
    const raw = await readTextFile(ref.path ?? '');
    return deserializeDocument(raw);
  },

  async saveProject(ref: ProjectRef, doc: ProjectDocument): Promise<void> {
    if (!ref.path) throw new Error('Cannot save: project has no file path');
    await writeTextFile(ref.path, serializeDocument(doc));
    await this.touchIndex(ref, doc);
  },

  async deleteProject(ref: ProjectRef): Promise<void> {
    if (ref.path) {
      await remove(ref.path);
    }
    const entries = await readIndex();
    await writeIndex(entries.filter((entry) => entry.id !== ref.id && entry.path !== ref.path));
  },

  async pickProjectFile(): Promise<ProjectRef | null> {
    const path = await invoke<string | null>('open_dialog', {
      filters: [{ name: 'NODEWEB Project', extensions: ['json'] }],
    });
    if (!path) return null;
    return { id: createId('proj'), name: path.split('/').pop() ?? path, path };
  },

  async pickSavePath(suggestedName: string): Promise<ProjectRef | null> {
    const path = await invoke<string | null>('save_dialog', { suggestedName });
    if (!path) return null;
    return { id: createId('proj'), name: path.split('/').pop() ?? path, path };
  },

  async touchIndex(ref: ProjectRef, doc: ProjectDocument): Promise<void> {
    const entries = await readIndex();
    const existing = entries.findIndex((entry) => entry.id === ref.id || entry.path === ref.path);
    const entry: IndexEntry = {
      id: ref.id,
      name: doc.meta.name,
      path: ref.path ?? '',
      modified: doc.meta.updatedAt,
    };
    if (existing >= 0) {
      entries[existing] = entry;
    } else {
      entries.push(entry);
    }
    await writeIndex(entries);
  },
};

export const tauriBackend: StorageBackend = tauriBackendImpl;
