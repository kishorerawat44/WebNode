import { buildGraph } from './build.ts';
import type { Example } from './build.ts';

/** NODE_SYSTEM §11.9 E4 (without the wave-4 Material Output). */
export const proximityGlow: Example = {
  id: 'proximity-glow',
  title: 'Interaction workflow: proximity glow (E4)',
  description: 'The closer the pointer is to the centre, the more the base colour blends to the glow colour.',
  mermaid: `flowchart LR
  m[Mouse Position] -->|position → a| d[Distance 2D to 0,0]
  d -->|distance → value| r[Map Range 0..0.6 → 1..0]
  r -->|result → target| s[Smooth 0.15 s]
  s -->|value → factor| b[Blend vec4]
  base[Color #202040] -->|color → a| b
  glow[Color #66ccff] -->|color → b| b
  b -.->|wave 4| out([Material Output color])`,
  build: (registry) =>
    buildGraph(
      registry,
      [
        ['m', 'input.mousePosition'],
        ['d', 'logic.distance', { size: 2 }],
        ['r', 'logic.mapRange', { fromMin: 0, fromMax: 0.6, toMin: 1, toMax: 0, clamp: true }],
        ['s', 'logic.smooth', { halfLife: 0.15 }],
        ['base', 'logic.color', { color: '#202040' }],
        ['glow', 'logic.color', { color: '#66ccff' }],
        ['b', 'logic.blend', { valueType: 'vec4' }],
      ],
      ['m.position -> d.a', 'd.distance -> r.value', 'r.result -> s.target', 's.value -> b.factor', 'base.color -> b.a', 'glow.color -> b.b'],
    ),
};
