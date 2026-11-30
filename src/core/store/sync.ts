/**
 * Cross-store synchronisation, installed once at app start:
 *
 *  - Selection pruning (TD-021 rule 3): after every document change, ids
 *    that no longer exist are removed from the selection.
 *  - Active page: falls back to the first page when the active one is gone.
 *  - Crash recovery: every document change is snapshotted (debounced) to
 *    localStorage; the Dashboard offers to restore an unsaved snapshot.
 */
import { useDocumentStore } from './documentStore';
import { useSessionStore, type SelectionKind } from './sessionStore';
import { useEditorStore } from './editorStore';
import type { ProjectDocument } from '../document/types';
import type { ProjectRef } from '../persistence/types';

/** Ids that currently exist for a selection kind. */
export function liveIds(doc: ProjectDocument, kind: SelectionKind): Set<string> {
  switch (kind) {
    case 'object':
      return new Set(doc.scene.objects.map((o) => o.id));
    case 'section':
      return new Set(doc.website.pages.flatMap((p) => p.elements.map((e) => e.id)));
    case 'node':
      return new Set([...doc.nodeGraph.nodes.map((n) => n.id), ...doc.nodeGraph.comments.map((c) => c.id)]);
    case 'edge':
      return new Set(doc.nodeGraph.edges.map((e) => e.id));
    case 'track':
      return new Set(doc.animations.tracks.map((t) => t.id));
    case 'keyframe':
      return new Set(doc.animations.tracks.flatMap((t) => t.keyframes.map((k) => k.id)));
    case 'asset':
      return new Set(doc.assets.map((a) => a.id));
  }
}

export function pruneSelection(doc: ProjectDocument | null): void {
  const session = useSessionStore.getState();
  const { selection, selected } = session;
  if (!selection) return;
  if (!doc) {
    session.select(null);
    return;
  }
  const live = liveIds(doc, selection.kind);
  const kept = selected.filter((id) => live.has(id));
  if (kept.length === selected.length && live.has(selection.id)) return;
  session.selectMany(selection.kind, kept);
}

function syncActivePage(doc: ProjectDocument | null): void {
  const editor = useEditorStore.getState();
  if (!doc) {
    if (editor.activePageId !== null) editor.setActivePage(null);
    return;
  }
  if (!doc.website.pages.some((p) => p.id === editor.activePageId)) {
    editor.setActivePage(doc.website.pages[0]?.id ?? null);
  }
}

/* ------------------------------------------------------------------ */
/* Crash recovery                                                      */
/* ------------------------------------------------------------------ */

export const RECOVERY_KEY = 'nodeweb.recovery.v1';

export interface RecoverySnapshot {
  ref: ProjectRef;
  savedAt: number;
  json: string;
}

export function readRecovery(): RecoverySnapshot | null {
  try {
    const raw = localStorage.getItem(RECOVERY_KEY);
    if (!raw) return null;
    const snap = JSON.parse(raw) as RecoverySnapshot;
    if (!snap || typeof snap.json !== 'string' || typeof snap.ref?.id !== 'string') return null;
    return snap;
  } catch {
    return null;
  }
}

export function clearRecovery(): void {
  try {
    localStorage.removeItem(RECOVERY_KEY);
  } catch {
    // ignore
  }
}

function writeRecovery(): void {
  const { document, projectRef, dirty } = useDocumentStore.getState();
  if (!document || !projectRef) return;
  if (!dirty) {
    clearRecovery();
    return;
  }
  try {
    const snap: RecoverySnapshot = { ref: projectRef, savedAt: Date.now(), json: JSON.stringify(document) };
    localStorage.setItem(RECOVERY_KEY, JSON.stringify(snap));
  } catch {
    // Quota exceeded or storage unavailable: recovery is best-effort.
  }
}

/* ------------------------------------------------------------------ */
/* Autosave                                                            */
/* ------------------------------------------------------------------ */

export const AUTOSAVE_KEY = 'nodeweb.autosave';
export const AUTOSAVE_OPTIONS = [0, 30, 60, 300] as const;

/** Autosave interval in seconds (0 = off). Default: 60 s. */
export function readAutosaveSeconds(): number {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (raw === null) return 60;
    const n = Number(raw);
    return (AUTOSAVE_OPTIONS as readonly number[]).includes(n) ? n : 60;
  } catch {
    return 60;
  }
}

export function writeAutosaveSeconds(seconds: number): void {
  try {
    localStorage.setItem(AUTOSAVE_KEY, String(seconds));
  } catch {
    // preference only
  }
}

/**
 * One autosave tick: saves when there are unsaved changes, no file
 * operation is running, and the project was not just upgraded from an
 * older format (the user must save that explicitly once, §8.3).
 */
export async function autosaveTick(): Promise<boolean> {
  const state = useDocumentStore.getState();
  if (!state.document || !state.projectRef || !state.dirty || state.busy) return false;
  if (state.document.meta.migratedFrom !== undefined) return false;
  return (await state.saveProject()) === 'ok';
}

let installed: (() => void) | null = null;

/** Install the subscriptions. Returns an uninstall function (tests). */
export function installStoreSync(recoveryDelayMs = 1500): () => void {
  if (installed) return installed;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const unsubscribe = useDocumentStore.subscribe((state, prev) => {
    if (state.document !== prev.document) {
      pruneSelection(state.document);
      syncActivePage(state.document);
    }
    if (state.document !== prev.document || state.dirty !== prev.dirty) {
      if (!state.document) {
        // Closed: a deliberate close (after the unsaved-changes guard) discards recovery.
        if (timer) clearTimeout(timer);
        if (prev.document) clearRecovery();
        return;
      }
      if (!state.dirty) {
        if (timer) clearTimeout(timer);
        clearRecovery();
        return;
      }
      if (timer) clearTimeout(timer);
      timer = setTimeout(writeRecovery, recoveryDelayMs);
    }
  });
  syncActivePage(useDocumentStore.getState().document);
  // Autosave checks every 5 s whether its interval elapsed since the last save attempt.
  let lastAutosave = Date.now();
  const autosaveTimer = setInterval(() => {
    const seconds = readAutosaveSeconds();
    if (seconds === 0 || Date.now() - lastAutosave < seconds * 1000) return;
    lastAutosave = Date.now();
    void autosaveTick();
  }, 5000);
  installed = () => {
    unsubscribe();
    clearInterval(autosaveTimer);
    if (timer) clearTimeout(timer);
    installed = null;
  };
  return installed;
}
