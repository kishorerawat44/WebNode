/**
 * Deterministic layered layout: x by longest path from a source, y by order
 * within the layer. Cycles (invalid graphs) are tolerated — nodes on a cycle
 * keep the layer they reached first.
 */
export const LAYER_WIDTH = 260;
export const ROW_HEIGHT = 140;

export function layoutGraph(
  nodeIds: readonly string[],
  edges: readonly { readonly source: string; readonly target: string }[],
): Map<string, { x: number; y: number }> {
  const ids = new Set(nodeIds);
  const layer = new Map<string, number>(nodeIds.map((id) => [id, 0]));
  // Bellman-Ford style relaxation, bounded by the node count (handles cycles).
  for (let pass = 0; pass < nodeIds.length; pass++) {
    let changed = false;
    for (const e of edges) {
      if (!ids.has(e.source) || !ids.has(e.target) || e.source === e.target) continue;
      const next = (layer.get(e.source) as number) + 1;
      if (next > (layer.get(e.target) as number) && next < nodeIds.length) {
        layer.set(e.target, next);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const rows = new Map<number, number>();
  const out = new Map<string, { x: number; y: number }>();
  for (const id of nodeIds) {
    const l = layer.get(id) as number;
    const row = rows.get(l) ?? 0;
    rows.set(l, row + 1);
    out.set(id, { x: l * LAYER_WIDTH, y: row * ROW_HEIGHT });
  }
  return out;
}

/** Longest path in nodes (1 for a single node); `Infinity` when there is a cycle. */
export function graphDepth(nodeIds: readonly string[], edges: readonly { readonly source: string; readonly target: string }[]): number {
  const ids = new Set(nodeIds);
  const outs = new Map<string, string[]>(nodeIds.map((id) => [id, []]));
  const indeg = new Map<string, number>(nodeIds.map((id) => [id, 0]));
  for (const e of edges) {
    if (!ids.has(e.source) || !ids.has(e.target)) continue;
    (outs.get(e.source) as string[]).push(e.target);
    indeg.set(e.target, (indeg.get(e.target) as number) + 1);
  }
  const depth = new Map<string, number>(nodeIds.map((id) => [id, 1]));
  const queue = nodeIds.filter((id) => indeg.get(id) === 0);
  let seen = 0;
  while (queue.length) {
    const id = queue.shift() as string;
    seen++;
    for (const t of outs.get(id) as string[]) {
      depth.set(t, Math.max(depth.get(t) as number, (depth.get(id) as number) + 1));
      indeg.set(t, (indeg.get(t) as number) - 1);
      if (indeg.get(t) === 0) queue.push(t);
    }
  }
  if (seen < nodeIds.length) return Infinity;
  return nodeIds.length ? Math.max(...depth.values()) : 0;
}
