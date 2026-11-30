import { useSessionStore } from '../core/store/sessionStore';
import { WORKSPACES } from '../workspaces/registry';

/**
 * Main workspace area (§4.1) — renders the active workspace's real host
 * component from the registry.
 */
export function WorkspaceArea() {
  const workspace = useSessionStore((s) => s.workspace);
  const entry = WORKSPACES.find((item) => item.id === workspace) ?? WORKSPACES[0];
  const Component = entry.component;

  return (
    <main className="min-w-0 flex-1 bg-canvas" data-testid="workspace-area">
      <Component />
    </main>
  );
}
