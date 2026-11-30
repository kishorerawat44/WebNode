/**
 * Path helpers for project files.
 *
 * File I/O never builds paths by string concatenation in the web layer:
 * absolute paths come only from native dialogs (Rust) or the app-owned
 * recent-projects index, and all joining/resolution happens in Rust with
 * `PathBuf` (src-tauri/src/projects.rs). The helpers here are pure and
 * only derive *display* names and *suggested* file names — they must work
 * for both POSIX (`/home/a/b.json`) and Windows (`C:\Users\a\b.json`,
 * `\\server\share\b.json`) paths regardless of the host OS.
 */
import { PROJECT_FILE_EXTENSION } from '../document/types';

/** Full suffix of NODEWEB project files: `.nodeweb.json`. */
export const PROJECT_FILE_SUFFIX = `.${PROJECT_FILE_EXTENSION}`;

/** Last path segment, accepting both `/` and `\` separators. */
export function baseName(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, '');
  const parts = trimmed.split(/[\\/]/);
  return parts[parts.length - 1] ?? '';
}

/**
 * Display name for a project file path: the base name without the
 * `.nodeweb.json` (or plain `.json`) suffix.
 */
export function projectNameFromPath(path: string): string {
  const base = baseName(path);
  const lower = base.toLowerCase();
  if (lower.endsWith(PROJECT_FILE_SUFFIX)) return base.slice(0, -PROJECT_FILE_SUFFIX.length) || base;
  if (lower.endsWith('.json')) return base.slice(0, -'.json'.length) || base;
  return base;
}

/** Windows reserved device names (case-insensitive, with or without extension). */
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

/**
 * A safe file *name* (no directory) for a project, suitable as the
 * suggested name in a native save dialog on Windows, macOS and Linux:
 * strips characters illegal on Windows (`<>:"/\|?*`, control chars),
 * trailing dots/spaces, and avoids reserved device names. Unicode
 * letters (accents, CJK, …) and spaces are preserved.
 */
export function suggestedFileName(projectName: string): string {
  let base = projectName
    .normalize('NFC')
    .replace(/[\t\r\n]+/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .replace(/^-+|-+$/g, '');
  if (!base) base = 'Untitled Project';
  if (WINDOWS_RESERVED.test(base)) base = `_${base}`;
  // Keep well below common 255-byte name limits once the suffix is added.
  base = Array.from(base).slice(0, 80).join('').trim();
  return `${base}${PROJECT_FILE_SUFFIX}`;
}
