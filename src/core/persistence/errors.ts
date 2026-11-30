/**
 * Persistence errors — one error type for both backends so the UI can show
 * actionable, human-readable messages (UI_UX_DESIGN.md §11 "Error" state)
 * instead of raw OS / IndexedDB strings.
 */

export type PersistenceErrorKind =
  /** The file/entry does not exist (moved, deleted, never saved). */
  | 'not_found'
  /** The OS refused access (read-only folder, protected location). */
  | 'permission_denied'
  /** The path is malformed, relative, or not a NODEWEB project file name. */
  | 'invalid_path'
  /** The app has not been granted access to this path (security boundary). */
  | 'forbidden'
  /** The file content is not a valid NODEWEB project document. */
  | 'invalid_document'
  /** The file exceeds the maximum project size. */
  | 'too_large'
  /** Storage is unavailable (IndexedDB blocked, quota exceeded, …). */
  | 'storage_unavailable'
  /** Any other I/O failure. */
  | 'io';

export class PersistenceError extends Error {
  readonly kind: PersistenceErrorKind;

  constructor(kind: PersistenceErrorKind, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'PersistenceError';
    this.kind = kind;
  }
}

const KINDS: readonly PersistenceErrorKind[] = [
  'not_found',
  'permission_denied',
  'invalid_path',
  'forbidden',
  'invalid_document',
  'too_large',
  'storage_unavailable',
  'io',
];

function isKind(value: unknown): value is PersistenceErrorKind {
  return typeof value === 'string' && (KINDS as readonly string[]).includes(value);
}

/** User-facing explanation and remedy for each error kind. */
export function describePersistenceError(kind: PersistenceErrorKind, path?: string): string {
  const where = path ? ` (${path})` : '';
  switch (kind) {
    case 'not_found':
      return `The project file could not be found${where}. It may have been moved or deleted.`;
    case 'permission_denied':
      return `NODEWEB does not have permission to access this location${where}. Choose a different folder.`;
    case 'invalid_path':
      return `This is not a valid NODEWEB project file location${where}.`;
    case 'forbidden':
      return `NODEWEB has not been granted access to this file${where}. Open it with File → Open… first.`;
    case 'invalid_document':
      return `The file is not a valid NODEWEB project${where}.`;
    case 'too_large':
      return `The project file is too large to open${where}.`;
    case 'storage_unavailable':
      return 'Project storage is unavailable in this environment.';
    case 'io':
    default:
      return `The project file could not be read or written${where}.`;
  }
}

/**
 * Normalize anything thrown by a backend (Tauri command error payloads,
 * DOMExceptions, Errors, strings) into a PersistenceError.
 */
export function toPersistenceError(error: unknown, path?: string): PersistenceError {
  if (error instanceof PersistenceError) return error;

  // Tauri commands reject with the serialized Rust error: { kind, message }.
  if (error && typeof error === 'object' && 'kind' in error) {
    const payload = error as { kind: unknown; message?: unknown };
    if (isKind(payload.kind)) {
      const detail = typeof payload.message === 'string' ? payload.message : '';
      const base = describePersistenceError(payload.kind, path);
      return new PersistenceError(payload.kind, detail ? `${base} ${detail}` : base, {
        cause: error,
      });
    }
  }

  if (error instanceof Error) {
    return new PersistenceError('io', error.message, { cause: error });
  }
  return new PersistenceError('io', typeof error === 'string' ? error : describePersistenceError('io', path), {
    cause: error,
  });
}
