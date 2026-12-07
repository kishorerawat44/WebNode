/** Timeline commands (undoable document edits). */
import type { Interpolation } from '../../core/document/types';
import { useDocumentStore } from '../../core/store/documentStore';
import { useSessionStore } from '../../core/store/sessionStore';
import {
  deleteKeyframes,
  deleteTracks,
  findTrack,
  KEY_EPSILON,
  moveKeyframes,
  setInterpolation,
  setKeyframe,
} from '../../core/animation/trackOps';

export function hasKeyAt(targetId: string, property: string, time: number): boolean {
  const doc = useDocumentStore.getState().document;
  const track = doc ? findTrack(doc, targetId, property) : undefined;
  return !!track?.keyframes.some((k) => Math.abs(k.time - time) < KEY_EPSILON);
}

export function addKeyframeAt(targetId: string, property: string, time: number, value?: number): string | null {
  let id: string | null = null;
  useDocumentStore.getState().updateDocument((doc) => {
    id = setKeyframe(doc, targetId, property, time, value);
  });
  return id;
}

export function selectedKeyIds(): string[] {
  const s = useSessionStore.getState();
  return s.selection?.kind === 'keyframe' ? s.selected : [];
}

export function deleteSelectedKeys(): void {
  const ids = selectedKeyIds();
  if (!ids.length) return;
  useDocumentStore.getState().updateDocument((doc) => deleteKeyframes(doc, ids));
  useSessionStore.getState().select(null);
}

export function previewMoveKeys(ids: readonly string[], dt: number): void {
  useDocumentStore.getState().previewEdit((doc) => moveKeyframes(doc, ids, dt));
}

export function setKeysInterpolation(ids: readonly string[], interpolation: Interpolation): void {
  useDocumentStore.getState().updateDocument((doc) => setInterpolation(doc, ids, interpolation));
}

export function setKeyValue(id: string, value: number): void {
  useDocumentStore.getState().updateDocument((doc) => {
    for (const t of doc.animations.tracks) {
      const k = t.keyframes.find((x) => x.id === id);
      if (k && !t.locked) k.value = value;
    }
  });
}

/** Live version of setKeyValue for scrubbing (inside a beginEdit/commitEdit gesture). */
export function previewKeyValue(id: string, value: number): void {
  useDocumentStore.getState().previewEdit((doc) => {
    for (const t of doc.animations.tracks) {
      const k = t.keyframes.find((x) => x.id === id);
      if (k && !t.locked) k.value = value;
    }
  });
}

export function setKeyTime(id: string, time: number): void {
  useDocumentStore.getState().updateDocument((doc) => {
    for (const t of doc.animations.tracks) {
      const k = t.keyframes.find((x) => x.id === id);
      if (k && !t.locked) {
        k.time = Math.min(Math.max(0, time), doc.animations.duration);
        t.keyframes.sort((a, b) => a.time - b.time);
      }
    }
  });
}

export function removeTrack(id: string): void {
  useDocumentStore.getState().updateDocument((doc) => deleteTracks(doc, [id]));
}

export function toggleTrack(id: string, key: 'visible' | 'locked'): void {
  useDocumentStore.getState().updateDocument((doc) => {
    const t = doc.animations.tracks.find((x) => x.id === id);
    if (t) t[key] = !t[key];
  });
}

export function setTimelineSetting(key: 'duration' | 'fps', value: number): void;
export function setTimelineSetting(key: 'loop' | 'autoplay', value: boolean): void;
export function setTimelineSetting(key: 'duration' | 'fps' | 'loop' | 'autoplay', value: number | boolean): void {
  useDocumentStore.getState().updateDocument((doc) => {
    (doc.animations as unknown as Record<string, number | boolean>)[key] = value;
  });
}
