/**
 * `pnpm generate "<prompt>"` — prompt → validated Node Lab graph on stdout.
 *
 *   pnpm generate "subtle mouse parallax"
 *   pnpm generate "fade in on scroll" -- --out graph.json
 *   pnpm generate "click random" -- --verbose      # attempts, plan, relevant nodes
 *   AI_PROVIDER=openai OPENAI_MODEL=gpt-4o-mini OPENAI_API_KEY=… pnpm generate "…"
 *
 * Exit code 0 = valid graph, 1 = no valid graph (errors on stderr), 2 = usage.
 */
import { writeFileSync } from 'node:fs';
import { formatErrors, generateGraph, serializeEnvelope } from '../src/index.ts';

const args = process.argv.slice(2).filter((a) => a !== '--');
const outIdx = args.indexOf('--out');
const out = outIdx >= 0 ? args[outIdx + 1] : undefined;
const verbose = args.includes('--verbose');
const prompt = args.filter((a, i) => !a.startsWith('--') && (outIdx < 0 || i !== outIdx + 1)).join(' ');
if (!prompt) {
  console.error('Usage: pnpm generate "<prompt>" [-- --out file.json] [--verbose]');
  process.exit(2);
}

const r = await generateGraph({
  prompt,
  onAttempt: (a) => verbose && console.error(`attempt ${a.attempt} (${a.kind}): ${a.valid ? 'valid' : a.providerError ? `provider error: ${a.providerError}` : `${a.errorCount} error(s) ${a.errorTypes.join(', ')}`}`),
});
if (verbose) {
  console.error(`provider: ${r.details.provider}`);
  console.error(`plan: ${r.details.plan ? `${r.details.plan.recipe} (${r.details.plan.title})` : 'none'}`);
  console.error(`relevant nodes: ${r.details.relevantNodes.join(', ')}`);
}
for (const w of r.warnings) console.error(`warning: ${w}`);
if (!r.graph) {
  console.error(`✖ ${r.explanation.split('\n')[0]}`);
  if (r.validation.errors.length) console.error(formatErrors(r.validation.errors));
  process.exit(1);
}
const json = serializeEnvelope(r.graph);
if (out) {
  writeFileSync(out, json);
  console.error(`✔ ${r.graph.graph.nodes.length} nodes, ${r.graph.graph.edges.length} edges → ${out}`);
} else process.stdout.write(json);
console.error(`explanation: ${r.explanation}`);
