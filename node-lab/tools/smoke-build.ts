/**
 * Build smoke test: import the compiled JavaScript in dist/ (no TypeScript,
 * no Vitest) and run a real graph through it. Proves the library builds to
 * plain ESM that a consumer can load.
 *
 * dist/ is deleted afterwards (pass --keep to inspect it): it is a check, not
 * a deliverable, and the NODEWEB root `eslint .` would otherwise lint the
 * generated .d.ts files.
 */
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type * as LibModule from '../src/index.ts';
import type * as ExamplesModule from '../src/examples/index.ts';

const labRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const entry = join(labRoot, 'dist', 'index.js');
if (!existsSync(entry)) {
  console.error('smoke-build: dist/index.js not found — run tsc -p tsconfig.build.json first.');
  process.exit(1);
}

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]));
const files = walk(join(labRoot, 'dist'));
const leaked = files.filter((f) => /\.test\.(js|d\.ts)$/.test(f) || f.endsWith('.ts') && !f.endsWith('.d.ts'));
if (leaked.length) {
  console.error(`smoke-build: unexpected files in dist/: ${leaked.join(', ')}`);
  process.exit(1);
}

type Lib = typeof LibModule;
type Examples = typeof ExamplesModule;
const lib = (await import(pathToFileURL(entry).href)) as Lib;
const { EXAMPLES } = (await import(pathToFileURL(join(labRoot, 'dist', 'examples', 'index.js')).href)) as Examples;

const library = lib.createNodeLibrary();
const failures: string[] = [];
if (library.list().length !== lib.NODE_ENTRIES.length) failures.push('registry size differs from NODE_ENTRIES');
for (const example of EXAMPLES) {
  const graph = lib.parseGraph(lib.serializeGraph(example.build(library)), library).graph;
  const compiled = lib.compileGraph(graph, library);
  if (compiled.diagnostics.length) failures.push(`${example.id}: ${compiled.diagnostics.map((d) => d.code).join(', ')}`);
  const rt = lib.createRuntime(library, graph);
  rt.step({ delta: 1 / 60 });
}
const math = lib.createRuntime(library, EXAMPLES.find((e) => e.id === 'math')!.build(library));
math.step({ delta: 0 });
if (math.getOutput('c', 'result') !== 10) failures.push(`math example produced ${String(math.getOutput('c', 'result'))}, expected 10`);

if (failures.length) {
  console.error(`smoke-build FAILED:\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}
if (!process.argv.includes('--keep')) rmSync(join(labRoot, 'dist'), { recursive: true, force: true });
console.info(`smoke-build OK: ${files.filter((f) => f.endsWith('.js')).length} JS files, ${library.list().length} nodes, ${EXAMPLES.length} examples ran from dist/.`);
