/**
 * Editor store — per-session editor UI state (D5 / TD-021): never in the
 * document, never in undo history.
 *
 *  - website builder: active page, breakpoint, canvas zoom
 *  - 3D viewport: transform tool, projection, grid/axes, snapping
 *  - timeline: playhead time, playing, speed (the high-frequency playhead
 *    is read by renderers through `getState()` / transient subscriptions)
 *  - panel sizes (resizable docks), command palette visibility
 *
 * Panel sizes persist as an app preference in localStorage.
 */
import { create } from 'zustand';
import type { BreakpointKey } from '../document/types';

export type TransformTool = 'select' | 'translate' | 'rotate' | 'scale';
export type Projection = 'perspective' | 'orthographic';

export interface PanelSizes {
  right: number;
  bottom: number;
}

export const PANEL_SIZE_KEY = 'nodeweb.panels.v1';
export const PANEL_LIMITS = { right: { min: 240, max: 560 }, bottom: { min: 120, max: 520 } } as const;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

function loadPanelSizes(): PanelSizes {
  const fallback: PanelSizes = { right: 300, bottom: 200 };
  try {
    const raw = JSON.parse(localStorage.getItem(PANEL_SIZE_KEY) ?? 'null') as Partial<PanelSizes> | null;
    if (!raw) return fallback;
    return {
      right: clamp(Number(raw.right) || fallback.right, PANEL_LIMITS.right.min, PANEL_LIMITS.right.max),
      bottom: clamp(Number(raw.bottom) || fallback.bottom, PANEL_LIMITS.bottom.min, PANEL_LIMITS.bottom.max),
    };
  } catch {
    return fallback;
  }
}

interface EditorStoreState {
  activePageId: string | null;
  breakpoint: BreakpointKey;
  canvasZoom: number;

  tool: TransformTool;
  projection: Projection;
  showGrid: boolean;
  showAxes: boolean;
  snap: boolean;
  /** Properties: Scale X/Y/Z change together, keeping proportions (editor preference, not saved). */
  scaleLocked: boolean;

  time: number;
  playing: boolean;
  speed: number;
  /** Simulated page scroll (0..1) while playing in the editor. */
  scrollProgress: number;

  panels: PanelSizes;
  bottomOpen: boolean;
  paletteOpen: boolean;

  setActivePage: (id: string | null) => void;
  setBreakpoint: (bp: BreakpointKey) => void;
  setCanvasZoom: (zoom: number) => void;
  setTool: (tool: TransformTool) => void;
  setProjection: (p: Projection) => void;
  toggleGrid: () => void;
  toggleAxes: () => void;
  toggleSnap: () => void;
  toggleScaleLock: () => void;
  setTime: (t: number) => void;
  setPlaying: (playing: boolean) => void;
  setSpeed: (speed: number) => void;
  /** Stop: pause and return to 0. */
  stop: () => void;
  setPanelSize: (panel: keyof PanelSizes, px: number) => void;
  setBottomOpen: (open: boolean) => void;
  setPaletteOpen: (open: boolean) => void;
}

export const useEditorStore = create<EditorStoreState>((set, get) => ({
  activePageId: null,
  breakpoint: 'desktop',
  canvasZoom: 1,

  tool: 'translate',
  projection: 'perspective',
  showGrid: true,
  showAxes: true,
  snap: false,
  scaleLocked: false,

  time: 0,
  playing: false,
  speed: 1,
  scrollProgress: 0,

  panels: loadPanelSizes(),
  bottomOpen: true,
  paletteOpen: false,

  setActivePage: (activePageId) => set({ activePageId }),
  setBreakpoint: (breakpoint) => set({ breakpoint }),
  setCanvasZoom: (zoom) => set({ canvasZoom: clamp(zoom, 0.25, 2) }),
  setTool: (tool) => set({ tool }),
  setProjection: (projection) => set({ projection }),
  toggleGrid: () => set({ showGrid: !get().showGrid }),
  toggleAxes: () => set({ showAxes: !get().showAxes }),
  toggleSnap: () => set({ snap: !get().snap }),
  toggleScaleLock: () => set({ scaleLocked: !get().scaleLocked }),
  setTime: (t) => set({ time: Number.isFinite(t) ? Math.max(0, t) : 0 }),
  setPlaying: (playing) => set({ playing }),
  setSpeed: (speed) => set({ speed: clamp(speed, 0.1, 4) }),
  stop: () => set({ playing: false, time: 0 }),
  setPanelSize: (panel, px) => {
    const limits = PANEL_LIMITS[panel];
    const panels = { ...get().panels, [panel]: Math.round(clamp(px, limits.min, limits.max)) };
    try {
      localStorage.setItem(PANEL_SIZE_KEY, JSON.stringify(panels));
    } catch {
      // Preference only.
    }
    set({ panels });
  },
  setBottomOpen: (bottomOpen) => set({ bottomOpen }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
}));

/** Test hook. */
export function resetEditorStoreForTests(): void {
  useEditorStore.setState({
    activePageId: null,
    breakpoint: 'desktop',
    canvasZoom: 1,
    tool: 'translate',
    projection: 'perspective',
    showGrid: true,
    showAxes: true,
    snap: false,
    scaleLocked: false,
    time: 0,
    playing: false,
    speed: 1,
  scrollProgress: 0,
    bottomOpen: true,
    paletteOpen: false,
  });
}
