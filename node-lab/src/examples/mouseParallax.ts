import { buildGraph } from './build.ts';
import type { Example } from './build.ts';

/** NODE_SYSTEM §11.9 E1 (without the wave-4 3D Object Output). */
export const mouseParallax: Example = {
  id: 'mouse-parallax',
  title: 'Vector workflow: mouse parallax (E1)',
  description: 'Mouse X is mapped to a ±0.4 rotation, smoothed, and packed into a rotation vector.',
  mermaid: `flowchart LR
  m[Mouse Position] -->|position → vector| s[Split Vector 2]
  s -->|x → value| r[Map Range -1..1 → -0.4..0.4]
  r -->|result → target| sm[Smooth 0.2 s]
  sm -->|value → x| c[Combine Vector 3]
  c -.->|wave 4| out([3D Object Output rotation])`,
  build: (registry) =>
    buildGraph(
      registry,
      [
        ['n_mouse', 'input.mousePosition', { space: 'normalized' }],
        ['n_split', 'logic.splitVector', { size: 2 }],
        ['n_mapX', 'logic.mapRange', { fromMin: -1, fromMax: 1, toMin: -0.4, toMax: 0.4, clamp: true, interpolation: 'linear' }],
        ['n_smooth', 'logic.smooth', { halfLife: 0.2 }],
        ['n_comb', 'logic.combineVector', { size: 3, y: 0, z: 0 }],
      ],
      ['n_mouse.position -> n_split.vector', 'n_split.x -> n_mapX.value', 'n_mapX.result -> n_smooth.target', 'n_smooth.value -> n_comb.x'],
    ),
};
