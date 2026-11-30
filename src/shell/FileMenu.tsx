import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { useDocumentStore } from '../core/store/documentStore';
import { useSessionStore } from '../core/store/sessionStore';
import {
  closeCurrentProject,
  openProjectFromFile,
  requestNewProject,
  requestSaveAs,
  saveCurrentProject,
} from '../core/files/fileActions';
import { importProjectPackageFile } from '../export/projectPackage';
import { cn } from '../ui/cn';

interface MenuItem {
  id: string;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  run: () => void;
}

/**
 * File menu (UI_UX_DESIGN.md §9.2): New, Open, Import Project Package
 * (.nodeweb.zip with assets), Save, Save As, Close Project, Settings. Import Assets / Export / Exit are not listed until they
 * have a working implementation (Import: Phase 9 asset pipeline; Export:
 * Phase 15; Exit: the window's own close button, guarded for unsaved changes).
 * Keyboard: Enter/Space opens, ↑/↓ move, Esc closes and returns focus.
 */
export function FileMenu() {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const packageInput = useRef<HTMLInputElement>(null);
  const hasProject = useDocumentStore((s) => s.document !== null);
  const busy = useDocumentStore((s) => s.busy);
  const setSettingsOpen = useSessionStore((s) => s.setSettingsOpen);

  const needsProject = !hasProject || busy !== null;
  const items: (MenuItem | 'separator')[] = [
    { id: 'new', label: 'New Project…', shortcut: 'Ctrl+N', disabled: busy !== null, run: () => void requestNewProject() },
    { id: 'open', label: 'Open…', shortcut: 'Ctrl+O', disabled: busy !== null, run: () => void openProjectFromFile() },
    { id: 'import-package', label: 'Import Project Package…', disabled: busy !== null, run: () => packageInput.current?.click() },
    'separator',
    { id: 'save', label: 'Save', shortcut: 'Ctrl+S', disabled: needsProject, run: () => void saveCurrentProject() },
    {
      id: 'save-as',
      label: 'Save As…',
      shortcut: 'Ctrl+Shift+S',
      disabled: needsProject,
      run: () => void requestSaveAs(),
    },
    { id: 'close', label: 'Close Project', disabled: needsProject, run: () => void closeCurrentProject() },
    'separator',
    { id: 'settings', label: 'Settings…', run: () => setSettingsOpen(true) },
  ];

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([disabled])')?.focus();
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
    }
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  }

  function onMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const enabled = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? [],
    );
    const index = enabled.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'ArrowDown' ? index + 1 : index - 1;
    enabled[(next + enabled.length) % enabled.length]?.focus();
  }

  return (
    <div className="relative">
      <input
        ref={packageInput}
        type="file"
        accept=".zip,application/zip"
        className="hidden"
        aria-label="Project package file"
        data-testid="package-input"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (file) void importProjectPackageFile(file);
        }}
      />
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          'inline-flex items-center gap-1 rounded-control px-2 py-1.5 text-xs transition-colors',
          open ? 'bg-active text-text-primary' : 'text-text-secondary hover:bg-hover hover:text-text-primary',
        )}
      >
        File
        <ChevronDown size={12} aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="File"
          onKeyDown={onMenuKeyDown}
          className="absolute left-0 top-full z-40 mt-1 w-60 rounded-panel border border-border-base bg-elevated py-1 shadow-2xl"
        >
          {items.map((item, index) =>
            item === 'separator' ? (
              <div key={`sep-${index}`} role="separator" className="my-1 border-t border-border-base" />
            ) : (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  close(false);
                  item.run();
                }}
                className="flex w-full items-center justify-between gap-4 px-3 py-1.5 text-left text-sm text-text-primary hover:bg-hover focus:bg-hover focus:outline-none disabled:cursor-not-allowed disabled:text-text-muted disabled:hover:bg-transparent"
              >
                <span>{item.label}</span>
                {item.shortcut && <span className="font-numeric text-xs text-text-muted">{item.shortcut}</span>}
              </button>
            ),
          )}
          {!hasProject && (
            <p className="border-t border-border-base px-3 pb-1 pt-2 text-xs text-text-muted">
              Save, Save As and Close need an open project.
            </p>
          )}
          {busy !== null && (
            <p className="border-t border-border-base px-3 pb-1 pt-2 text-xs text-text-muted" role="status">
              Please wait — a file operation is in progress.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
