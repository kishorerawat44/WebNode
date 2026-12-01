/**
 * Preset library types (docs/PRESETS.md). A preset is a ready-made,
 * fully editable building block. Applying one only creates normal project
 * data (page elements, scene objects, keyframes, Node Lab nodes); nothing
 * is hidden or linked back to the preset.
 */
import type { ProjectDocument, Vec3 } from '../core/document/types';
import type { ElementSpec } from '../agent/tools';
import type { TemplateTarget } from '../engine/templates';

export type PresetKind = 'section' | 'object3d' | 'interaction';

interface PresetBase {
  id: string;
  label: string;
  description: string;
}

/** Website section(s), dropped on the Canvas. */
export interface SectionPreset extends PresetBase {
  kind: 'section';
  /** Top-level element trees (same format as the build_website tool). */
  specs: () => ElementSpec[];
}

/** 3D objects (with animations / interactions), dropped in the 3D viewport. */
export interface ScenePreset extends PresetBase {
  kind: 'object3d';
  /** Adds the objects to the draft document around `at`; returns the created root object ids. */
  build: (doc: ProjectDocument, at: Vec3) => string[];
}

/** An interaction node graph (Node Lab template), dropped on the node graph or on a 3D object. */
export interface InteractionPreset extends PresetBase {
  kind: 'interaction';
  templateId: string;
  target: TemplateTarget;
}

export type Preset = SectionPreset | ScenePreset | InteractionPreset;
