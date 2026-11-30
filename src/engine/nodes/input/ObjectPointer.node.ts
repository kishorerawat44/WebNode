import { defineNode } from '../../lab';
import { appInputOf } from '../../appInput';
import { OBJECT_PARAM } from '../shared';

/** Click / hover / press on one 3D object (picking done by the renderer). */
export const ObjectPointerNode = defineNode({
  type: 'input.objectPointer',
  typeVersion: 1,
  category: 'input',
  kind: 'source',
  label: 'Object Pointer',
  description: 'Fires when a 3D object is clicked; reports hover and press (drag) on it.',
  icon: 'mouse-pointer-2',
  keywords: ['click', 'hover', 'object', 'pick', 'tap', 'press', 'drag', 'interaction'],
  inputs: [],
  outputs: [
    { id: 'clicked', label: 'Clicked', type: 'trigger' },
    { id: 'hovered', label: 'Hovered', type: 'bool' },
    { id: 'pressed', label: 'Pressed', type: 'bool' },
  ],
  params: [OBJECT_PARAM],
  docs: {
    whenToUse: 'Interactions on a specific 3D object: click to spin, hover to glow, press to drag.',
    example: 'Object Pointer.clicked → Random.resample → Smooth → Set Property (rotation.y).',
    performance: 'Reads the picking result once per frame.',
    troubleshooting: ['Pick the object in the node settings.', 'Hidden objects cannot be clicked.'],
  },
  evaluate(ctx, _inputs, params) {
    const id = params.object as string;
    const { objects } = appInputOf(ctx.input);
    return {
      outputs: {
        clicked: id !== '' && objects.clicked.includes(id),
        hovered: id !== '' && objects.hovered === id,
        pressed: id !== '' && objects.pressed === id,
      },
    };
  },
});
