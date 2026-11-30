/**
 * NODEWEB app nodes — nodes that need the app (scene objects, picking,
 * timeline). Each lives in its own file and uses the Node Lab contract.
 * Sinks register their app-side `apply` here.
 */
import type { AnyNodeDefinition } from '../lab';
import type { SinkApply } from './shared';
import { ObjectPointerNode } from './input/ObjectPointer.node';
import { TimerNode } from './input/Timer.node';
import { ToggleNode } from './logic/Toggle.node';
import { ObjectTransformNode } from './d3/ObjectTransform.node';
import { TimelineTimeNode } from './animation/TimelineTime.node';
import { SetPropertyNode, applySetProperty } from './output/SetProperty.node';
import { SetTransformNode, applySetTransform } from './output/SetTransform.node';
import { SetVisibleNode, applySetVisible } from './output/SetVisible.node';
import { SetColorNode, applySetColor } from './output/SetColor.node';

export const APP_NODES: readonly AnyNodeDefinition[] = [
  ObjectPointerNode,
  TimerNode,
  ToggleNode,
  ObjectTransformNode,
  TimelineTimeNode,
  SetPropertyNode,
  SetTransformNode,
  SetVisibleNode,
  SetColorNode,
];

export const SINK_APPLY: ReadonlyMap<string, SinkApply> = new Map([
  [SetPropertyNode.type, applySetProperty],
  [SetTransformNode.type, applySetTransform],
  [SetVisibleNode.type, applySetVisible],
  [SetColorNode.type, applySetColor],
]);
