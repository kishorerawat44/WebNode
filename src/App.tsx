import { Shell } from './shell/Shell';
import { SettingsDialog } from './shell/SettingsDialog';
import { FileDialogs } from './shell/FileDialogs';
import { useShortcuts } from './core/shortcuts/useShortcuts';
import { useCloseGuard } from './core/files/useCloseGuard';

/**
 * NODEWEB application root. Wires global keyboard shortcuts and the
 * unsaved-changes close guard, and renders the persistent shell with the
 * app-level dialogs (settings, file dialogs, unsaved-changes prompt).
 */
export function App() {
  useShortcuts();
  useCloseGuard();

  return (
    <>
      <Shell />
      <SettingsDialog />
      <FileDialogs />
    </>
  );
}
