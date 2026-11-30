import { useSessionStore } from '../core/store/sessionStore';
import { Tabs } from '../ui/Tabs';
import { ValidationPanel } from '../workspaces/validation/ValidationPanel';

/**
 * Bottom dock (§4.1) — contextual panels. The Timeline and Node Editor
 * tabs route to their workspaces (real navigation); the Validation tab
 * shows the live graph/document validation summary.
 */
export function BottomDock() {
  const tab = useSessionStore((s) => s.bottomDockTab);
  const setTab = useSessionStore((s) => s.setBottomDockTab);
  const setWorkspace = useSessionStore((s) => s.setWorkspace);

  return (
    <footer className="flex h-44 shrink-0 flex-col border-t border-border-base bg-panel">
      <Tabs
        items={[
          { id: 'timeline', label: 'Timeline' },
          { id: 'nodeEditor', label: 'Node Editor' },
          { id: 'validation', label: 'Validation' },
        ]}
        active={tab}
        onChange={(id) => {
          if (id === 'validation') {
            setTab('validation');
          } else {
            // Timeline / Node Editor tabs open their workspace in the main area.
            setWorkspace(id as 'timeline' | 'nodeEditor');
            setTab(id as 'timeline' | 'nodeEditor');
          }
        }}
      />
      <div className="min-h-0 flex-1">
        <ValidationPanel />
      </div>
    </footer>
  );
}
