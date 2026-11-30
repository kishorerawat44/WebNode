import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { useState } from 'react';
import { useSessionStore, type Density } from '../core/store/sessionStore';
import { AUTOSAVE_OPTIONS, readAutosaveSeconds, writeAutosaveSeconds } from '../core/store/sync';

/**
 * Settings dialog (§9.2) — app preferences. Density (comfortable /
 * compact, §14) is applied app-wide through `:root[data-density]`, which
 * scales Tailwind's spacing unit (src/styles/index.css), and persisted as
 * an app preference in localStorage. The shortcut configuration UI ships
 * when shortcuts become user-configurable.
 */
export function SettingsDialog() {
  const open = useSessionStore((s) => s.settingsOpen);
  const setOpen = useSessionStore((s) => s.setSettingsOpen);
  const density = useSessionStore((s) => s.density);
  const setDensity = useSessionStore((s) => s.setDensity);
  const [autosave, setAutosave] = useState(readAutosaveSeconds);

  if (!open) return null;

  const options: { value: Density; label: string; description: string }[] = [
    {
      value: 'comfortable',
      label: 'Comfortable',
      description: 'Default layout — 4 px spacing unit.',
    },
    {
      value: 'compact',
      label: 'Compact',
      description: 'Tighter padding, gaps and panel sizes — 3.5 px spacing unit. Text size is unchanged.',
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
      <label className="mt-4 flex items-center justify-between gap-3 text-sm text-text-secondary">
        Autosave
        <select
          aria-label="Autosave interval"
          value={autosave}
          onChange={(event) => {
            const seconds = Number(event.target.value);
            writeAutosaveSeconds(seconds);
            setAutosave(seconds);
          }}
          className="rounded-control border border-border-base bg-elevated px-2 py-1 text-sm text-text-primary"
        >
          {AUTOSAVE_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s === 0 ? 'Off' : s < 60 ? `Every ${s} seconds` : `Every ${s / 60} minute${s === 60 ? '' : 's'}`}
            </option>
          ))}
        </select>
      </label>
      <p className="mt-1 text-xs text-text-muted">
        Unsaved changes are also kept for crash recovery. Projects upgraded from an older format are never autosaved
        before you save them once.
      </p>
    </Dialog>
  );
}
