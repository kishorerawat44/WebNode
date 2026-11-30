import { defineNode } from '../../lab';
import { NUMERIC_PROPERTIES, setOverride } from '../../../runtime/properties';
import { OBJECT_PARAM, type SinkApply } from '../shared';

/** Drives one numeric property of a scene object. */
export const SetPropertyNode = defineNode({
  type: 'output.setProperty',
  typeVersion: 1,
  category: 'output',
  kind: 'sink',
  label: 'Set Property',
  description: 'Drives a number on a 3D object: position, rotation, scale, opacity, light intensity, camera FOV…',
  icon: 'sliders-horizontal',
  keywords: ['set', 'drive', 'property', 'rotation', 'position', 'opacity', 'output', 'apply', 'camera'],
  inputs: [{ id: 'value', label: 'Value', type: 'float', default: 0 }],
  outputs: [],
  params: [
    OBJECT_PARAM,
    {
      id: 'property',
      label: 'Property',
      control: 'select',
      default: 'rotation.y',
      options: NUMERIC_PROPERTIES.map((p) => ({ value: p.path, label: p.label })),
    },
  ],
  docs: {
    whenToUse: 'The end of most graphs: apply a computed number to the scene.',
    example: 'Scroll Progress → Map Range → Set Property (camera position.z).',
    performance: 'Overrides the document value at runtime; the document itself is never changed.',
    troubleshooting: ['Pick an object, otherwise nothing is driven.', 'Node values win over timeline keyframes.'],
  },
  evaluate: () => ({ outputs: {} }),
});

export const applySetProperty: SinkApply = (inputs, params, out) => {
  const id = params.object as string;
  if (id) setOverride(out, id, params.property as string, inputs.value as number);
};
