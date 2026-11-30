/**
 * Toast store — transient feedback (§8 interaction patterns: toasts for
 * saved/imported/exported; inline errors are handled inline).
 */
import { create } from 'zustand';

export type ToastKind = 'success' | 'error' | 'info';

export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastStoreState {
  toasts: Toast[];
  push: (kind: ToastKind, message: string) => void;
  dismiss: (id: number) => void;
}

let nextId = 1;

export const useToastStore = create<ToastStoreState>((set, get) => ({
  toasts: [],

  push(kind, message) {
    const id = nextId++;
    set({ toasts: [...get().toasts, { id, kind, message }] });
    // Auto-dismiss after 4s; dismissal is a no-op if already removed.
    setTimeout(() => get().dismiss(id), 4000);
  },

  dismiss(id) {
    set({ toasts: get().toasts.filter((toast) => toast.id !== id) });
  },
}));
