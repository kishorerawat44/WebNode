/**
 * Unsaved-changes protection when the app itself is closed.
 *
 *  - Desktop (Tauri): intercepts the window close request. With unsaved
 *    changes the close is prevented and the Save / Discard / Cancel prompt
 *    is shown; the window is destroyed only after Save succeeds or the user
 *    chooses Discard. (Requires the `core:window:allow-destroy` capability.)
 *  - Browser (dev/preview): the standard `beforeunload` confirmation.
 */
import { useEffect } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useDocumentStore } from '../store/documentStore';
import { useToastStore } from '../store/toastStore';
import { confirmUnsavedChanges } from './fileActions';

export function useCloseGuard(): void {
  useEffect(() => {
    if (!isTauri()) {
      const onBeforeUnload = (event: BeforeUnloadEvent) => {
        if (!useDocumentStore.getState().dirty) return;
        event.preventDefault();
        // Legacy browsers require returnValue to be set.
        event.returnValue = '';
      };
      window.addEventListener('beforeunload', onBeforeUnload);
      return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }

    let disposed = false;
    let unlisten: (() => void) | undefined;
    const appWindow = getCurrentWindow();
    appWindow
      .onCloseRequested(async (event) => {
        if (!useDocumentStore.getState().dirty) return; // closes normally
        event.preventDefault();
        if (!(await confirmUnsavedChanges('closing NODEWEB'))) return;
        try {
          await appWindow.destroy();
        } catch (error) {
          useToastStore.getState().push('error', `Could not close the window: ${String(error)}`);
        }
      })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch(() => {
        // Event API unavailable — nothing to guard.
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
}
