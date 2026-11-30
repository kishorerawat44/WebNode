/**
 * Catalog retrieval — choose the nodes relevant to a request so the provider
 * gets a small, focused catalog instead of all of it.
 *
 * Score = concept matches (which concepts a node serves) + word overlap with
 * the node's own label, keywords and description + a bonus for nodes in the
 * graph plan. Planned nodes are always included; the rest are ranked.
 */
import type { Concept, Intent } from '../analyzer/analyze.ts';
import type { CatalogEntry, NodeCatalog } from './catalog.ts';

/** Which node types serve which concept. Types missing from the catalog are ignored. */
export const CONCEPT_NODES: Readonly<Record<Concept, readonly string[]>> = {
  mouse: ['input.mousePosition', 'logic.splitVector'],
  parallax: ['input.mousePosition', 'logic.splitVector', 'logic.mapRange', 'logic.smooth', 'logic.combineVector'],
  follow: ['input.mousePosition', 'logic.splitVector', 'logic.smooth', 'logic.combineVector'],
  scroll: ['input.scrollProgress', 'input.scrollPosition', 'logic.mapRange'],
  click: ['input.mouseClick', 'logic.trigger'],
  proximity: ['input.mousePosition', 'logic.distance', 'logic.mapRange'],
  color: ['logic.color', 'logic.blend'],
  condition: ['logic.compare', 'logic.switch', 'logic.and', 'logic.or', 'logic.not'],
  smooth: ['logic.smooth'],
  random: ['logic.random', 'logic.trigger'],
  opacity: ['logic.clamp', 'logic.mapRange'],
  animation: ['animation.animationProgress', 'animation.easing', 'animation.loop'],
  loop: ['animation.loop', 'input.time', 'logic.math'],
  easing: ['animation.easing'],
  keyboard: ['input.keyboard', 'logic.switch'],
  time: ['input.time', 'logic.math'],
  viewport: ['input.viewportSize', 'logic.compare'],
  trigger: ['logic.trigger'],
  value: ['logic.number', 'logic.math'],
  rotation: ['logic.mapRange', 'logic.vector'],
  scale: ['logic.mapRange', 'logic.clamp'],
  position: ['logic.combineVector', 'logic.vector'],
};

/** Always useful for adjusting values; added when there is room. */
const UTILITY_NODES = ['logic.math', 'logic.mapRange', 'logic.vector'];

export const DEFAULT_MAX_RELEVANT = 10;

export interface RelevantNode {
  readonly entry: CatalogEntry;
  readonly score: number;
  readonly reasons: readonly string[];
}

const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'to', 'of', 'it', 'is', 'be', 'make', 'with', 'should', 'when', 'on', 'in', 'for', 'that', 'this', 'object', 'value', 'effect']);
const words = (s: string): string[] => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w));

export function selectRelevantNodes(
  intent: Intent,
  catalog: NodeCatalog,
  options: { plannedTypes?: readonly string[]; max?: number } = {},
): RelevantNode[] {
  const max = options.max ?? DEFAULT_MAX_RELEVANT;
  const promptWords = new Set(words(intent.prompt));
  const planned = new Set(options.plannedTypes ?? []);

  const scored = catalog.entries.map((entry): RelevantNode => {
    const reasons: string[] = [];
    let score = 0;
    for (const c of intent.concepts) {
      if (CONCEPT_NODES[c].includes(entry.id)) {
        score += 3;
        reasons.push(`concept:${c}`);
      }
    }
    const nodeWords = new Set([...words(entry.name), ...entry.keywords.flatMap(words), ...words(entry.description)]);
    const overlap = [...promptWords].filter((w) => nodeWords.has(w));
    if (overlap.length) {
      score += overlap.length;
      reasons.push(`words:${overlap.join(',')}`);
    }
    if (planned.has(entry.id)) {
      score += 10;
      reasons.push('planned');
    }
    if (UTILITY_NODES.includes(entry.id)) score += 0.5;
    return { entry, score, reasons };
  });

  const chosen = scored
    .filter((r) => r.score >= 1 || planned.has(r.entry.id))
    .sort((a, b) => b.score - a.score || a.entry.id.localeCompare(b.entry.id));
  const result = chosen.filter((r) => planned.has(r.entry.id));
  for (const r of chosen) {
    if (result.length >= Math.max(max, planned.size)) break;
    if (!result.includes(r)) result.push(r);
  }
  for (const id of UTILITY_NODES) {
    if (result.length >= max) break;
    const e = catalog.get(id);
    if (e && !result.some((r) => r.entry.id === id)) result.push({ entry: e, score: 0.5, reasons: ['utility'] });
  }
  return result;
}
