/**
 * Session store — UI session state (docs/ARCHITECTURE.md §4: session state
 * never enters the document or the export). Selection, active workspace,
 * panel visibility and app preferences live here.
 */
import { create } from 'zustand';

export type WorkspaceId =
  | 'dashboard'
  | 'canvas'
  | 'viewport3d'
  | 'nodeEditor'
  | 'timeline'
  | 'assets'
  | 'preview'
  | 'export';

export type SelectionKind =
  | 'object'
  | 'section'
  | 'node'
  | 'edge'
  | 'track'
  | 'keyframe'
  | 'asset';

export type RightDockTab = 'properties' | 'outline' | 'assets' | 'ai' | 'chat';

export interface Selection {
  kind: SelectionKind;
  id: string;
}

export type Density = 'comfortable' | 'compact';

/** App-level file dialogs (state, not a counter — opening is idempotent). */
export type FileDialog = 'newProject' | 'saveAs';

export const DENSITIES: Density[] = ['comfortable', 'compact'];

/** localStorage key of the density app preference. */
export const DENSITY_STORAGE_KEY = 'nodeweb.density';

/**
 * Apply a density to the document root. CSS (src/styles/index.css) scales
 * Tailwind's spacing unit from `:root[data-density]`, so every padding,
 * gap and control height in the app follows the preference.
 */
export function applyDensity(density: Density): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.density = density;
  }
}

function loadDensity(): Density {
  try {
    const stored = localStorage.getItem(DENSITY_STORAGE_KEY);
    if (stored === 'compact' || stored === 'comfortable') return stored;
  } catch {
    // localStorage unavailable — fall through to default.
  }
  return 'comfortable';
}

/** Panels of the bottom dock. */
export type BottomPanel = 'timeline' | 'validation';
export const BOTTOM_DOCK_MIN = 120;
export const BOTTOM_DOCK_MAX = 640;
export const BOTTOM_DOCK_DEFAULT = 240;

interface SessionStoreState {
  /** Active main workspace. */
  workspace: WorkspaceId;
  /** Shared selection model (one selection across all panels): the primary item. */
  selection: Selection | null;
  /** Every selected id (same kind as `selection`); the primary is included. */
  selected: string[];
  /** Active tab of the right dock. */
  rightDockTab: RightDockTab;
  /** Left rail collapsed to icon-only. */
  leftRailCollapsed: boolean;
  /** Bottom dock: active panel, collapsed to its header, height in px (session UI state, never in the document). */
  bottomPanel: BottomPanel;
  bottomDockCollapsed: boolean;
  bottomDockHeight: number;
  /** App density preference (persisted as an app preference). */
  density: Density;
  /** Settings dialog open state. */
  settingsOpen: boolean;
  /** App-level file dialog currently open (New Project / browser Save As). */
  fileDialog: FileDialog | null;

  setWorkspace: (workspace: WorkspaceId) => void;
  select: (selection: Selection | null) => void;
  /** Shift/Ctrl-click: add or remove an item of the same kind (another kind replaces). */
  toggleSelect: (selection: Selection) => void;
  /** Replace the selection with several ids of one kind (box select, select all). */
  selectMany: (kind: SelectionKind, ids: string[]) => void;
  setRightDockTab: (tab: RightDockTab) => void;
  toggleLeftRail: () => void;
  setBottomPanel: (panel: BottomPanel) => void;
  toggleBottomDock: () => void;
  /** Clamped to BOTTOM_DOCK_MIN…BOTTOM_DOCK_MAX. */
  setBottomDockHeight: (height: number) => void;
  setDensity: (density: Density) => void;
  setSettingsOpen: (open: boolean) => void;
  /** Open a file dialog. Ignored while another dialog is open (no stacking). */
  openFileDialog: (dialog: FileDialog) => void;
  closeFileDialog: () => void;
}

export const useSessionStore = create<SessionStoreState>((set, get) => ({
  workspace: 'dashboard',
  selection: null,
  selected: [],
  rightDockTab: 'properties',
  leftRailCollapsed: false,
  bottomPanel: 'timeline',
  bottomDockCollapsed: false,
  bottomDockHeight: BOTTOM_DOCK_DEFAULT,
  density: loadDensity(),
  settingsOpen: false,
  fileDialog: null,

  setWorkspace: (workspace) => set({ workspace }),
  select: (selection) => set({ selection, selected: selection ? [selection.id] : [] }),
  toggleSelect: (item) => {
    const { selection, selected } = get();
    if (!selection || selection.kind !== item.kind) {
      set({ selection: item, selected: [item.id] });
      return;
    }
    if (selected.includes(item.id)) {
      const rest = selected.filter((id) => id !== item.id);
      set({ selected: rest, selection: rest.length ? { kind: item.kind, id: rest[rest.length - 1] } : null });
    } else {
      set({ selected: [...selected, item.id], selection: item });
    }
  },
  selectMany: (kind, ids) => {
    const unique = [...new Set(ids)];
    set({ selected: unique, selection: unique.length ? { kind, id: unique[unique.length - 1] } : null });
  },
  setRightDockTab: (rightDockTab) => set({ rightDockTab }),
  toggleLeftRail: () => set({ leftRailCollapsed: !get().leftRailCollapsed }),
  setBottomPanel: (bottomPanel) => set({ bottomPanel, bottomDockCollapsed: false }),
  toggleBottomDock: () => set({ bottomDockCollapsed: !get().bottomDockCollapsed }),
  setBottomDockHeight: (h) => set({ bottomDockHeight: Math.round(Math.min(BOTTOM_DOCK_MAX, Math.max(BOTTOM_DOCK_MIN, Number.isFinite(h) ? h : BOTTOM_DOCK_DEFAULT))) }),
  setDensity: (density) => {
    if (!DENSITIES.includes(density)) return;
    try {
      localStorage.setItem(DENSITY_STORAGE_KEY, density);
    } catch {
      // localStorage unavailable — keep the in-memory preference only.
    }
    applyDensity(density);
    set({ density });
  },
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  openFileDialog: (fileDialog) => {
    const state = get();
    if (state.fileDialog || state.settingsOpen) return;
    set({ fileDialog });
  },
  closeFileDialog: () => set({ fileDialog: null }),
}));
