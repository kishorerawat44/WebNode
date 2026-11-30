import { create } from 'zustand';

export type CameraPreset = 'perspective' | 'front' | 'back' | 'right' | 'left' | 'top';

/** 3D viewport view state (UI only; never stored in the document). */
interface ViewportView {
  preset: CameraPreset;
  presetNonce: number;
  focusNonce: number;
  throughCamera: boolean;
  setPreset: (p: CameraPreset) => void;
  focusSelection: () => void;
  toggleThroughCamera: () => void;
}

export const useViewportView = create<ViewportView>((set) => ({
  preset: 'perspective',
  presetNonce: 0,
  focusNonce: 0,
  throughCamera: false,
  setPreset: (preset) => set((s) => ({ preset, presetNonce: s.presetNonce + 1 })),
  focusSelection: () => set((s) => ({ focusNonce: s.focusNonce + 1 })),
  toggleThroughCamera: () => set((s) => ({ throughCamera: !s.throughCamera })),
}));
