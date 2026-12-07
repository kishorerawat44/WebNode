/**
 * Editor commands for the preset library: apply a preset to the open
 * project as one undoable edit, select what was created and report the
 * result. Used by the Presets rail (click +) and by the drop targets in
 * the Website Canvas, 3D viewport and node graph.
 */
import type { Vec2, Vec3 } from '../core/document/types';
import { useDocumentStore } from '../core/store/documentStore';
import { useEditorStore } from '../core/store/editorStore';
import { useSessionStore } from '../core/store/sessionStore';
import { useToastStore } from '../core/store/toastStore';
import { applyInteractionPreset, applyLightingPreset, applyScenePreset, applySectionPreset, findPreset, interactionTargets, PRESET_DROP_HINT, PRESET_MIME, sectionIndex, type Applied, type PresetKind } from './library';

const toast = (kind: 'success' | 'error' | 'info', message: string) => useToastStore.getState().push(kind, message);

function commit(run: () => Applied, label: string, onDone: (ids: string[]) => void): boolean {
  let applied: Applied;
  try {
    applied = run();
  } catch (error) {
    toast('error', (error as Error).message);
    return false;
  }
  useDocumentStore.getState().replaceDocument(applied.doc);
  onDone(applied.ids);
  toast('success', label);
  return true;
}

function activePageId(): string | null {
  const doc = useDocumentStore.getState().document;
  if (!doc) return null;
  const id = useEditorStore.getState().activePageId;
  return (doc.website.pages.find((p) => p.id === id) ?? doc.website.pages[0])?.id ?? null;
}

/** Add a section preset to the active page: before/after the section containing `elementId`, else after the selection, else at the end. */
export function insertSectionPreset(presetId: string, drop?: { elementId: string | null; after: boolean }): boolean {
  const doc = useDocumentStore.getState().document;
  const pageId = activePageId();
  if (!doc || !pageId) return false;
  const page = doc.website.pages.find((p) => p.id === pageId)!;
  const session = useSessionStore.getState();
  const anchor = drop ? drop.elementId : session.selection?.kind === 'section' ? session.selection.id : null;
  const index = sectionIndex(page, anchor && page.elements.some((e) => e.id === anchor) ? anchor : null, drop?.after ?? true);
  const label = findPreset(presetId)?.label ?? 'Preset';
  return commit(() => applySectionPreset(doc, presetId, pageId, index), `Added “${label}” to ${page.name}.`, (ids) => {
    if (ids[0]) useSessionStore.getState().select({ kind: 'section', id: ids[0] });
  });
}

/** Add a 3D preset at `at` (ground point under the cursor; default: the origin). */
export function insertScenePreset(presetId: string, at?: Vec3): boolean {
  const doc = useDocumentStore.getState().document;
  if (!doc) return false;
  const label = findPreset(presetId)?.label ?? 'Preset';
  return commit(() => applyScenePreset(doc, presetId, at), `Added “${label}”. Press Play to see it move.`, (ids) => {
    useSessionStore.getState().selectMany('object', ids);
  });
}

/**
 * Apply a lighting preset (fixtures land at `at`). Created fixtures are
 * selected; a mood-only preset clears the selection so Properties shows
 * the scene's lighting & glow settings.
 */
export function insertLightingPreset(presetId: string, at?: Vec3): boolean {
  const doc = useDocumentStore.getState().document;
  if (!doc) return false;
  const label = findPreset(presetId)?.label ?? 'Lighting';
  return commit(() => applyLightingPreset(doc, presetId, at), `Applied “${label}”. Fine-tune it in Properties.`, (ids) => {
    if (ids.length) useSessionStore.getState().selectMany('object', ids);
    else useSessionStore.getState().select(null);
  });
}

/** The object an interaction preset will drive when added with +: the selected object, if it is a valid target. */
export function selectedInteractionTarget(presetId: string): string | null {
  const doc = useDocumentStore.getState().document;
  const sel = useSessionStore.getState().selection;
  if (!doc || sel?.kind !== 'object') return null;
  return interactionTargets(doc, presetId).includes(sel.id) ? sel.id : null;
}

export function insertInteractionPreset(presetId: string, targetId: string, origin?: Vec2): boolean {
  const doc = useDocumentStore.getState().document;
  if (!doc) return false;
  const label = findPreset(presetId)?.label ?? 'Interaction';
  const target = doc.scene.objects.find((o) => o.id === targetId)?.name ?? 'the object';
  return commit(() => applyInteractionPreset(doc, presetId, targetId, origin), `Added “${label}” to ${target}. Press Play to try it.`, () => {});
}

/* ------------------------------------------------------------------ */
/* Drag and drop                                                       */
/* ------------------------------------------------------------------ */

interface DataTransferLike {
  types: readonly string[];
  getData(type: string): string;
}

export function isPresetDrag(dt: DataTransferLike | null): boolean {
  return !!dt && Array.from(dt.types).includes(PRESET_MIME);
}

/** The dropped preset; shows a hint and returns null when it is not of an accepted kind. */
export function droppedPreset(dt: DataTransferLike, accept: readonly PresetKind[]) {
  const p = findPreset(dt.getData(PRESET_MIME));
  if (!p) return null;
  if (!accept.includes(p.kind)) {
    toast('info', PRESET_DROP_HINT[p.kind]);
    return null;
  }
  return p;
}
