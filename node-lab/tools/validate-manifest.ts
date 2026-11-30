/**
 * Validate NODE_MANIFEST.json against the code. Fails (exit 1) when:
 * - the JSON is malformed or a status is unknown;
 * - a type id is duplicated, or a registered node is missing / an unknown one is listed;
 * - a listed file does not exist;
 * - the manifest is stale (version, ports or params differ from the definitions);
 * - a node is COMPLETE/TESTED without passing tests, or COMPLETE without a README;
 * - the summary counts do not match the node list.
 *
 *   pnpm manifest:validate [path]
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NODE_ENTRIES } from '../src/nodes/index.ts';
import { CATALOG_GAPS, STATUSES, describeNode } from './manifest-lib.ts';
import type { Manifest } from './manifest-lib.ts';

export function validateManifest(manifest: Manifest, labRoot: string): string[] {
  const problems: string[] = [];
  if (manifest.manifestVersion !== 1) problems.push(`manifestVersion must be 1 (got ${String(manifest.manifestVersion)}).`);
  if (!Array.isArray(manifest.nodes)) return [...problems, '“nodes” must be an array.'];

  const seen = new Set<string>();
  for (const n of manifest.nodes) {
    if (seen.has(n.id)) problems.push(`Duplicate node id ${n.id}.`);
    seen.add(n.id);
    if (!(STATUSES as readonly string[]).includes(n.status)) problems.push(`${n.id}: unknown status “${n.status}”.`);

    const entry = NODE_ENTRIES.find((e) => e.definition.type === n.id);
    if (!entry) {
      problems.push(`${n.id}: listed in the manifest but not registered in src/nodes/index.ts.`);
      continue;
    }
    for (const file of [n.files.definition, n.files.test, n.files.readme]) {
      if (file && !existsSync(join(labRoot, file))) problems.push(`${n.id}: file ${file} does not exist.`);
    }
    const fresh = describeNode(entry, n.status, n.tests.node, n.tests.conformance, labRoot);
    for (const key of ['typeVersion', 'category', 'kind', 'inputs', 'outputs', 'params', 'provisional'] as const) {
      if (JSON.stringify(fresh[key]) !== JSON.stringify(n[key])) problems.push(`${n.id}: “${key}” is stale — run pnpm manifest.`);
    }
    if (fresh.files.readme !== n.files.readme) problems.push(`${n.id}: README presence is stale — run pnpm manifest.`);

    const t = n.tests;
    const passing = t.node.passed > 0 && t.node.failed === 0 && t.conformance.passed > 0 && t.conformance.failed === 0;
    if ((n.status === 'COMPLETE' || n.status === 'TESTED') && !passing) {
      problems.push(`${n.id}: marked ${n.status} without passing node and conformance tests.`);
    }
    if (n.status === 'COMPLETE' && !n.files.readme) problems.push(`${n.id}: marked COMPLETE without a README.`);
  }
  for (const e of NODE_ENTRIES) {
    if (!seen.has(e.definition.type)) problems.push(`${e.definition.type}: registered but missing from the manifest.`);
  }

  const gaps = manifest.notImplemented ?? [];
  for (const g of gaps) {
    if (g.id && seen.has(g.id)) problems.push(`${g.id}: listed both as implemented and as not implemented.`);
    if (g.id && NODE_ENTRIES.some((e) => e.definition.type === g.id)) problems.push(`${g.id}: is implemented but listed as ${g.status}.`);
    if (!g.reason) problems.push(`${g.name}: ${g.status} without a reason.`);
  }
  if (gaps.length !== CATALOG_GAPS.length) problems.push('notImplemented is stale — run pnpm manifest.');

  const by = (s: string): number => manifest.nodes.filter((n) => n.status === s).length;
  const s = manifest.summary;
  const expected = {
    catalogEntries: manifest.nodes.length + gaps.length,
    implemented: manifest.nodes.length,
    complete: by('COMPLETE'),
    tested: by('TESTED'),
    testing: by('TESTING'),
    blocked: gaps.filter((g) => g.status === 'BLOCKED').length,
    notStarted: gaps.filter((g) => g.status === 'NOT STARTED').length,
    provisional: manifest.nodes.filter((n) => n.provisional).length,
  };
  for (const [k, v] of Object.entries(expected)) {
    if (s[k as keyof typeof s] !== v) problems.push(`summary.${k} is ${String(s[k as keyof typeof s])}, expected ${v}.`);
  }
  if (manifest.tests.failed > 0 && manifest.tests.success) problems.push('tests.success is true but tests failed.');
  return problems;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const labRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
  const file = join(labRoot, process.argv[2] ?? 'NODE_MANIFEST.json');
  if (!existsSync(file)) {
    console.error(`validate-manifest: ${file} not found — run pnpm manifest first.`);
    process.exit(1);
  }
  let manifest: Manifest;
  try {
    manifest = JSON.parse(readFileSync(file, 'utf8')) as Manifest;
  } catch (err) {
    console.error(`validate-manifest: invalid JSON — ${(err as Error).message}`);
    process.exit(1);
  }
  const problems = validateManifest(manifest, labRoot);
  if (problems.length) {
    console.error(`NODE_MANIFEST.json: ${problems.length} problem(s):`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  const s = manifest.summary;
  console.info(`NODE_MANIFEST.json valid: ${s.implemented} nodes (${s.complete} complete), ${s.blocked} blocked, ${s.notStarted} not started, no duplicate ids.`);
}
