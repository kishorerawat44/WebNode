/** Timeline editing operations — pure mutations of a draft document. */
import type { AnimationTrack, Interpolation, Keyframe, ProjectDocument } from '../document/types';
import { createId } from '../document/ids';
import { findObject } from '../document/queries';
import { propertyDef, readProperty } from '../../runtime/properties';

/** Keyframes closer than this (s) are the same keyframe. */
export const KEY_EPSILON = 1 / 240;

export function findTrack(doc: ProjectDocument, targetId: string, property: string): AnimationTrack | undefined {
  return doc.animations.tracks.find((t) => t.targetId === targetId && t.property === property);
}

export function snapTime(time: number, fps: number, duration: number): number {
  const f = Math.max(1, fps);
  return Math.min(Math.max(0, Math.round(time * f) / f), duration);
}

/** Create the track if needed and add (or update) a keyframe at `time`. Returns the keyframe id. */
export function setKeyframe(
  doc: ProjectDocument,
  targetId: string,
  property: string,
  time: number,
  value?: number,
  interpolation: Interpolation = 'ease-in-out',
): string | null {
  const obj = findObject(doc, targetId);
  if (!obj || !propertyDef(property)) return null;
  const v = value ?? readProperty(obj, property);
  if (v === undefined || !Number.isFinite(v)) return null;
  let track = findTrack(doc, targetId, property);
  if (!track) {
    track = { id: createId('track'), targetId, property, keyframes: [], visible: true, locked: false };
    doc.animations.tracks.push(track);
  }
  if (track.locked) return null;
  const t = Math.max(0, time);
  const existing = track.keyframes.find((k) => Math.abs(k.time - t) < KEY_EPSILON);
  if (existing) {
    existing.value = v;
    return existing.id;
  }
  const key: Keyframe = { id: createId('key'), time: t, value: v, interpolation };
  track.keyframes.push(key);
  track.keyframes.sort((a, b) => a.time - b.time);
  if (t > doc.animations.duration) doc.animations.duration = Math.ceil(t);
  return key.id;
}

export function keyframeLocation(doc: ProjectDocument, keyId: string): { track: AnimationTrack; key: Keyframe } | undefined {
  for (const track of doc.animations.tracks) {
    const key = track.keyframes.find((k) => k.id === keyId);
    if (key) return { track, key };
  }
  return undefined;
}

export function deleteKeyframes(doc: ProjectDocument, keyIds: Iterable<string>): void {
  const set = new Set(keyIds);
  for (const t of doc.animations.tracks) if (!t.locked) t.keyframes = t.keyframes.filter((k) => !set.has(k.id));
}

/** Shift keyframes by dt (clamped to the timeline; locked tracks don't move). */
export function moveKeyframes(doc: ProjectDocument, keyIds: Iterable<string>, dt: number): void {
  const set = new Set(keyIds);
  for (const t of doc.animations.tracks) {
    if (t.locked) continue;
    let moved = false;
    for (const k of t.keyframes) {
      if (set.has(k.id)) {
        k.time = Math.min(Math.max(0, k.time + dt), doc.animations.duration);
        moved = true;
      }
    }
    if (moved) t.keyframes.sort((a, b) => a.time - b.time);
  }
}

export function deleteTracks(doc: ProjectDocument, trackIds: Iterable<string>): void {
  const set = new Set(trackIds);
  doc.animations.tracks = doc.animations.tracks.filter((t) => !set.has(t.id));
}

export function setInterpolation(doc: ProjectDocument, keyIds: Iterable<string>, interpolation: Interpolation): void {
  const set = new Set(keyIds);
  for (const t of doc.animations.tracks) for (const k of t.keyframes) if (set.has(k.id)) k.interpolation = interpolation;
}
