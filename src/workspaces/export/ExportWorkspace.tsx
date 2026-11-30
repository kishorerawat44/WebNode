import { Package2 } from 'lucide-react';
import { EmptyWorkspaceScreen } from '../empty/EmptyWorkspaceScreen';

/**
 * Export workspace (§5.9). Phase 3.1: honest empty state — the export
 * engine lands in Phase 21.
 */
export function ExportWorkspace() {
  return (
    <EmptyWorkspaceScreen
      icon={Package2}
      title="Website Export"
      description="Export a complete, production-ready static website — HTML, CSS, JavaScript, 3D assets and animations, ready for any static host."
      phaseNote="The export engine arrives in Phase 21 (Website export engine)."
    />
  );
}
