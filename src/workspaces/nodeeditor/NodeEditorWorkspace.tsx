import { Workflow } from 'lucide-react';
import { EmptyWorkspaceScreen } from '../empty/EmptyWorkspaceScreen';

/**
 * Node Editor workspace (§6). Phase 3.1: honest empty state — the visual
 * node editor on @xyflow/react lands in Phase 5.
 */
export function NodeEditorWorkspace() {
  return (
    <EmptyWorkspaceScreen
      icon={Workflow}
      title="Node Editor"
      description="Your graph is empty. Connect input, 3D, animation, effect, logic and output nodes with typed wires to drive your website."
      phaseNote="The visual node editor arrives in Phase 5 (Node editor)."
    />
  );
}
