/**
 * Global keyboard shortcuts (UI_UX_DESIGN.md §9.1).
 *
 * Only shortcuts with a current consumer are bound — no dead keys. The
 * full, current list is documented in docs/UI_UX_DESIGN.md §9.1.
 *
 * Focus-context rules (Milestone 3.1R, finding E):
 *  - **Text entry** (input, textarea, select, contenteditable): text-editing
 *    keys (Ctrl+Z/Y/A/C/V/X, plain keys, Esc) are left to the field — Ctrl+Z
 *    undoes typing, not the document. Navigation/file commands (Ctrl+P,
 *    Ctrl+E, Ctrl+N, Ctrl+O, Ctrl+Shift+G) do nothing, so editing a name can
 *    never navigate away. Only Ctrl+S / Ctrl+Shift+S (save) still work.
 *  - **Modal dialog open**: the dialog owns the keyboard; no app command
 *    runs (browser defaults for app combos are suppressed).
 *  - Key auto-repeat never re-triggers file commands (no repeated dialogs).
 *  - Workspace-specific keys (N, Space, Tab, G/R/S, F, Delete) belong to
 *    their workspaces and are bound when those tools ship (Phase 4+).
 *
 * One window listener is installed for the app lifetime; it reads store
 * state at event time, so it never needs re-registering.
 */
import { useEffect } from 'react';
import { useDocumentStore } from '../store/documentStore';
import { useSessionStore } from '../store/sessionStore';
import {
  openProjectFromFile,
  requestNewProject,
  requestSaveAs,
  saveCurrentProject,
} from '../files/fileActions';

export type ShortcutCommand =
  | 'save'
  | 'saveAs'
  | 'open'
  | 'newProject'
  | 'undo'
  | 'redo'
  | 'nodeEditor'
  | 'preview'
  | 'export'
  | 'deselect';

/** Commands that are safe to run while a text field has focus. */
const ALLOWED_IN_TEXT_ENTRY: ReadonlySet<ShortcutCommand> = new Set(['save', 'saveAs']);
/** Commands whose browser default would collide with editing text (leave native). */
const NATIVE_IN_TEXT_ENTRY: ReadonlySet<ShortcutCommand> = new Set(['undo', 'redo', 'deselect']);
/** Commands that open dialogs or do I/O: ignore key auto-repeat. */
const NO_REPEAT: ReadonlySet<ShortcutCommand> = new Set(['save', 'saveAs', 'open', 'newProject']);

/** Map a key event to a command (pure; no focus logic). */
export function resolveShortcut(event: KeyboardEvent): ShortcutCommand | null {
  const mod = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  if (!mod) {
    return key === 'escape' && !event.altKey && !event.shiftKey ? 'deselect' : null;
  }
  if (event.altKey) return null;
  if (event.shiftKey) {
    if (key === 's') return 'saveAs';
    if (key === 'z') return 'redo';
    if (key === 'g') return 'nodeEditor';
    return null;
  }
  switch (key) {
    case 's':
      return 'save';
    case 'o':
      return 'open';
    case 'n':
      return 'newProject';
    case 'z':
      return 'undo';
    case 'y':
      return 'redo';
    case 'p':
      return 'preview';
    case 'e':
      return 'export';
    default:
      return null;
  }
}

const TEXT_INPUT_TYPES = new Set([
  'text',
  'search',
  'email',
  'url',
  'tel',
  'password',
  'number',
  'date',
  'datetime-local',
  'month',
  'time',
  'week',
]);

/** True when the event target is a place where the user types text. */
export function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  if (target instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(target.type || 'text');
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  // jsdom does not implement isContentEditable: check the attribute chain.
  const editable = target.closest('[contenteditable]');
  return editable !== null && editable.getAttribute('contenteditable') !== 'false';
}

/** True when a modal dialog is open (it owns the keyboard). */
export function isModalOpen(): boolean {
  return document.querySelector('[aria-modal="true"]') !== null;
}

function run(command: ShortcutCommand): void {
  const session = useSessionStore.getState();
  const docs = useDocumentStore.getState();
  switch (command) {
    case 'save':
      void saveCurrentProject();
      break;
    case 'saveAs':
      void requestSaveAs();
      break;
    case 'open':
      void openProjectFromFile();
      break;
    case 'newProject':
      void requestNewProject();
      break;
    case 'undo':
      docs.undo();
      break;
    case 'redo':
      docs.redo();
      break;
    case 'nodeEditor':
      session.setWorkspace('nodeEditor');
      break;
    case 'preview':
      session.setWorkspace('preview');
      break;
    case 'export':
      session.setWorkspace('export');
      break;
    case 'deselect':
      session.select(null);
      break;
  }
}

/**
 * Window keydown handler. Exported for tests; the app installs it once
 * through `useShortcuts`.
 */
export function handleShortcutKeyDown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing) return;
  const command = resolveShortcut(event);
  if (!command) return;

  if (isModalOpen()) {
    // The dialog owns the keyboard. Suppress browser defaults for app
    // combos (print, new window…) but leave text editing and Esc alone.
    if (!NATIVE_IN_TEXT_ENTRY.has(command)) event.preventDefault();
    return;
  }

  if (isTextEntryTarget(event.target)) {
    if (NATIVE_IN_TEXT_ENTRY.has(command)) return; // the field handles it
    event.preventDefault();
    if (!ALLOWED_IN_TEXT_ENTRY.has(command)) return; // never navigate while typing
  } else if (command !== 'deselect') {
    event.preventDefault();
  }

  if (event.repeat && NO_REPEAT.has(command)) return;
  run(command);
}

/** Install the global shortcut listener (once per app mount). */
export function useShortcuts(): void {
  useEffect(() => {
    window.addEventListener('keydown', handleShortcutKeyDown);
    return () => window.removeEventListener('keydown', handleShortcutKeyDown);
  }, []);
}
