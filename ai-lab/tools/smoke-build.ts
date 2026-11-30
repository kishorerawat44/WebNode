/**
 * Build smoke test: import the compiled JavaScript in dist/ (no TypeScript,
 * no Vitest) and generate every example through it with the mock provider.
 * dist/ mirrors the repository (rootDir ..) because the AI Lab imports the
 * Node Lab from source, so both appear under dist/.
 *
 * dist/ is deleted afterwards (pass --keep to inspect it): it is a check, not
 * a deliverable, and the NODEWEB root `eslint .` would otherwise lint it.
 */
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type * as LibModule from '../src/index.ts';

const labRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(labRoot, 'dist');
const entry = join(dist, 'ai-lab', 'src', 'index.js');
if (!existsSync(entry)) {
  console.error('smoke-build: dist/ai-lab/src/index.js not found — run tsc -p tsconfig.build.json first.');
  process.exit(1);
}

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]));
const files = walk(dist);
const leaked = files.filter((f) => /\.test\.js$/.test(f) || f.endsWith('.ts'));
const failures: string[] = leaked.length ? [`unexpected files in dist/: ${leaked.join(', ')}`] : [];

const lib = (await import(pathToFileURL(entry).href)) as typeof LibModule;
const catalog = lib.getDefaultCatalog();
for (const example of lib.EXAMPLES) {
  const r = await lib.generateGraph({ prompt: example.prompt, catalog, provider: lib.createMockProvider() });
  if (!r.graph || !r.validation.valid) failures.push(`${example.id}: ${r.validation.errors.map((e) => e.type).join(', ')}`);
}
const repaired = await lib.generateGraph({ prompt: lib.EXAMPLES[0]!.prompt, catalog, provider: lib.createMockProvider({ faults: ['wrong-port'] }) });
if (!repaired.details.repaired) failures.push('repair loop did not run from dist/');

if (failures.length) {
  console.error(`smoke-build FAILED:\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}
if (!process.argv.includes('--keep')) rmSync(dist, { recursive: true, force: true });
console.info(`smoke-build OK: ${files.filter((f) => f.endsWith('.js')).length} JS files, ${catalog.entries.length} catalog nodes, ${lib.EXAMPLES.length} examples generated from dist/.`);
