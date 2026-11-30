/**
 * Prompt store — the unsaved-changes confirmation (UI_UX_DESIGN.md §8:
 * modals only for destructive flows). `askUnsaved` returns a promise that
 * resolves with the user's choice; the dialog is rendered once at app level
 * (src/shell/UnsavedChangesDialog.tsx). Only one prompt can be pending: a
 * second request while one is open resolves 'cancel' immediately, so
 * repeated shortcuts can never stack dialogs.
 */
import { create } from 'zustand';

export type UnsavedChoice = 'save' | 'discard' | 'cancel';

export interface UnsavedPrompt {
  projectName: string;
  /** What the user is about to do, e.g. "opening another project". */
  action: string;
  resolve: (choice: UnsavedChoice) => void;
}

interface PromptStoreState {
  unsaved: UnsavedPrompt | null;
  askUnsaved: (projectName: string, action: string) => Promise<UnsavedChoice>;
  answerUnsaved: (choice: UnsavedChoice) => void;
}

export const usePromptStore = create<PromptStoreState>((set, get) => ({
  unsaved: null,

  askUnsaved(projectName, action) {
    if (get().unsaved) return Promise.resolve('cancel');
    return new Promise<UnsavedChoice>((resolve) => {
      set({ unsaved: { projectName, action, resolve } });
    });
  },

  answerUnsaved(choice) {
    const pending = get().unsaved;
    if (!pending) return;
    set({ unsaved: null });
    pending.resolve(choice);
  },
}));
