import { defineNode } from '../../lab';
import { setOverride } from '../../../runtime/properties';
import { OBJECT_PARAM, type SinkApply } from '../shared';

export const SetVisibleNode = defineNode({
  type: 'output.setVisible',
  typeVersion: 1,
  category: 'output',
  kind: 'sink',
  label: 'Set Visible',
  description: 'Shows or hides a 3D object.',
  icon: 'eye',
  keywords: ['show', 'hide', 'visible', 'visibility', 'toggle', 'output'],
  inputs: [{ id: 'visible', label: 'Visible', type: 'bool', default: true }],
  outputs: [],
  params: [OBJECT_PARAM],
  docs: {
    whenToUse: 'Reveal or hide objects on interaction or at a scroll position.',
    example: 'Scroll Progress → Compare (> 0.5) → Set Visible.',
  },
  evaluate: () => ({ outputs: {} }),
});

export const applySetVisible: SinkApply = (inputs, params, out) => {
  const id = params.object as string;
  if (id) setOverride(out, id, 'visible', inputs.visible === true ? 1 : 0);
};
