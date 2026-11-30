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

export interface Selection {
  kind: SelectionKind;
  id: string;
}

export type Density = 'comfortable' | 'compact';

const DENSITIES: Density[] = ['comfortable', 'compact'];

function loadDensity(): Density {
  try {
    const stored = localStorage.getItem('nodeweb.density');
    if (stored === 'compact' || stored === 'comfortable') return stored;
  } catch {
    // localStorage unavailable — fall through to default.
  }
  return 'comfortable';
}

interface SessionStoreState {
  /** Active main workspace. */
  workspace: WorkspaceId;
  /** Shared selection model (one selection across all panels). */
  selection: Selection | null;
  /** Active tab of the right dock. */
  rightDockTab: 'properties' | 'outline' | 'assets';
  /** Active tab of the bottom dock. */
  bottomDockTab: 'timeline' | 'nodeEditor' | 'validation';
  /** Left rail collapsed to icon-only. */
  leftRailCollapsed: boolean;
  /** App density preference (persisted as an app preference). */
  density: Density;
  /** Settings dialog open state. */
  settingsOpen: boolean;
  /** Monotonic counter: incrementing requests the Dashboard to open the New Project dialog. */
  newProjectRequest: number;

  setWorkspace: (workspace: WorkspaceId) => void;
  select: (selection: Selection | null) => void;
  setRightDockTab: (tab: 'properties' | 'outline' | 'assets') => void;
  setBottomDockTab: (tab: 'timeline' | 'nodeEditor' | 'validation') => void;
  toggleLeftRail: () => void;
  setDensity: (density: Density) => void;
  setSettingsOpen: (open: boolean) => void;
  requestNewProject: () => void;
}

export const useSessionStore = create<SessionStoreState>((set, get) => ({
  workspace: 'dashboard',
  selection: null,
  rightDockTab: 'properties',
  bottomDockTab: 'validation',
  leftRailCollapsed: false,
  density: loadDensity(),
  settingsOpen: false,
  newProjectRequest: 0,

  setWorkspace: (workspace) => set({ workspace }),
  select: (selection) => set({ selection }),
  setRightDockTab: (rightDockTab) => set({ rightDockTab }),
  setBottomDockTab: (bottomDockTab) => set({ bottomDockTab }),
  toggleLeftRail: () => set({ leftRailCollapsed: !get().leftRailCollapsed }),
  setDensity: (density) => {
    if (!DENSITIES.includes(density)) return;
    try {
      localStorage.setItem('nodeweb.density', density);
    } catch {
      // localStorage unavailable — keep the in-memory preference only.
    }
    set({ density });
  },
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  requestNewProject: () => set({ newProjectRequest: get().newProjectRequest + 1 }),
}));
