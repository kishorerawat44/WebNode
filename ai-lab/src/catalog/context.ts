/**
 * Catalog context builder — renders catalog entries as compact text for the
 * provider. Every field the AI needs is included: id, name, category, ports
 * with types/defaults/required, params with defaults/ranges/options,
 * description and a usage example.
 */
import { conversionRules, portTypeText } from './catalog.ts';
import type { CatalogEntry, CatalogParam, CatalogPort } from './catalog.ts';

const json = (v: unknown): string => JSON.stringify(v);

function portLine(p: CatalogPort, direction: 'in' | 'out'): string {
  const parts = [`${p.id}: ${portTypeText(p.type)}`];
  if (direction === 'in') parts.push(p.required ? 'REQUIRED (must be connected)' : `optional, default ${json(p.default)}`);
  if (p.acceptsBroadcast) parts.push('broadcast: accepts float');
  if (p.visibleWhen) parts.push(`exists only when ${p.visibleWhen.param} ∈ ${json(p.visibleWhen.in)}`);
  return `    - ${parts.join('; ')}`;
}

function paramLine(p: CatalogParam): string {
  const parts = [`${p.id} (${p.control}) default ${json(p.default)}`];
  if (p.min !== undefined || p.max !== undefined) parts.push(`range ${p.min ?? '-∞'}..${p.max ?? '∞'}`);
  if (p.integer) parts.push('integer');
  if (p.options) parts.push(`one of ${json(p.options)}`);
  if (p.pattern) parts.push(`must match /${p.pattern}/`);
  if (p.requiredInAI) parts.push('ALWAYS SET EXPLICITLY (chooses port types)');
  return `    - ${parts.join('; ')}`;
}

export function renderEntry(e: CatalogEntry): string {
  const lines = [`- ${e.id} — "${e.name}" [category ${e.category}, kind ${e.kind}, version ${e.typeVersion}]`, `  ${e.description}`];
  lines.push(e.inputs.length ? '  inputs:' : '  inputs: none (source node)');
  for (const p of e.inputs) lines.push(portLine(p, 'in'));
  lines.push('  outputs:');
  for (const p of e.outputs) lines.push(portLine(p, 'out'));
  lines.push(e.params.length ? '  params:' : '  params: none');
  for (const p of e.params) lines.push(paramLine(p));
  lines.push(`  use: ${e.whenToUse}`, `  example: ${e.example}`);
  if (e.provisional) lines.push(`  note: provisional — ${e.provisional}`);
  return lines.join('\n');
}

export function renderCatalog(entries: readonly CatalogEntry[]): string {
  return entries.map(renderEntry).join('\n');
}

export function renderConnectionRules(): string {
  return [
    'Port types: float (number), bool, vec2, vec3, vec4 (also linear RGBA colour), trigger (true for one frame).',
    'A connection is legal when both ports have the same type, or for these conversions only:',
    ...conversionRules().map((r) => `  - ${r}`),
    'Everything else is rejected, e.g. vec2 → bool, vec3 → float, float → bool (use logic.compare), vecN → float (use logic.splitVector).',
    'Each input accepts at most ONE connection; an output may feed many inputs. No cycles, no self-connections.',
  ].join('\n');
}
