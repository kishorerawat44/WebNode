import { Eye } from 'lucide-react';
import { EmptyWorkspaceScreen } from '../empty/EmptyWorkspaceScreen';

/**
 * Preview workspace (§5.8). Phase 3.1: honest empty state — the live
 * IR-runtime preview lands in Phase 20.
 */
export function PreviewWorkspace() {
  return (
    <EmptyWorkspaceScreen
      icon={Eye}
      title="Live Preview"
      description="See exactly what your exported website will do — the full site with 3D, animation and interactions, running the same runtime as export."
      phaseNote="Live preview arrives in Phase 20 (Live website preview)."
    />
  );
}
