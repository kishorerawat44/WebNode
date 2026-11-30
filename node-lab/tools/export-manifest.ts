/**
 * Write NODE_MANIFEST.json from the real node definitions and a real Vitest run.
 *
 *   pnpm manifest   (runs Vitest with the JSON reporter, then this script)
 *
 * Statuses are derived from test results (see manifest-lib.ts) — never typed by hand.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NODE_ENTRIES } from '../src/nodes/index.ts';
import { CATALOG_GAPS, describeNode, deriveStatus } from './manifest-lib.ts';
import type { Manifest, TestCount } from './manifest-lib.ts';

interface VitestAssertion {
  ancestorTitles: string[];
  title: string;
  status: string;
}
interface VitestFile {
  name: string;
  assertionResults: VitestAssertion[];
}
interface VitestReport {
  numTotalTestSuites: number;
  numTotalTests: number;
  numPassedTests: number;
  numFailedTests: number;
  numPendingTests: number;
  numTodoTests: number;
  success: boolean;
  testResults: VitestFile[];
}

const labRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const resultsPath = process.argv[2] ?? '.test-results.json';
const report = JSON.parse(readFileSync(join(labRoot, resultsPath), 'utf8')) as VitestReport;
const pkg = JSON.parse(readFileSync(join(labRoot, 'package.json'), 'utf8')) as { name: string; version: string };

const norm = (p: string): string => p.replaceAll('\\', '/');
const count = (assertions: readonly VitestAssertion[]): TestCount => ({
  passed: assertions.filter((a) => a.status === 'passed').length,
  failed: assertions.filter((a) => a.status === 'failed').length,
  skipped: assertions.filter((a) => a.status !== 'passed' && a.status !== 'failed').length,
});

const conformanceFile = report.testResults.find((f) => norm(f.name).endsWith('/tests/core/conformance.test.ts'));
if (!conformanceFile) {
  console.error('export-manifest: tests/core/conformance.test.ts is missing from the results — run the full suite.');
  process.exit(1);
}

const nodes = NODE_ENTRIES.map((entry) => {
  const file = report.testResults.find((f) => norm(f.name).endsWith(`/${entry.folder}/${entry.name}.test.ts`));
  const node = count(file?.assertionResults ?? []);
  const conformance = count(conformanceFile.assertionResults.filter((a) => a.ancestorTitles[0] === entry.definition.type));
  return describeNode(entry, deriveStatus(entry, node, conformance, labRoot), node, conformance, labRoot);
});

const by = (s: string): number => nodes.filter((n) => n.status === s).length;
const skipped = report.numPendingTests + report.numTodoTests;
const manifest: Manifest = {
  manifestVersion: 1,
  generatedAt: new Date().toISOString(),
  lab: { name: pkg.name, version: pkg.version },
  catalogSource: 'docs/NODE_SYSTEM.md §11.6–§11.8 and NODE_FACTORY_PROGRESS.md (repository root)',
  summary: {
    catalogEntries: nodes.length + CATALOG_GAPS.length,
    implemented: nodes.length,
    complete: by('COMPLETE'),
    tested: by('TESTED'),
    testing: by('TESTING'),
    blocked: CATALOG_GAPS.filter((g) => g.status === 'BLOCKED').length,
    notStarted: CATALOG_GAPS.filter((g) => g.status === 'NOT STARTED').length,
    provisional: nodes.filter((n) => n.provisional).length,
  },
  tests: {
    files: report.testResults.length,
    total: report.numTotalTests,
    passed: report.numPassedTests,
    failed: report.numFailedTests,
    skipped,
    success: report.success,
  },
  nodes,
  notImplemented: [...CATALOG_GAPS],
};

writeFileSync(join(labRoot, 'NODE_MANIFEST.json'), `${JSON.stringify(manifest, null, 2)}\n`);
const s = manifest.summary;
console.info(
  `NODE_MANIFEST.json: ${s.implemented} implemented (${s.complete} complete, ${s.tested} tested, ${s.testing} failing), ` +
    `${s.blocked} blocked, ${s.notStarted} not started; tests ${manifest.tests.passed}/${manifest.tests.total} passed.`,
);
if (!report.success) process.exitCode = 1;
