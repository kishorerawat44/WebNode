/**
 * Shared by export-manifest.ts and validate-manifest.ts: manifest shape,
 * status rules, and the catalog entries that are not implemented in the lab.
 *
 * Status rules (no node is marked complete without code + passing tests):
 *   IMPLEMENTED — definition registered; no test results for it.
 *   TESTING     — at least one of its tests failed.
 *   TESTED      — its own test file and the conformance suite pass; README missing.
 *   COMPLETE    — TESTED + README.md present.
 *   BLOCKED / NOT STARTED — catalog entries without an implementation (reason given).
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { NodeEntry } from '../src/nodes/index.ts';
import { defaultParams } from '../src/core/params.ts';
import type { PortTypeSpec } from '../src/core/types.ts';

export const STATUSES = ['NOT STARTED', 'IMPLEMENTING', 'IMPLEMENTED', 'TESTING', 'TESTED', 'COMPLETE', 'BLOCKED'] as const;
export type Status = (typeof STATUSES)[number];

export interface TestCount {
  passed: number;
  failed: number;
  skipped: number;
}

export interface ManifestPort {
  id: string;
  type: string;
  required?: boolean;
  default?: unknown;
}

export interface ManifestNode {
  id: string;
  name: string;
  category: string;
  kind: string;
  typeVersion: number;
  status: Status;
  provisional: string | null;
  catalogSection: string;
  files: { definition: string; test: string; readme: string | null };
  tests: { node: TestCount; conformance: TestCount };
  inputs: ManifestPort[];
  outputs: ManifestPort[];
  params: { id: string; control: string; default: unknown }[];
  dependencies: string[];
}

export interface CatalogGap {
  name: string;
  id: string | null;
  wave: number;
  phase: string;
  status: Extract<Status, 'BLOCKED' | 'NOT STARTED'>;
  reason: string;
}

export interface Manifest {
  manifestVersion: 1;
  generatedAt: string;
  lab: { name: string; version: string };
  catalogSource: string;
  summary: {
    catalogEntries: number;
    implemented: number;
    complete: number;
    tested: number;
    testing: number;
    blocked: number;
    notStarted: number;
    provisional: number;
  };
  tests: { files: number; total: number; passed: number; failed: number; skipped: number; success: boolean };
  nodes: ManifestNode[];
  notImplemented: CatalogGap[];
}

/** Catalog entries (NODE_SYSTEM §11.7–§11.8) that have no implementation in the lab, with the reason. */
export const CATALOG_GAPS: readonly CatalogGap[] = [
  { name: 'Mouse Hover', id: 'input.mouseHover', wave: 2, phase: '10/17', status: 'BLOCKED', reason: '§11.7: blocked until hover targets exist (3D raycast Phase 10, sections Phase 17). Must not ship as page-only hover.' },
  { name: 'Timeline', id: null, wave: 3, phase: '11/12', status: 'BLOCKED', reason: 'Needs the animation runtime (TD-002 approval) and TD-013 interpolation defaults. Spec owned by Phase 11/12.' },
  { name: 'Keyframe', id: null, wave: 3, phase: '11/12', status: 'BLOCKED', reason: 'Needs the animation runtime (TD-002) and TD-013 interpolation defaults.' },
  { name: 'Delay', id: null, wave: 3, phase: '12', status: 'NOT STARTED', reason: 'Deferred in the catalog (§11.8).' },
  { name: 'Sequence', id: null, wave: 3, phase: '12', status: 'NOT STARTED', reason: 'Deferred in the catalog (§11.8).' },
  ...['Transform', 'Object', 'Camera', 'Light', 'Material', 'Model', 'Environment', 'Group', '3D Object Output', 'Camera Output', 'Material Output'].map(
    (name): CatalogGap => ({ name, id: null, wave: 4, phase: '8–10', status: 'BLOCKED', reason: 'Needs three + R3F (Phase 8) and assets (Phase 9); sinks write through the document model (§6). Not allowed in the isolated lab.' }),
  ),
  ...['Particles', 'Ripple', 'Dissolve', 'Noise (Displacement)', 'Glow', 'Blur', 'Wave', 'Distortion', 'Morph', 'Flow Field', 'Trail'].map(
    (name): CatalogGap => ({ name, id: null, wave: 5, phase: '14–16', status: 'BLOCKED', reason: 'Needs the effect framework and a renderer path decision (ND-7, TD-003 constraints).' }),
  ),
  { name: 'Liquid', id: null, wave: 5, phase: '14–16', status: 'NOT STARTED', reason: 'Deferred (TD-005).' },
  { name: 'Website Section Output', id: null, wave: 6, phase: '17–19', status: 'BLOCKED', reason: 'Needs the website builder (Phase 17). Section-scoped Scroll Progress / Hover are scope options of existing nodes, added then.' },
];

const typeText = (t: PortTypeSpec): string => (typeof t === 'string' ? t : `param:${t.param}`);

export function readmePath(entry: NodeEntry): string {
  return `${entry.folder}/README.md`;
}

export function deriveStatus(entry: NodeEntry, node: TestCount, conformance: TestCount, labRoot: string): Status {
  const ran = node.passed + node.failed + conformance.passed + conformance.failed;
  if (ran === 0) return 'IMPLEMENTED';
  if (node.failed > 0 || conformance.failed > 0 || node.passed === 0 || conformance.passed === 0) return 'TESTING';
  return existsSync(join(labRoot, readmePath(entry))) ? 'COMPLETE' : 'TESTED';
}

export function describeNode(entry: NodeEntry, status: Status, node: TestCount, conformance: TestCount, labRoot: string): ManifestNode {
  const def = entry.definition;
  const params = defaultParams(def);
  const readme = readmePath(entry);
  return {
    id: def.type,
    name: def.label,
    category: def.category,
    kind: def.kind,
    typeVersion: def.typeVersion,
    status,
    provisional: def.provisional ?? null,
    catalogSection: def.type.startsWith('input.') && def.type !== 'input.time' ? '§11.7' : def.provisional ? '§11.8 (wave 3)' : '§11.6',
    files: {
      definition: `${entry.folder}/${entry.name}.node.ts`,
      test: `${entry.folder}/${entry.name}.test.ts`,
      readme: existsSync(join(labRoot, readme)) ? readme : null,
    },
    tests: { node, conformance },
    inputs: def.inputs.map((p) => ({
      id: p.id,
      type: typeText(p.type),
      ...(p.required ? { required: true } : { default: params[p.id] }),
    })),
    outputs: def.outputs.map((p) => ({ id: p.id, type: typeText(p.type) })),
    params: def.params.map((p) => ({ id: p.id, control: p.control, default: p.default })),
    dependencies: [],
  };
}
