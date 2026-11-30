import { FolderOpen } from 'lucide-react';
import { EmptyWorkspaceScreen } from '../empty/EmptyWorkspaceScreen';

/**
 * Asset Browser workspace (§5.6). Phase 3.1: honest empty state — the
 * import pipeline and asset library land in Phase 9.
 */
export function AssetBrowser() {
  return (
    <EmptyWorkspaceScreen
      icon={FolderOpen}
      title="Asset Browser"
      description="No assets yet — import 3D models, images, video, textures and audio, then drag them into your scene or canvas."
      phaseNote="Asset import and management arrive in Phase 9 (Asset importing and management)."
    />
  );
}
