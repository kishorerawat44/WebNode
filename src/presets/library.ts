/**
 * The preset library (docs/PRESETS.md): every preset, plus the pure
 * functions that apply one to a document. Applying validates the whole
 * result (same checks as the AI tools) and never mutates the input.
 */
import type { Page, ProjectDocument, Vec2, Vec3 } from '../core/document/types';
import { applyValidated, insertElementSpecs, ToolError } from '../agent/tools';
import { parentOf } from '../website/elementOps';
import { insertTemplate, templateTargets } from '../engine/templates';
import type { InteractionPreset, LightingPreset, Preset, PresetKind, ScenePreset, SectionPreset } from './types';
import { SECTION_PRESETS } from './sections';
import { OBJECT_PRESETS } from './objects3d';
import { INTERACTION_PRESETS } from './interactions';
import { LIGHTING_PRESETS } from './lighting';

export type { Preset, PresetKind } from './types';

export const PRESETS: readonly Preset[] = [...SECTION_PRESETS, ...OBJECT_PRESETS, ...LIGHTING_PRESETS, ...INTERACTION_PRESETS];

export const PRESET_KIND_LABELS: Readonly<Record<PresetKind, string>> = {
  section: 'Sections',
  object3d: '3D',
  lighting: 'Lighting',
  interaction: 'Interactions',
};

/** Where each kind of preset is dropped (shown when it is dropped somewhere else). */
export const PRESET_DROP_HINT: Readonly<Record<PresetKind, string>> = {
  section: 'Drop website sections on the Website Canvas.',
  object3d: 'Drop 3D presets in the 3D viewport.',
  lighting: 'Drop lighting presets in the 3D viewport.',
  interaction: 'Drop interactions on a 3D object in the viewport, or on the node graph.',
};

/** HTML drag-and-drop data type carrying a preset id. */
export const PRESET_MIME = 'application/x-nodeweb-preset';

export function findPreset(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}

function presetOf<K extends PresetKind>(id: string, kind: K): Extract<Preset, { kind: K }> {
  const p = findPreset(id);
  if (!p) throw new ToolError(`Unknown preset “${id}”.`);
  if (p.kind !== kind) throw new ToolError(PRESET_DROP_HINT[p.kind]);
  return p as Extract<Preset, { kind: K }>;
}

export interface Applied {
  doc: ProjectDocument;
  /** Created ids: top-level elements, root scene objects or graph items. */
  ids: string[];
}

/**
 * Top-level index for a section dropped on (or added after) `elementId`:
 * before or after that element's top-level section. No element = the end.
 */
export function sectionIndex(page: Page, elementId: string | null, after = true): number {
  let top = elementId ? page.elements.find((e) => e.id === elementId) : undefined;
  if (!top) return page.root.length;
  for (let p = parentOf(page, top.id); p; p = parentOf(page, p.id)) top = p;
  const i = page.root.indexOf(top.id);
  return i < 0 ? page.root.length : i + (after ? 1 : 0);
}

export function applySectionPreset(doc: ProjectDocument, presetId: string, pageId: string, index?: number): Applied {
  const preset: SectionPreset = presetOf(presetId, 'section');
  const { doc: next, result } = applyValidated(doc, (d) => {
    const page = d.website.pages.find((p) => p.id === pageId);
    if (!page) throw new ToolError('That page no longer exists.');
    return insertElementSpecs(d, page, preset.specs(), null, index);
  });
  return { doc: next, ids: result };
}

export function applyScenePreset(doc: ProjectDocument, presetId: string, at: Vec3 = { x: 0, y: 0, z: 0 }): Applied {
  const preset: ScenePreset = presetOf(presetId, 'object3d');
  const { doc: next, result } = applyValidated(doc, (d) => preset.build(d, at));
  return { doc: next, ids: result };
}

export function applyLightingPreset(doc: ProjectDocument, presetId: string, at: Vec3 = { x: 0, y: 0, z: 0 }): Applied {
  const preset: LightingPreset = presetOf(presetId, 'lighting');
  const { doc: next, result } = applyValidated(doc, (d) => preset.build(d, at));
  return { doc: next, ids: result };
}

/** Ids of the scene objects an interaction preset can drive. */
export function interactionTargets(doc: ProjectDocument, presetId: string): string[] {
  const p = presetOf(presetId, 'interaction');
  return templateTargets(doc, p.target).map((o) => o.id);
}

export function applyInteractionPreset(doc: ProjectDocument, presetId: string, targetId: string, origin?: Vec2): Applied {
  const preset: InteractionPreset = presetOf(presetId, 'interaction');
  const { doc: next, result } = applyValidated(doc, (d) => {
    if (!templateTargets(d, preset.target).some((o) => o.id === targetId)) {
      throw new ToolError(`“${preset.label}” needs ${preset.target === 'camera' ? 'a camera' : preset.target === 'mesh' ? 'a mesh or 3D text' : 'a 3D object (not a light)'}.`);
    }
    const at = origin ?? { x: 0, y: d.nodeGraph.nodes.length ? Math.max(...d.nodeGraph.nodes.map((n) => n.position.y)) + 320 : 0 };
    return insertTemplate(d, preset.templateId, targetId, at);
  });
  return { doc: next, ids: result };
}
