/**
 * Preset library panel (docs/PRESETS.md), shown in the left rail. Drag a
 * preset onto the Website Canvas (sections), the 3D viewport (3D presets,
 * or an interaction onto an object) or the node graph (interactions), or
 * click + to add it.
 */
import { useState, type DragEvent } from 'react';
import { GripVertical, Plus } from 'lucide-react';
import { useDocumentStore } from '../core/store/documentStore';
import { useSessionStore } from '../core/store/sessionStore';
import type { WorkspaceId } from '../core/store/sessionStore';
import { PRESET_KIND_LABELS, PRESET_MIME, PRESETS, type Preset, type PresetKind } from '../presets/library';
import { insertInteractionPreset, insertLightingPreset, insertScenePreset, insertSectionPreset, selectedInteractionTarget } from '../presets/presetActions';
import { IconButton } from '../ui/IconButton';
import { cn } from '../ui/cn';

const KINDS: PresetKind[] = ['section', 'object3d', 'lighting', 'interaction'];

export function defaultPresetKind(workspace: WorkspaceId): PresetKind {
  if (workspace === 'viewport3d') return 'object3d';
  if (workspace === 'nodeEditor' || workspace === 'timeline') return 'interaction';
  return 'section';
}

const TARGET_LABEL = { object: 'a 3D object', mesh: 'a mesh or 3D text', camera: 'a camera' } as const;

function PresetCard({ preset }: { preset: Preset }) {
  // Re-render when the selection or document changes (interaction targets).
  useSessionStore((s) => s.selection);
  useDocumentStore((s) => s.document?.scene.objects);
  const target = preset.kind === 'interaction' ? selectedInteractionTarget(preset.id) : null;
  const addDisabled = preset.kind === 'interaction' && !target;

  const onDragStart = (e: DragEvent) => {
    e.dataTransfer.setData(PRESET_MIME, preset.id);
    e.dataTransfer.setData('text/plain', preset.label);
    e.dataTransfer.effectAllowed = 'copy';
  };
  const add = () => {
    if (preset.kind === 'section') insertSectionPreset(preset.id);
    else if (preset.kind === 'object3d') insertScenePreset(preset.id);
    else if (preset.kind === 'lighting') insertLightingPreset(preset.id);
    else if (target) insertInteractionPreset(preset.id, target);
  };

  return (
    <li
      draggable
      onDragStart={onDragStart}
      data-preset-id={preset.id}
      className="group flex cursor-grab items-start gap-1 rounded-control border border-border-base bg-canvas px-1.5 py-1.5 hover:border-accent/60 active:cursor-grabbing"
      title={`${preset.description} Drag it into the workspace, or click +.`}
    >
      <GripVertical size={14} className="mt-0.5 shrink-0 text-text-muted" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-text-primary">{preset.label}</p>
        <p className="line-clamp-2 text-[11px] leading-snug text-text-muted">{preset.description}</p>
      </div>
      <IconButton
        label={`Add ${preset.label}`}
        size={14}
        disabled={addDisabled}
        disabledReason={preset.kind === 'interaction' ? `select ${TARGET_LABEL[preset.target]} first, or drag it onto one in the 3D view` : undefined}
        onClick={add}
      >
        <Plus size={14} />
      </IconButton>
    </li>
  );
}

export function PresetLibrary({ initialKind }: { initialKind: PresetKind }) {
  const hasDoc = useDocumentStore((s) => s.document !== null);
  const [kind, setKind] = useState<PresetKind>(initialKind);
  if (!hasDoc) {
    return <p className="px-1 text-xs leading-relaxed text-text-muted">Open or create a project to use presets. Tip: start a new project from the NOVA Orb demo to see a finished site.</p>;
  }
  const items = PRESETS.filter((p) => p.kind === kind);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2" data-testid="preset-library">
      <div className="flex rounded-control border border-border-base text-[11px]" role="tablist" aria-label="Preset type">
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            className={cn('flex-1 px-1 py-1', kind === k ? 'bg-active font-medium text-accent' : 'text-text-secondary hover:bg-hover')}
            onClick={() => setKind(k)}
          >
            {PRESET_KIND_LABELS[k]}
          </button>
        ))}
      </div>
      <p className="px-0.5 text-[11px] leading-snug text-text-muted">
        {kind === 'section'
          ? 'Drag onto the Website Canvas page, or click + to add after the selection.'
          : kind === 'object3d'
            ? 'Drag into the 3D viewport to drop it on the ground, or click + to add it at the centre.'
            : kind === 'lighting'
              ? 'Moods change the fog, glow and lights; fixtures drop where you point in the 3D viewport. Click + to apply.'
            : 'Drag onto a 3D object in the viewport or onto the node graph, or select an object and click +.'}
      </p>
      <ul className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-0.5" aria-label={`${PRESET_KIND_LABELS[kind]} presets`}>
        {items.map((p) => (
          <PresetCard key={p.id} preset={p} />
        ))}
      </ul>
    </div>
  );
}
