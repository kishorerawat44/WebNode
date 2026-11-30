import { defineNode } from '../../lab';
import { setOverride } from '../../../runtime/properties';
import { OBJECT_PARAM, type SinkApply } from '../shared';

/** Drives a whole position / rotation / scale vector. */
export const SetTransformNode = defineNode({
  type: 'output.setTransform',
  typeVersion: 1,
  category: 'output',
  kind: 'sink',
  label: 'Set Transform',
  description: 'Drives an object’s position, rotation or scale from a 3D vector.',
  icon: 'move-3d',
  keywords: ['set', 'transform', 'position', 'rotation', 'scale', 'vector', 'output'],
  inputs: [{ id: 'vector', label: 'Vector', type: 'vec3', default: 0, acceptsBroadcast: true }],
  outputs: [],
  params: [
    OBJECT_PARAM,
    {
      id: 'target',
      label: 'Drive',
      control: 'select',
      default: 'position',
      options: [
        { value: 'position', label: 'Position' },
        { value: 'rotation', label: 'Rotation (rad)' },
        { value: 'scale', label: 'Scale' },
      ],
    },
  ],
  docs: {
    whenToUse: 'Move, turn or scale an object with one connection.',
    example: 'Mouse Position → Map Range → Combine Vector → Set Transform (rotation).',
  },
  evaluate: () => ({ outputs: {} }),
});

export const applySetTransform: SinkApply = (inputs, params, out) => {
  const id = params.object as string;
  const v = inputs.vector as readonly number[];
  if (!id || !Array.isArray(v)) return;
  const g = params.target as string;
  setOverride(out, id, `${g}.x`, v[0]);
  setOverride(out, id, `${g}.y`, v[1]);
  setOverride(out, id, `${g}.z`, v[2]);
};
