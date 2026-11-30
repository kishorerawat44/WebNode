/**
 * Persistence backend interface (docs/ARCHITECTURE.md §3 — persistence module).
 *
 * Project files are versioned JSON documents written through this
 * interface. Two real backends implement it:
 *  - TauriFsBackend — production desktop path: native file dialogs +
 *    real filesystem I/O via @tauri-apps/plugin-fs.
 *  - BrowserBackend — dev/test path: IndexedDB-backed storage with an
 *    in-memory fallback when IndexedDB is unavailable (e.g. jsdom).
 *
 * The UI never fakes file I/O: every action goes through the backend
 * that is actually active.
 */
import type { ProjectDocument } from '../document/types';

/** Reference identifying a stored project. */
export interface ProjectRef {
  /** Stable id of the stored project. */
  id: string;
  /** Display name. */
  name: string;
  /** Absolute file path on disk (Tauri backend). Absent for browser storage. */
  path?: string;
}

/** Summary of a stored project (used by the Dashboard project list). */
export interface ProjectSummary {
  id: string;
  name: string;
  path?: string;
  /** Last modification time (epoch ms). */
  modified: number;
  /** Scene/section/graph counts for the project card (read from the document). */
  counts: {
    scenes: number;
    sections: number;
    nodes: number;
  };
}

export type BackendKind = 'tauri' | 'browser';

export interface StorageBackend {
  readonly kind: BackendKind;

  /** List all stored projects for the Dashboard. */
  listProjects(): Promise<ProjectSummary[]>;

  /** Create a new project document and persist it. Returns its reference. */
  createProject(name: string, doc: ProjectDocument): Promise<ProjectRef>;

  /** Open (load) a stored project by reference. */
  openProject(ref: ProjectRef): Promise<ProjectDocument>;

  /** Save (overwrite) the document at the reference. */
  saveProject(ref: ProjectRef, doc: ProjectDocument): Promise<void>;

  /** Delete a stored project. */
  deleteProject(ref: ProjectRef): Promise<void>;

  /**
   * Native "open file" picker (Tauri backend only). Returns the chosen
   * project file reference, or null when cancelled. The browser backend
   * does not provide this; the UI lists stored projects instead.
   */
  pickProjectFile?(): Promise<ProjectRef | null>;

  /**
   * Native "save file" picker (Tauri backend only). Returns the chosen
   * path reference, or null when cancelled. The browser backend derives
   * the reference from a name instead.
   */
  pickSavePath?(suggestedName: string): Promise<ProjectRef | null>;
}
