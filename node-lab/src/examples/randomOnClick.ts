import { buildGraph } from './build.ts';
import type { Example } from './build.ts';

/** Every click picks a new random tilt between −15° and 15°, eased in by Smooth. */
export const randomOnClick: Example = {
  id: 'random-on-click',
  title: 'Random workflow',
  description: 'A click resamples a seeded random angle; Smooth glides to it. Same seed → same sequence.',
  mermaid: `flowchart LR
  c[Mouse Click] -->|clicked → resample| r[Random -15..15 seed 7]
  r -->|value → target| s[Smooth 0.1 s]`,
  build: (registry) =>
    buildGraph(
      registry,
      [
        ['c', 'input.mouseClick'],
        ['r', 'logic.random', { min: -15, max: 15, seed: 7 }],
        ['s', 'logic.smooth', { halfLife: 0.1 }],
      ],
      ['c.clicked -> r.resample', 'r.value -> s.target'],
    ),
};
