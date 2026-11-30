/**
 * Explicit list of every implemented node (no auto-discovery — NODE_SYSTEM §11.11).
 * Adding a node = add its file, its test, and one line here.
 */
import type { AnyNodeDefinition } from '../core/types.ts';
import { createRegistry } from '../core/registry.ts';
import type { NodeRegistry } from '../core/registry.ts';

import { NumberNode } from './values/Number/Number.node.ts';
import { VectorNode } from './values/Vector/Vector.node.ts';
import { ColorNode } from './values/Color/Color.node.ts';
import { MathNode } from './math/Math/Math.node.ts';
import { ClampNode } from './math/Clamp/Clamp.node.ts';
import { MapRangeNode } from './math/MapRange/MapRange.node.ts';
import { BlendNode } from './math/Blend/Blend.node.ts';
import { SmoothNode } from './math/Smooth/Smooth.node.ts';
import { RandomNode } from './math/Random/Random.node.ts';
import { CompareNode } from './logic/Compare/Compare.node.ts';
import { AndNode } from './logic/And/And.node.ts';
import { OrNode } from './logic/Or/Or.node.ts';
import { NotNode } from './logic/Not/Not.node.ts';
import { SwitchNode } from './logic/Switch/Switch.node.ts';
import { TriggerNode } from './logic/Trigger/Trigger.node.ts';
import { SplitVectorNode } from './vector/SplitVector/SplitVector.node.ts';
import { CombineVectorNode } from './vector/CombineVector/CombineVector.node.ts';
import { DistanceNode } from './vector/Distance/Distance.node.ts';
import { TimeNode } from './inputs/Time/Time.node.ts';
import { MousePositionNode } from './inputs/MousePosition/MousePosition.node.ts';
import { MouseClickNode } from './inputs/MouseClick/MouseClick.node.ts';
import { ScrollProgressNode } from './inputs/ScrollProgress/ScrollProgress.node.ts';
import { ScrollPositionNode } from './inputs/ScrollPosition/ScrollPosition.node.ts';
import { ViewportSizeNode } from './inputs/ViewportSize/ViewportSize.node.ts';
import { KeyboardNode } from './inputs/Keyboard/Keyboard.node.ts';
import { EasingNode } from './animation/Easing/Easing.node.ts';
import { LoopNode } from './animation/Loop/Loop.node.ts';
import { AnimationProgressNode } from './animation/AnimationProgress/AnimationProgress.node.ts';

/** Node definition + where its source and tests live (used by the manifest). */
export interface NodeEntry {
  readonly definition: AnyNodeDefinition;
  /** Folder relative to `node-lab/`, containing `<Name>.node.ts`, `<Name>.test.ts`, `README.md`. */
  readonly folder: string;
  readonly name: string;
}

const entry = (definition: AnyNodeDefinition, group: string, name: string): NodeEntry => ({
  definition,
  folder: `src/nodes/${group}/${name}`,
  name,
});

export const NODE_ENTRIES: readonly NodeEntry[] = [
  entry(NumberNode, 'values', 'Number'),
  entry(VectorNode, 'values', 'Vector'),
  entry(ColorNode, 'values', 'Color'),
  entry(MathNode, 'math', 'Math'),
  entry(ClampNode, 'math', 'Clamp'),
  entry(MapRangeNode, 'math', 'MapRange'),
  entry(BlendNode, 'math', 'Blend'),
  entry(SmoothNode, 'math', 'Smooth'),
  entry(RandomNode, 'math', 'Random'),
  entry(CompareNode, 'logic', 'Compare'),
  entry(AndNode, 'logic', 'And'),
  entry(OrNode, 'logic', 'Or'),
  entry(NotNode, 'logic', 'Not'),
  entry(SwitchNode, 'logic', 'Switch'),
  entry(TriggerNode, 'logic', 'Trigger'),
  entry(SplitVectorNode, 'vector', 'SplitVector'),
  entry(CombineVectorNode, 'vector', 'CombineVector'),
  entry(DistanceNode, 'vector', 'Distance'),
  entry(TimeNode, 'inputs', 'Time'),
  entry(MousePositionNode, 'inputs', 'MousePosition'),
  entry(MouseClickNode, 'inputs', 'MouseClick'),
  entry(ScrollProgressNode, 'inputs', 'ScrollProgress'),
  entry(ScrollPositionNode, 'inputs', 'ScrollPosition'),
  entry(ViewportSizeNode, 'inputs', 'ViewportSize'),
  entry(KeyboardNode, 'inputs', 'Keyboard'),
  entry(EasingNode, 'animation', 'Easing'),
  entry(LoopNode, 'animation', 'Loop'),
  entry(AnimationProgressNode, 'animation', 'AnimationProgress'),
];

export const ALL_NODES: readonly AnyNodeDefinition[] = NODE_ENTRIES.map((e) => e.definition);

/** A registry containing every implemented node. */
export function createNodeLibrary(): NodeRegistry {
  return createRegistry(ALL_NODES);
}
