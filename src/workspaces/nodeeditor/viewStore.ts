import { create } from 'zustand';

/** Node-editor view preferences (UI state — never in the document). */
interface NodeEditorView {
  showValues: boolean;
  showMinimap: boolean;
  paletteOpen: boolean;
  toggleValues: () => void;
  toggleMinimap: () => void;
  togglePalette: () => void;
}

export const useNodeEditorView = create<NodeEditorView>((set) => ({
  showValues: true,
  showMinimap: true,
  paletteOpen: true,
  toggleValues: () => set((s) => ({ showValues: !s.showValues })),
  toggleMinimap: () => set((s) => ({ showMinimap: !s.showMinimap })),
  togglePalette: () => set((s) => ({ paletteOpen: !s.paletteOpen })),
}));
