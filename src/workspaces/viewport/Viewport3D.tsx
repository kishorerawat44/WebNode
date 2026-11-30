import { Box } from 'lucide-react';
import { EmptyWorkspaceScreen } from '../empty/EmptyWorkspaceScreen';

/**
 * 3D Viewport workspace (§5.3). Phase 3.1: honest empty state — the
 * renderer, gizmos and transforms land in Phase 8.
 */
export function Viewport3D() {
  return (
    <EmptyWorkspaceScreen
      icon={Box}
      title="3D Viewport"
      description="Scene is empty — place and transform 3D objects, set up cameras and lights, and preview your scene in real time."
      phaseNote="The 3D engine and viewport tools arrive in Phase 8 (3D viewport)."
    />
  );
}
