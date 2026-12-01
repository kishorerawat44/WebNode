/**
 * Interaction presets: the Node Lab interaction templates
 * (src/engine/templates.ts), offered in the preset library. Drop one on
 * the node graph (asks for its target object) or directly on a 3D object
 * in the viewport (that object becomes the target).
 */
import { TEMPLATES } from '../engine/templates';
import type { InteractionPreset } from './types';

export const INTERACTION_PRESETS: readonly InteractionPreset[] = TEMPLATES.map((t) => ({
  kind: 'interaction',
  id: `interaction.${t.id}`,
  label: t.label,
  description: t.description,
  templateId: t.id,
  target: t.target,
}));
