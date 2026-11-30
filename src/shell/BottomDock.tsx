import { ValidationPanel } from '../workspaces/validation/ValidationPanel';

/**
 * Bottom dock (§4.1) — contextual panel area. Milestone 3.1R: the dock
 * hosts the Validation panel only. The former Timeline / Node Editor tabs
 * did not show panels — they navigated the main workspace — so they were
 * removed; those editors are available from the top-bar workspace tabs.
 * Dockable timeline/graph panels arrive with the Phase 4 panel system.
 */
export function BottomDock() {
  return (
    <footer
      className="flex h-44 shrink-0 flex-col border-t border-border-base bg-panel"
      aria-label="Bottom dock"
      data-testid="bottom-dock"
    >
      <div className="min-h-0 flex-1">
        <ValidationPanel />
      </div>
    </footer>
  );
}
