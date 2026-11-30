import { buildGraph } from './build.ts';
import type { Example } from './build.ts';

/** NODE_SYSTEM §11.9 E3: fire once when the reader scrolls past 50 %, then run a 1 s progress. */
export const scrollTrigger: Example = {
  id: 'scroll-trigger',
  title: 'Trigger workflow: scroll trigger (E3)',
  description:
    'Crossing 50 % scroll fires a one-frame trigger. Here it resamples a Random accent; the animation play it will drive arrives with Phase 12 (TD-002).',
  mermaid: `flowchart LR
  s[Scroll Progress] -->|progress → a| c[Compare ≥ 0.5]
  c -->|result → condition| t[Trigger rising]
  t -->|fired → resample| r[Random seed 3]
  t -.->|Phase 12| play([animation play])`,
  build: (registry) =>
    buildGraph(
      registry,
      [
        ['s', 'input.scrollProgress'],
        ['c', 'logic.compare', { op: 'greaterEqual', b: 0.5 }],
        ['t', 'logic.trigger', { edge: 'rising' }],
        ['r', 'logic.random', { seed: 3 }],
      ],
      ['s.progress -> c.a', 'c.result -> t.condition', 't.fired -> r.resample'],
    ),
};
