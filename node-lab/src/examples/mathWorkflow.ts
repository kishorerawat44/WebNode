import { buildGraph } from './build.ts';
import type { Example } from './build.ts';

/** (width × height) clamped to a budget: 3 × 4 = 12 → clamped to 10. */
export const mathWorkflow: Example = {
  id: 'math',
  title: 'Math workflow',
  description: 'Two numbers are multiplied, then clamped to a 0..10 budget.',
  mermaid: `flowchart LR
  w[Number 3] -->|value → a| m[Math multiply]
  h[Number 4] -->|value → b| m
  m -->|result → value| c[Clamp 0..10]`,
  build: (registry) =>
    buildGraph(
      registry,
      [
        ['w', 'logic.number', { value: 3 }],
        ['h', 'logic.number', { value: 4 }],
        ['m', 'logic.math', { op: 'multiply' }],
        ['c', 'logic.clamp', { min: 0, max: 10 }],
      ],
      ['w.value -> m.a', 'h.value -> m.b', 'm.result -> c.value'],
    ),
};
