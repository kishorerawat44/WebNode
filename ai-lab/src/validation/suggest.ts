/** Suggest real catalog types for an invented one (shown in repair feedback). */
import type { NodeCatalog } from '../catalog/catalog.ts';

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0] as number;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j] as number;
      dp[j] = Math.min((dp[j] as number) + 1, (dp[j - 1] as number) + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length] as number;
}

const tokens = (s: string): string[] => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 1);

/** Up to `max` catalog ids closest to `type` (by name tokens, then edit distance). */
export function closestTypes(type: string, catalog: NodeCatalog, max = 3): string[] {
  const wanted = tokens(type);
  const short = type.includes('.') ? (type.split('.').pop() as string) : type;
  return catalog.entries
    .map((e) => {
      const own = new Set([...tokens(e.id), ...tokens(e.name), ...e.keywords.flatMap(tokens)]);
      const shared = wanted.filter((t) => own.has(t)).length;
      const dist = levenshtein(short.toLowerCase(), (e.id.split('.').pop() as string).toLowerCase());
      return { id: e.id, score: shared * 10 - dist };
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, max)
    .map((x) => x.id);
}
