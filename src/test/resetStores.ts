/** Reset every app store between component tests (module state persists). */
import { act } from '@testing-library/react';
import { resetDocumentStoreForTests } from '../core/store/documentStore';
import { usePromptStore } from '../core/store/promptStore';
import { useSessionStore } from '../core/store/sessionStore';
import { useToastStore } from '../core/store/toastStore';
import { resetBrowserStoreForTests } from '../core/persistence/browserBackend';

export function resetStores(): void {
  act(() => {
    resetDocumentStoreForTests();
    resetBrowserStoreForTests();
    usePromptStore.setState({ unsaved: null });
    useToastStore.setState({ toasts: [] });
    useSessionStore.setState({
      workspace: 'dashboard',
      selection: null,
      rightDockTab: 'properties',
      leftRailCollapsed: false,
      settingsOpen: false,
      fileDialog: null,
    });
  });
}

export const toastMessages = (): string[] => useToastStore.getState().toasts.map((t) => t.message);
