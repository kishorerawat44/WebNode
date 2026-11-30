/**
 * `pnpm examples` — generate every example prompt with the configured
 * provider (default: mock, offline), validate it, run it in the Node Lab
 * runtime for 30 frames and compare it with the expected graph shape.
 *
 *   pnpm examples                 # mock provider, exact shape check
 *   AI_PROVIDER=ollama OLLAMA_MODEL=qwen2.5 pnpm examples   # live: validity only
 *   pnpm examples -- --out examples-output   # also write each graph as JSON
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInput, createRuntime } from '../src/catalog/nodeLab.ts';
import { EXAMPLES, UNSUPPORTED_EXAMPLES, createProviderFromEnv, generateGraph, getDefaultCatalog, serializeEnvelope } from '../src/index.ts';

const outIdx = process.argv.indexOf('--out');
const outDir = outIdx > 0 ? process.argv[outIdx + 1] : undefined;
const provider = createProviderFromEnv();
const strict = provider.id === 'mock';
const catalog = getDefaultCatalog();
if (outDir) mkdirSync(outDir, { recursive: true });

console.info(`Provider: ${provider.label}${strict ? ' — checking exact graph shapes' : ' — checking validity only'}\n`);
let failed = 0;
for (const ex of EXAMPLES) {
  const started = Date.now();
  const r = await generateGraph({ prompt: ex.prompt, catalog, provider });
  const problems: string[] = [];
  if (!r.graph) problems.push(r.explanation.split('\n')[0] ?? 'no graph');
  else {
    const types = r.graph.graph.nodes.map((n) => n.type);
    if (strict && JSON.stringify(types) !== JSON.stringify(ex.types)) problems.push(`types ${types.join(',')} ≠ expected`);
    if (strict && r.graph.graph.edges.length !== ex.edges) problems.push(`${r.graph.graph.edges.length} edges ≠ ${ex.edges}`);
    const rt = createRuntime(catalog.registry, r.graph.graph);
    const input = createInput({ pointer: { x: 100, y: 50, inside: true }, surface: { width: 400, height: 300 }, scroll: { top: 200, scrollHeight: 1200, clientHeight: 300 } });
    for (let f = 0; f < 30; f++) rt.step({ delta: 1 / 60, input });
    const values = r.graph.outputs.map((o) => `${o.label}=${JSON.stringify(rt.getOutput(o.nodeId, o.port))}`);
    if (r.graph.outputs.some((o) => rt.getOutput(o.nodeId, o.port) === undefined)) problems.push('output not produced');
    if (outDir) writeFileSync(join(outDir, `${ex.id}.json`), serializeEnvelope(r.graph));
    if (!problems.length) console.info(`✔ ${ex.id.padEnd(22)} ${r.graph.graph.nodes.length} nodes, ${r.graph.graph.edges.length} edges, ${r.details.attempts.length} attempt(s), ${Date.now() - started} ms → ${values.join(' ')}`);
  }
  if (problems.length) {
    failed++;
    console.info(`✖ ${ex.id.padEnd(22)} ${problems.join('; ')}`);
  }
}
for (const u of UNSUPPORTED_EXAMPLES) {
  const r = await generateGraph({ prompt: u.prompt, catalog, provider });
  if (r.graph && strict) {
    failed++;
    console.info(`✖ unsupported “${u.prompt}” produced a graph`);
  } else console.info(`✔ unsupported           “${u.prompt}” → ${r.graph ? 'graph (live provider)' : 'no graph'}`);
}
console.info(`\n${EXAMPLES.length + UNSUPPORTED_EXAMPLES.length - failed}/${EXAMPLES.length + UNSUPPORTED_EXAMPLES.length} examples passed.`);
process.exit(failed ? 1 : 0);
