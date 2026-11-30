/**
 * Global keyboard shortcuts (UI_UX_DESIGN.md §9.1).
 *
 * Only shortcuts with a current consumer are bound — no dead keys.
 * Focus-context rules from the design hold: workspace-specific keys
 * (N, Space, Tab, G/R/S, F) belong to their workspaces and are bound
 * when those workspaces ship their tools (Phase 4+).
 */
import { useEffect } from 'react';
import { useDocumentStore } from '../store/documentStore';
import { useSessionStore } from '../store/sessionStore';
import { useToastStore } from '../store/toastStore';

export function useShortcuts(): void {
  const saveProject = useDocumentStore((s) => s.saveProject);
  const undo = useDocumentStore((s) => s.undo);
  const redo = useDocumentStore((s) => s.redo);
  const setWorkspace = useSessionStore((s) => s.setWorkspace);
  const select = useSessionStore((s) => s.select);
  const setSettingsOpen = useSessionStore((s) => s.setSettingsOpen);
  const requestNewProject = useSessionStore((s) => s.requestNewProject);
  const pushToast = useToastStore((s) => s.push);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const mod = event.ctrlKey || event.metaKey;

      // Ctrl+S — Save project
      if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void (async () => {
          const ok = await saveProject();
          pushToast(ok ? 'success' : 'error', ok ? 'Project saved' : 'Save failed');
        })();
        return;
      }

      // Ctrl+Z / Ctrl+Y (and Ctrl+Shift+Z) — Undo / Redo
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
        return;
      }

      // Ctrl+N — New project
      if (mod && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        setWorkspace('dashboard');
        requestNewProject();
        return;
      }

      // Ctrl+Shift+G — Focus Node Editor
      if (mod && event.shiftKey && event.key.toLowerCase() === 'g') {
        event.preventDefault();
        setWorkspace('nodeEditor');
        return;
      }

      // Ctrl+P — Preview workspace
      if (mod && event.key.toLowerCase() === 'p') {
        event.preventDefault();
        setWorkspace('preview');
        return;
      }

      // Ctrl+E — Export workspace
      if (mod && event.key.toLowerCase() === 'e') {
        event.preventDefault();
        setWorkspace('export');
        return;
      }

      // Esc — Deselect / close dialogs
      if (event.key === 'Escape') {
        const settingsOpen = useSessionStore.getState().settingsOpen;
        if (settingsOpen) {
          setSettingsOpen(false);
        } else {
          select(null);
        }
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saveProject, undo, redo, setWorkspace, select, setSettingsOpen, requestNewProject, pushToast]);
}
