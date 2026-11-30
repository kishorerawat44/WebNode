import { Shell } from './shell/Shell';
import { SettingsDialog } from './shell/SettingsDialog';
import { useShortcuts } from './core/shortcuts/useShortcuts';

/**
 * NODEWEB application root. Wires global keyboard shortcuts and renders
 * the persistent shell with the settings dialog.
 */
export function App() {
  useShortcuts();

  return (
    <>
      <Shell />
      <SettingsDialog />
    </>
  );
}
