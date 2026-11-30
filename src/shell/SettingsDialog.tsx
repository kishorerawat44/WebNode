import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { useSessionStore, type Density } from '../core/store/sessionStore';

/**
 * Settings dialog (§9.2) — app preferences. Phase 3.1 implements the
 * density preference (comfortable / compact, §14 accessibility); the
 * shortcut configuration UI ships when shortcuts are user-configurable.
 */
export function SettingsDialog() {
  const open = useSessionStore((s) => s.settingsOpen);
  const setOpen = useSessionStore((s) => s.setSettingsOpen);
  const density = useSessionStore((s) => s.density);
  const setDensity = useSessionStore((s) => s.setDensity);

  if (!open) return null;

  const options: { value: Density; label: string; description: string }[] = [
    {
      value: 'comfortable',
      label: 'Comfortable',
      description: 'Default spacing for the viewport, graph and timeline.',
    },
    {
      value: 'compact',
      label: 'Compact',
      description: 'Denser layout for more content on screen.',
    },
  ];

  return (
    <Dialog
      title="Settings"
      onClose={() => setOpen(false)}
      footer={
        <Button variant="primary" onClick={() => setOpen(false)}>
          Done
        </Button>
      }
    >
      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-medium text-text-secondary">Density</legend>
        {options.map((option) => (
          <label
            key={option.value}
            className={`flex cursor-pointer items-start gap-3 rounded-panel border p-3 transition-colors ${
              density === option.value ? 'border-accent bg-accent-soft' : 'border-border-base'
            }`}
          >
            <input
              type="radio"
              name="density"
              value={option.value}
              checked={density === option.value}
              onChange={() => setDensity(option.value)}
              className="mt-0.5 accent-[var(--color-accent)]"
            />
            <span>
              <span className="block text-sm text-text-primary">{option.label}</span>
              <span className="block text-xs text-text-muted">{option.description}</span>
            </span>
          </label>
        ))}
      </fieldset>
    </Dialog>
  );
}
