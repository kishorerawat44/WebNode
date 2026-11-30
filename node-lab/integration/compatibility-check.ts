/**
 * Compatibility check between the Node Lab and the NODEWEB app.
 *
 *   pnpm compat
 *
 * Reads the app's schema (read-only) and reports:
 * 1. Lab consistency — fails (exit 1) on real problems: category ids that differ
 *    from the app's NodeCategory, duplicate type ids, invalid definitions, or
 *    example graphs that do not fit the app's schema-v1 nodeGraph shape.
 * 2. Host readiness — what the app still needs before `pnpm nodeweb:import-nodes`
 *    can run (expected today: there is no node registry before Phase 6). This is
 *    informational and does not fail the check.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_NODES } from '../src/nodes/index.ts';
import { createNodeLibrary } from '../src/nodes/index.ts';
import { validateDefinition } from '../src/core/registry.ts';
import { CATEGORIES } from '../src/core/types.ts';
import type { AnyNodeDefinition } from '../src/core/types.ts';
import { EXAMPLES } from '../src/examples/index.ts';
import { REQUIRED_FEATURES, portTypesUsed, toAppNodeGraph } from './import-contract.ts';

export interface AppProfile {
  /** NodeCategory union from src/core/document/types.ts. */
  readonly categories: readonly string[];
  /** Keys of the app's GraphNode interface. */
  readonly graphNodeKeys: readonly string[];
  /** Whether the app has a node registry module yet. */
  readonly hasRegistry: boolean;
}

/** Extract the app profile from the source text of src/core/document/types.ts. */
export function readAppProfile(typesSource: string, hasRegistry: boolean): AppProfile {
  const cat = /export type NodeCategory\s*=([^;]+);/.exec(typesSource);
  const categories = cat ? [...(cat[1] as string).matchAll(/'([^']+)'/g)].map((m) => m[1] as string) : [];
  return { categories, graphNodeKeys: interfaceKeys(typesSource, 'GraphNode'), hasRegistry };
}

/** Top-level property names of `export interface <name> { ... }` (nested braces are skipped). */
export function interfaceKeys(source: string, name: string): string[] {
  const start = new RegExp(`export interface ${name}\\s*\\{`).exec(source);
  if (!start) return [];
  const keys: string[] = [];
  let depth = 1;
  let line = '';
  for (let i = start.index + start[0].length; i < source.length && depth > 0; i++) {
    const ch = source[i] as string;
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (ch === '\n') {
      line = '';
      continue;
    }
    if (depth === 1 && ch !== '}') {
      line += ch;
      const m = /^\s*(\w+)\??:$/.exec(line);
      if (m) keys.push(m[1] as string);
    }
  }
  return keys;
}

export interface CompatReport {
  readonly errors: string[];
  readonly hostBlockers: string[];
  readonly info: string[];
}

export function checkCompatibility(defs: readonly AnyNodeDefinition[], app: AppProfile): CompatReport {
  const errors: string[] = [];
  const hostBlockers: string[] = [];
  const info: string[] = [];

  if (app.categories.length === 0) errors.push('Could not read NodeCategory from the app schema.');
  const labCats = [...CATEGORIES].sort();
  const appCats = [...app.categories].sort();
  if (JSON.stringify(labCats) !== JSON.stringify(appCats)) {
    errors.push(`Category ids differ: lab [${labCats.join(', ')}] vs app [${appCats.join(', ')}].`);
  }

  const seen = new Set<string>();
  for (const def of defs) {
    if (seen.has(def.type)) errors.push(`Duplicate type id ${def.type}.`);
    seen.add(def.type);
    for (const p of validateDefinition(def)) errors.push(`${def.type}: ${p}`);
    if (!app.categories.includes(def.category)) errors.push(`${def.type}: category “${def.category}” is unknown to the app.`);
  }

  const library = createNodeLibrary();
  for (const example of EXAMPLES) {
    const { nodes, versionLoss } = toAppNodeGraph(example.build(library));
    for (const n of nodes) {
      const keys = Object.keys(n).sort();
      if (JSON.stringify(keys) !== JSON.stringify([...app.graphNodeKeys].sort())) {
        errors.push(`Example ${example.id}: node ${n.id} has keys [${keys.join(', ')}], app GraphNode has [${app.graphNodeKeys.join(', ')}].`);
        break;
      }
    }
    if (versionLoss.length) info.push(`Example ${example.id}: typeVersion > 1 would be lost for ${versionLoss.join(', ')}.`);
  }

  if (!app.hasRegistry) hostBlockers.push('NODEWEB has no node registry yet (Phase 6). Import needs a HostRegistry implementation.');
  if (!app.graphNodeKeys.includes('typeVersion')) {
    hostBlockers.push('App GraphNode has no typeVersion field (ND-1 / G7). Imported graphs would lose node versions.');
  }
  const types = new Set(defs.flatMap((d) => [...portTypesUsed(d)]));
  hostBlockers.push(
    `The app has no port type system yet; the lab needs: ${[...types].sort().join(', ')} (bool = ND-2, trigger rules = ND-4).`,
  );
  for (const [feature, why] of Object.entries(REQUIRED_FEATURES)) hostBlockers.push(`Host feature “${feature}”: ${why}.`);
  hostBlockers.push('Gate D7 (native Windows verification of 3.1R) must PASS before any Phase 4+ work, including node integration.');
  return { errors, hostBlockers, info };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const typesPath = join(repoRoot, 'src', 'core', 'document', 'types.ts');
  if (!existsSync(typesPath)) {
    console.error(`compat: ${typesPath} not found — run inside the NODEWEB repository.`);
    process.exit(1);
  }
  const hasRegistry = ['src/engine/graph/registry.ts', 'src/core/nodes/registry.ts'].some((p) => existsSync(join(repoRoot, p)));
  const report = checkCompatibility(ALL_NODES, readAppProfile(readFileSync(typesPath, 'utf8'), hasRegistry));
  for (const i of report.info) console.info(`info: ${i}`);
  console.info(`\nHost readiness (${report.hostBlockers.length} item(s) before import is possible):`);
  for (const b of report.hostBlockers) console.info(`  - ${b}`);
  if (report.errors.length) {
    console.error(`\nLab ↔ app compatibility: ${report.errors.length} error(s):`);
    for (const e of report.errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.info(`\nLab ↔ app compatibility OK: ${ALL_NODES.length} nodes, categories match the app's NodeCategory, ${EXAMPLES.length} example graphs fit the app's schema-v1 nodeGraph shape.`);
}
