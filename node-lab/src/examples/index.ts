/** Every example graph. Each one is built only from implemented nodes and is exercised by tests/examples. */
import type { Example } from './build.ts';
import { mathWorkflow } from './mathWorkflow.ts';
import { animatedValue } from './animatedValue.ts';
import { logicWorkflow } from './logicWorkflow.ts';
import { mouseParallax } from './mouseParallax.ts';
import { randomOnClick } from './randomOnClick.ts';
import { proximityGlow } from './proximityGlow.ts';
import { scrollTrigger } from './scrollTrigger.ts';

export type { Example } from './build.ts';
export { buildGraph } from './build.ts';

export const EXAMPLES: readonly Example[] = [
  mathWorkflow,
  animatedValue,
  logicWorkflow,
  mouseParallax,
  randomOnClick,
  proximityGlow,
  scrollTrigger,
];
