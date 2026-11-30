import { buildGraph } from './build.ts';
import type { Example } from './build.ts';

/** A value that eases back and forth between −1 and 1 every 2 seconds. */
export const animatedValue: Example = {
  id: 'animated-value',
  title: 'Animated value',
  description: 'Time drives a 2 s ping-pong loop, shaped by ease in-out and mapped to −1..1.',
  mermaid: `flowchart LR
  t[Time] -->|seconds → time| l[Loop 2 s pingpong]
  l -->|progress → t| e[Easing easeInOut]
  e -->|value → value| r[Map Range 0..1 → -1..1]`,
  build: (registry) =>
    buildGraph(
      registry,
      [
        ['t', 'input.time'],
        ['l', 'animation.loop', { duration: 2, mode: 'pingpong' }],
        ['e', 'animation.easing', { preset: 'easeInOut' }],
        ['r', 'logic.mapRange', { toMin: -1, toMax: 1 }],
      ],
      ['t.seconds -> l.time', 'l.progress -> e.t', 'e.value -> r.value'],
    ),
};
