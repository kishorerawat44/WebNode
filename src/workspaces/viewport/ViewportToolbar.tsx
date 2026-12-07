/** 3D viewport toolbar: add objects, transform tools, view options, edit commands. */
import { useState } from 'react';
import {
  Axis3d,
  Camera,
  Copy,
  Focus,
  Grid3x3,
  Group,
  Magnet,
  Pause,
  Play,
  Square,
  MousePointer2,
  Move3d,
  Plus,
  Rotate3d,
  Scale3d,
  Trash2,
  Ungroup,
} from 'lucide-react';
import { useDocumentStore } from '../../core/store/documentStore';
import { editorRuntime } from '../../runtime/editorRuntime';
import { useEditorStore, type TransformTool } from '../../core/store/editorStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { GEOMETRY_LABELS, LIGHT_LABELS } from '../../core/document/factory';
import type { GeometryType, LightType } from '../../core/document/types';
import { ContextMenu, type MenuEntry } from '../../ui/ContextMenu';
import { IconButton } from '../../ui/IconButton';
import { cn } from '../../ui/cn';
import {
  addSceneObject,
  deleteSelectedObjects,
  duplicateSelectedObjects,
  groupSelectedObjects,
  ungroupSelected,
} from './sceneActions';
import { useViewportView, type CameraPreset } from './viewportView';

const GEOMETRIES: GeometryType[] = ['box', 'sphere', 'plane', 'cylinder', 'cone', 'torus'];
const LIGHTS: LightType[] = ['directional', 'point', 'spot', 'ambient', 'hemisphere', 'area'];

const TOOLS: { id: TransformTool; label: string; icon: typeof Move3d }[] = [
  { id: 'select', label: 'Select (Q)', icon: MousePointer2 },
  { id: 'translate', label: 'Move (G)', icon: Move3d },
  { id: 'rotate', label: 'Rotate (R)', icon: Rotate3d },
  { id: 'scale', label: 'Scale (S)', icon: Scale3d },
];

export function addMenuItems(): MenuEntry[] {
  return [
    ...GEOMETRIES.map((g) => ({ id: `mesh-${g}`, label: GEOMETRY_LABELS[g], onSelect: () => void addSceneObject({ kind: 'mesh', geometry: g }) })),
    { id: 'text', label: '3D Text', onSelect: () => void addSceneObject({ kind: 'text' }) },
    'separator',
    ...LIGHTS.map((l) => ({ id: `light-${l}`, label: LIGHT_LABELS[l], onSelect: () => void addSceneObject({ kind: 'light', light: l }) })),
    'separator',
    { id: 'camera', label: 'Camera', onSelect: () => void addSceneObject({ kind: 'camera' }) },
    { id: 'group', label: 'Empty group', onSelect: () => void addSceneObject({ kind: 'group' }) },
  ];
}

export function ViewportToolbar() {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const tool = useEditorStore((s) => s.tool);
  const setTool = useEditorStore((s) => s.setTool);
  const projection = useEditorStore((s) => s.projection);
  const setProjection = useEditorStore((s) => s.setProjection);
  const showGrid = useEditorStore((s) => s.showGrid);
  const showAxes = useEditorStore((s) => s.showAxes);
  const snap = useEditorStore((s) => s.snap);
  const toggleGrid = useEditorStore((s) => s.toggleGrid);
  const toggleAxes = useEditorStore((s) => s.toggleAxes);
  const toggleSnap = useEditorStore((s) => s.toggleSnap);
  const view = useViewportView();
  const playing = useEditorStore((s) => s.playing);
  const setPlaying = useEditorStore((s) => s.setPlaying);
  const scrollProgress = useEditorStore((s) => s.scrollProgress);
  const selection = useSessionStore((s) => s.selection);
  const selected = useSessionStore((s) => s.selected);
  const doc = useDocumentStore((s) => s.document);
  const ids = selection?.kind === 'object' ? selected : [];
  const none = ids.length === 0;
  const hasGroup = ids.some((id) => doc?.scene.objects.find((o) => o.id === id)?.kind === 'group');
  const hasCamera = !!doc?.scene.activeCameraId;

  return (
    <div className="flex h-9 shrink-0 items-center gap-1 border-b border-border-base bg-panel px-2" data-testid="viewport-toolbar">
      <button
        type="button"
        className="inline-flex items-center gap-1 rounded-control bg-accent-soft px-2 py-1 text-xs font-medium text-accent hover:bg-accent/20"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setMenu({ x: r.left, y: r.bottom + 4 });
        }}
        aria-haspopup="menu"
      >
        <Plus size={14} /> Add
      </button>
      <div className="mx-1 h-5 border-l border-border-base" />
      {TOOLS.map((t) => (
        <IconButton
          key={t.id}
          label={t.label}
          aria-pressed={tool === t.id}
          className={cn(tool === t.id && 'bg-active text-accent')}
          onClick={() => setTool(t.id)}
        >
          <t.icon size={16} />
        </IconButton>
      ))}
      <IconButton label={snap ? 'Snapping on' : 'Snapping off'} aria-pressed={snap} className={cn(snap && 'text-accent')} onClick={toggleSnap}>
        <Magnet size={16} />
      </IconButton>
      <div className="mx-1 h-5 border-l border-border-base" />
      <IconButton label="Duplicate (Ctrl+D)" disabled={none} disabledReason="Select an object" onClick={duplicateSelectedObjects}>
        <Copy size={16} />
      </IconButton>
      <IconButton label="Group (Ctrl+G)" disabled={none} disabledReason="Select objects" onClick={groupSelectedObjects}>
        <Group size={16} />
      </IconButton>
      <IconButton label="Ungroup" disabled={!hasGroup} disabledReason="Select a group" onClick={ungroupSelected}>
        <Ungroup size={16} />
      </IconButton>
      <IconButton label="Delete (Del)" disabled={none} disabledReason="Select an object" onClick={deleteSelectedObjects}>
        <Trash2 size={16} />
      </IconButton>
      <IconButton label="Focus selection (F)" disabled={none} disabledReason="Select an object" onClick={view.focusSelection}>
        <Focus size={16} />
      </IconButton>
      <div className="flex-1" />
      <select
        aria-label="View preset"
        className="rounded-control border border-border-base bg-elevated px-1.5 py-0.5 text-xs text-text-primary"
        value={view.preset}
        onChange={(e) => view.setPreset(e.target.value as CameraPreset)}
      >
        <option value="perspective">Perspective view</option>
        <option value="front">Front</option>
        <option value="back">Back</option>
        <option value="right">Right</option>
        <option value="left">Left</option>
        <option value="top">Top</option>
      </select>
      <button
        type="button"
        className="rounded-control px-2 py-0.5 text-xs text-text-secondary hover:bg-hover"
        onClick={() => setProjection(projection === 'perspective' ? 'orthographic' : 'perspective')}
        title="Toggle perspective / orthographic"
      >
        {projection === 'perspective' ? 'Persp' : 'Ortho'}
      </button>
      <IconButton
        label={view.throughCamera ? 'Exit camera view' : 'View through active camera'}
        aria-pressed={view.throughCamera}
        className={cn(view.throughCamera && 'text-accent')}
        disabled={!hasCamera}
        disabledReason="Add a camera first"
        onClick={view.toggleThroughCamera}
      >
        <Camera size={16} />
      </IconButton>
      <IconButton label={showGrid ? 'Hide grid' : 'Show grid'} aria-pressed={showGrid} className={cn(showGrid && 'text-accent')} onClick={toggleGrid}>
        <Grid3x3 size={16} />
      </IconButton>
      <IconButton label={showAxes ? 'Hide axes' : 'Show axes'} aria-pressed={showAxes} className={cn(showAxes && 'text-accent')} onClick={toggleAxes}>
        <Axis3d size={16} />
      </IconButton>
      <div className="flex-1" />
      {playing && (
        <label className="flex items-center gap-1 text-[11px] text-text-secondary" title="Simulated page scroll (mouse wheel over the viewport while playing)">
          Scroll
          <input
            type="range"
            aria-label="Simulated scroll"
            className="w-24 accent-accent"
            min={0}
            max={1}
            step={0.01}
            value={scrollProgress}
            onChange={(e) => editorRuntime.setScrollProgress(Number(e.target.value))}
          />
          <span className="w-8 font-mono">{Math.round(scrollProgress * 100)}%</span>
        </label>
      )}
      <IconButton
        label={playing ? 'Pause interactions (Esc)' : 'Play — run animations and interactions'}
        aria-pressed={playing}
        className={cn(playing && 'text-accent')}
        onClick={() => setPlaying(!playing)}
      >
        {playing ? <Pause size={16} /> : <Play size={16} />}
      </IconButton>
      <IconButton label="Stop and reset" onClick={() => editorRuntime.resetPlayback()}>
        <Square size={14} />
      </IconButton>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={addMenuItems()} onClose={() => setMenu(null)} label="Add object" />}
    </div>
  );
}
