import { buildCatalog } from '../src/catalog/catalog.ts';
import type { NodeCatalog } from '../src/catalog/catalog.ts';
import { createNodeLibrary } from '../src/catalog/nodeLab.ts';

export const catalog: NodeCatalog = buildCatalog(createNodeLibrary());

/** A small valid draft: scroll → clamp → mapRange, output = opacity. */
export function validDraft(): {
  version: number;
  graph: { nodes: { id: string; type: string; params: Record<string, unknown> }[]; edges: { id: string; source: string; sourcePort: string; target: string; targetPort: string }[] };
  outputs: { nodeId: string; port: string; label: string }[];
  explanation: string;
} {
  return {
    version: 1,
    graph: {
      nodes: [
        { id: 'scroll', type: 'input.scrollProgress', params: { scope: 'page' } },
        { id: 'clamp', type: 'logic.clamp', params: { min: 0.1, max: 0.5 } },
        { id: 'map', type: 'logic.mapRange', params: { fromMin: 0.1, fromMax: 0.5, toMin: 0, toMax: 1, clamp: false, interpolation: 'linear' } },
      ],
      edges: [
        { id: 'e1', source: 'scroll', sourcePort: 'progress', target: 'clamp', targetPort: 'value' },
        { id: 'e2', source: 'clamp', sourcePort: 'result', target: 'map', targetPort: 'value' },
      ],
    },
    outputs: [{ nodeId: 'map', port: 'result', label: 'opacity' }],
    explanation: 'Scroll fades the heading in.',
  };
}
