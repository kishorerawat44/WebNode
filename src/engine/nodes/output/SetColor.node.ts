import { defineNode } from '../../lab';
import { COLOR_PROPERTIES, linearToHex, setOverride } from '../../../runtime/properties';
import { OBJECT_PARAM, type SinkApply } from '../shared';

export const SetColorNode = defineNode({
  type: 'output.setColor',
  typeVersion: 1,
  category: 'output',
  kind: 'sink',
  label: 'Set Color',
  description: 'Drives a material or light colour from a Color / Blend value (linear RGBA).',
  icon: 'palette',
  keywords: ['color', 'colour', 'tint', 'material', 'emissive', 'light', 'output'],
  inputs: [{ id: 'color', label: 'Color', type: 'vec4', default: 1, acceptsBroadcast: true }],
  outputs: [],
  params: [
    OBJECT_PARAM,
    {
      id: 'target',
      label: 'Drive',
      control: 'select',
      default: 'material.color',
      options: COLOR_PROPERTIES.map((p) => ({ value: p.path, label: p.label })),
    },
  ],
  docs: {
    whenToUse: 'Colour changes on hover, click or scroll.',
    example: 'Object Pointer.hovered → Blend (vec4, Color A/B) → Set Color.',
  },
  evaluate: () => ({ outputs: {} }),
});

export const applySetColor: SinkApply = (inputs, params, out) => {
  const id = params.object as string;
  const c = inputs.color as readonly number[];
  if (id && Array.isArray(c)) setOverride(out, id, params.target as string, linearToHex(c));
};
