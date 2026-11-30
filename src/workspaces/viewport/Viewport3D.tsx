/**
 * 3D viewport workspace (§5): toolbar + the WebGL canvas (lazy-loaded so
 * three.js is only fetched when the 3D editor or preview is opened).
 */
import { lazy, Suspense, useMemo, type KeyboardEvent } from 'react';
import { Box } from 'lucide-react';
import { useDocumentStore } from '../../core/store/documentStore';
import { useEditorStore } from '../../core/store/editorStore';
import { EmptyWorkspaceScreen } from '../empty/EmptyWorkspaceScreen';
import { ViewportToolbar } from './ViewportToolbar';
import { deleteSelectedObjects, duplicateSelectedObjects, groupSelectedObjects } from './sceneActions';
import { useViewportView } from './viewportView';
import { useSessionStore } from '../../core/store/sessionStore';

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

export function onViewportKey(e: KeyboardEvent<HTMLElement>): void {
  const target = e.target as HTMLElement;
  if (target.closest('input, textarea, select, [contenteditable="true"]')) return;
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

export function Viewport3D() {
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
      <div className="relative min-h-0 flex-1 outline-none" tabIndex={0} onKeyDown={onViewportKey} aria-label="3D viewport">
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
