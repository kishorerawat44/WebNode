import { defineNode } from '../../lab';
import { appInputOf } from '../../appInput';
import { OBJECT_PARAM } from '../shared';

const vec = (sample: (p: string) => number | undefined, g: string) => [
  sample(`${g}.x`) ?? 0,
  sample(`${g}.y`) ?? 0,
  sample(`${g}.z`) ?? 0,
];

/** Reads an object's current (document + timeline) transform. */
export const ObjectTransformNode = defineNode({
  type: 'd3.objectTransform',
  typeVersion: 1,
  category: 'd3',
  kind: 'frame',
  label: 'Object Transform',
  description: 'The current position, rotation and scale of a 3D object (from the document and timeline).',
  icon: 'move-3d',
  keywords: ['position', 'rotation', 'scale', 'get', 'read', 'transform', 'object'],
  inputs: [],
  outputs: [
    { id: 'position', label: 'Position', type: 'vec3' },
    { id: 'rotation', label: 'Rotation', type: 'vec3' },
    { id: 'scale', label: 'Scale', type: 'vec3' },
  ],
  params: [OBJECT_PARAM],
  docs: {
    whenToUse: 'Build on an object’s base value, e.g. add a wobble to its keyframed position.',
    example: 'Object Transform.position → Split Vector → Math (add) → Set Property.',
    performance: 'Evaluated every frame.',
  },
  evaluate(ctx, _inputs, params) {
    const id = params.object as string;
    const { sample } = appInputOf(ctx.input);
    const s = (p: string) => (id ? sample(id, p) : undefined);
    return {
      outputs: { position: vec(s, 'position'), rotation: vec(s, 'rotation'), scale: vec(s, 'scale') },
      settled: false,
    };
  },
});
