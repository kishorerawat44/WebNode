/**
 * 3D viewport workspace (§5): toolbar + the WebGL canvas (lazy-loaded so
 * three.js is only fetched when the 3D editor or preview is opened).
 */
import { lazy, Suspense, useMemo, useState, type DragEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type WheelEvent } from 'react';
import type { PointerButton } from '../../engine/lab';
import { Box } from 'lucide-react';
import { useDocumentStore } from '../../core/store/documentStore';
import { useEditorStore } from '../../core/store/editorStore';
import { EmptyWorkspaceScreen } from '../empty/EmptyWorkspaceScreen';
import { ViewportToolbar } from './ViewportToolbar';
import { deleteSelectedObjects, duplicateSelectedObjects, groupSelectedObjects } from './sceneActions';
import { useViewportView } from './viewportView';
import { useSessionStore } from '../../core/store/sessionStore';
import { editorRuntime } from '../../runtime/editorRuntime';
import { useToastStore } from '../../core/store/toastStore';
import { interactionTargets } from '../../presets/library';
import { droppedPreset, insertInteractionPreset, insertLightingPreset, insertScenePreset, isPresetDrag, selectedInteractionTarget } from '../../presets/presetActions';
import { probeDrop } from './viewportDrop';
import { cn } from '../../ui/cn';

const ViewportCanvas = lazy(() => import('./ViewportCanvas'));

/** WebGL2 is the baseline (PROJECT_MASTER_PLAN §2). */
export function hasWebGL2(): boolean {
  try {
    if (typeof document === 'undefined') return false;
    const canvas = document.createElement('canvas');
    return !!canvas.getContext?.('webgl2');
  } catch {
    return false;
  }
}

const BUTTONS: Record<number, PointerButton> = { 0: 'primary', 1: 'middle', 2: 'secondary' };

/** While playing, the viewport behaves like the published page: input goes to the graph. */
export const playInput = {
  pointerDown(e: ReactPointerEvent) {
    const b = BUTTONS[e.button];
    if (b && useEditorStore.getState().playing) editorRuntime.pointerDown(b);
  },
  pointerUp(e: ReactPointerEvent) {
    const b = BUTTONS[e.button];
    if (b && useEditorStore.getState().playing) editorRuntime.pointerUp(b);
  },
  wheel(e: WheelEvent) {
    if (!useEditorStore.getState().playing) return;
    editorRuntime.setScrollProgress(editorRuntime.scrollProgress + e.deltaY / 2000);
  },
  keyUp(e: KeyboardEvent) {
    if (useEditorStore.getState().playing && e.code) editorRuntime.keyUp(e.code);
  },
};

export function onViewportKey(e: KeyboardEvent<HTMLElement>): void {
  const target = e.target as HTMLElement;
  if (target.closest('input, textarea, select, [contenteditable="true"]')) return;
  if (useEditorStore.getState().playing) {
    if (e.key === 'Escape') useEditorStore.getState().setPlaying(false);
    else if (!e.repeat && e.code) editorRuntime.keyDown(e.code);
    e.preventDefault();
    return;
  }
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  const editor = useEditorStore.getState();
  let handled = true;
  if (!mod && key === 'q') editor.setTool('select');
  else if (!mod && key === 'g') editor.setTool('translate');
  else if (!mod && key === 'r') editor.setTool('rotate');
  else if (!mod && key === 's') editor.setTool('scale');
  else if (!mod && key === 'f') useViewportView.getState().focusSelection();
  else if (key === 'delete' || key === 'backspace') deleteSelectedObjects();
  else if (mod && key === 'd') duplicateSelectedObjects();
  else if (mod && !e.shiftKey && key === 'g') groupSelectedObjects();
  else if (mod && key === 'a') {
    const doc = useDocumentStore.getState().document;
    if (doc) useSessionStore.getState().selectMany('object', doc.scene.objects.map((o) => o.id));
  } else handled = false;
  if (handled) {
    e.preventDefault();
    e.stopPropagation();
  }
}

/**
 * Preset drops (docs/PRESETS.md): 3D presets land on the ground under the
 * cursor (the origin without WebGL); interactions attach to the object
 * under the cursor (the selected object without WebGL).
 */
export function dropPresetInViewport(dt: DataTransfer, clientX: number, clientY: number): void {
  const preset = droppedPreset(dt, ['object3d', 'lighting', 'interaction']);
  const doc = useDocumentStore.getState().document;
  if (!preset || !doc) return;
  const hit = probeDrop(clientX, clientY);
  if (preset.kind === 'object3d') {
    insertScenePreset(preset.id, hit?.ground ?? undefined);
    return;
  }
  if (preset.kind === 'lighting') {
    insertLightingPreset(preset.id, hit?.ground ?? undefined);
    return;
  }
  if (preset.kind !== 'interaction') return;
  const valid = interactionTargets(doc, preset.id);
  const target = hit ? hit.objectIds.find((id) => valid.includes(id)) : selectedInteractionTarget(preset.id);
  if (target) insertInteractionPreset(preset.id, target);
  else {
    const what = preset.target === 'camera' ? 'a camera (use the node graph or select it and click +)' : preset.target === 'mesh' ? 'a mesh or 3D text' : 'a 3D object';
    useToastStore.getState().push('info', `Drop “${preset.label}” onto ${what}.`);
  }
}

export function Viewport3D() {
  const [dropping, setDropping] = useState(false);
  const hasDocument = useDocumentStore((s) => s.document !== null);
  const webgl = useMemo(() => hasWebGL2(), []);
  if (!hasDocument) {
    return (
      <EmptyWorkspaceScreen icon={Box} title="3D Viewport" description="Open or create a project to build a 3D scene." />
    );
  }
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="viewport-3d">
      <ViewportToolbar />
      <div
        className={cn('relative min-h-0 flex-1 outline-none', dropping && 'ring-2 ring-inset ring-accent')}
        tabIndex={0}
        onDragOver={(e: DragEvent) => {
          if (!isPresetDrag(e.dataTransfer)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setDropping(true);
        }}
        onDragLeave={(e: DragEvent) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
        }}
        onDrop={(e: DragEvent) => {
          setDropping(false);
          if (!isPresetDrag(e.dataTransfer)) return;
          e.preventDefault();
          dropPresetInViewport(e.dataTransfer, e.clientX, e.clientY);
        }}
        onKeyDown={onViewportKey}
        onKeyUp={playInput.keyUp}
        onPointerDown={playInput.pointerDown}
        onPointerUp={playInput.pointerUp}
        onWheel={playInput.wheel}
        aria-label="3D viewport"
      >
        {webgl ? (
          <Suspense fallback={<p className="p-4 text-sm text-text-muted">Loading 3D engine…</p>}>
            <ViewportCanvas />
          </Suspense>
        ) : (
          <div className="flex h-full items-center justify-center p-6 text-center text-sm text-text-secondary" data-testid="no-webgl">
            WebGL2 is not available in this browser, so the 3D viewport cannot render. The scene can still be edited from
            the Outline and Properties panels.
          </div>
        )}
      </div>
    </div>
  );
}
