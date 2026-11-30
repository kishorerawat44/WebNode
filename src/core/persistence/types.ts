/**
 * Persistence backend interface (docs/ARCHITECTURE.md §3 — persistence module).
 *
 * Project files are versioned JSON documents written through this
 * interface. Two real backends implement it:
 *  - TauriBackend — production desktop path: native file dialogs and
 *    filesystem I/O performed by the Rust core (src-tauri/src/projects.rs),
 *    restricted to files the user picked (security boundary, TD-018).
 *  - BrowserBackend — dev/test path: IndexedDB-backed storage, with an
 *    in-memory fallback only where IndexedDB does not exist (jsdom).
 *
 * The UI never fakes file I/O: every action goes through the backend
 * that is actually active. Failures reject with a PersistenceError.
 * A user cancelling a picker is not an error: pickers resolve to `null`.
 */
import type { ProjectDocument } from '../document/types';

/** Reference identifying a stored project. */
export interface ProjectRef {
  /** Stable id of the stored project (desktop: the absolute file path). */
  id: string;
  /** Display name. */
  name: string;
  /** Absolute file path on disk (desktop backend). Absent for browser storage. */
  path?: string;
}

/** Summary of a stored project (used by the Dashboard project list). */
export interface ProjectSummary {
  id: string;
  name: string;
  path?: string;
  /** Last saved time (epoch ms). */
  modified: number;
  /**
   * Content counts read from the document, or null when the stored file
   * could not be read (moved, deleted, corrupt). Labels must match the
   * document model: scene *objects*, website *elements* (all pages), graph *nodes*.
   */
  counts: {
    objects: number;
    elements: number;
    nodes: number;
  } | null;
  /** Why the project could not be read, when counts are null. */
  unavailableReason?: string;
}

export type BackendKind = 'tauri' | 'browser';

/**
 * What removing a project from the Dashboard does:
 *  - 'delete' — the backend owns the storage (IndexedDB); the project is erased.
 *  - 'forget' — the project is a user file on disk; it is only removed from
 *    the recent-projects list and the file is left untouched.
 */
export type ProjectRemoval = 'delete' | 'forget';

export interface StorageBackend {
  readonly kind: BackendKind;
  readonly removal: ProjectRemoval;

  /**
   * A warning the Dashboard must show when storage is degraded (e.g. the
   * browser has no IndexedDB, so projects only live until the tab closes).
   * `null` when storage is durable. Optional: durable backends omit it.
   */
  storageNotice?(): string | null;

  /** List stored / recent projects for the Dashboard. */
  listProjects(): Promise<ProjectSummary[]>;

  /**
   * Create a new project document and persist it. Desktop: asks for the
   * file location with a native save dialog. Resolves to `null` when the
   * user cancels.
   */
  createProject(name: string, doc: ProjectDocument): Promise<ProjectRef | null>;

  /** Open (load, migrate, validate) a stored project by reference. */
  openProject(ref: ProjectRef): Promise<ProjectDocument>;

  /** Save (overwrite) the document at the reference. */
  saveProject(ref: ProjectRef, doc: ProjectDocument): Promise<void>;

  /** Remove a project from the Dashboard (see `removal`). */
  removeProject(ref: ProjectRef): Promise<void>;

  /**
   * "Open…" — let the user choose an existing project file. Desktop: native
   * open dialog. Browser: file picker that imports the chosen file into
   * browser storage. Resolves to `null` when cancelled; rejects with a
   * PersistenceError('invalid_document') for unreadable files.
   */
  pickProjectFile(): Promise<ProjectRef | null>;

  /**
   * "Save As…" — choose where the project is written. Desktop: native save
   * dialog (folder + file name). Browser: a new stored entry with the given
   * name. Resolves to `null` when cancelled.
   */
  pickSavePath(projectName: string): Promise<ProjectRef | null>;
}
