import { buildGraph } from './build.ts';
import type { Example } from './build.ts';

/** Highlight colour when the reader is past half the page OR holds Space. */
export const logicWorkflow: Example = {
  id: 'logic',
  title: 'Logic workflow',
  description: 'Scroll ≥ 50 % OR Space held selects a highlight colour; otherwise the base colour.',
  mermaid: `flowchart LR
  s[Scroll Progress] -->|progress → a| c[Compare ≥ 0.5]
  k[Keyboard Space] -->|pressed → b| o[OR]
  c -->|result → a| o
  o -->|result → condition| w[Switch vec4]
  hi[Color #ff3366] -->|color → ifTrue| w
  lo[Color #223344] -->|color → ifFalse| w`,
  build: (registry) =>
    buildGraph(
      registry,
      [
        ['s', 'input.scrollProgress'],
        ['c', 'logic.compare', { op: 'greaterEqual', b: 0.5 }],
        ['k', 'input.keyboard', { key: 'Space' }],
        ['o', 'logic.or'],
        ['hi', 'logic.color', { color: '#ff3366' }],
        ['lo', 'logic.color', { color: '#223344' }],
        ['w', 'logic.switch', { valueType: 'vec4' }],
      ],
      ['s.progress -> c.a', 'c.result -> o.a', 'k.pressed -> o.b', 'o.result -> w.condition', 'hi.color -> w.ifTrue', 'lo.color -> w.ifFalse'],
    ),
};
