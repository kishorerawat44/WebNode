import { Shell } from './shell/Shell';
import { SettingsDialog } from './shell/SettingsDialog';
import { FileDialogs } from './shell/FileDialogs';
import { BugReportDialog } from './diagnostics/BugReportDialog';
import { useShortcuts } from './core/shortcuts/useShortcuts';
import { useCloseGuard } from './core/files/useCloseGuard';
import { useEffect } from 'react';
import { installStoreSync } from './core/store/sync';
import { installEditorRuntime } from './runtime/editorRuntime';
import { installAssetRuntime } from './runtime/assets/assetRuntime';
import { installEditorScene } from './runtime/three/editorScene';

/**
 * NODEWEB application root. Wires global keyboard shortcuts and the
 * unsaved-changes close guard, and renders the persistent shell with the
 * app-level dialogs (settings, file dialogs, unsaved-changes prompt).
 */
export function App() {
  useShortcuts();
  useCloseGuard();
  useEffect(() => installStoreSync(), []);
  useEffect(() => installEditorRuntime(), []);
  useEffect(() => {
    const offAssets = installAssetRuntime();
    const offScene = installEditorScene();
    return () => {
      offAssets();
      offScene();
    };
  }, []);

  return (
    <>
      <Shell />
      <SettingsDialog />
      <FileDialogs />
      <BugReportDialog />
    </>
  );
}
