/**
 * Generate each node's README.md from its definition and source header, so
 * the docs cannot drift from the code (NODE_SYSTEM §11.11).
 *
 *   pnpm readmes          → write README.md next to every node
 *   pnpm readmes:check    → exit 1 if any README is missing or out of date
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NODE_ENTRIES } from '../src/nodes/index.ts';
import type { NodeEntry } from '../src/nodes/index.ts';
import { portTypeLabel } from '../src/core/ports.ts';
import type { InputPortSpec, ParamSpec, PortTypeSpec, Value } from '../src/core/types.ts';

const labRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

const esc = (s: string): string => s.replaceAll('|', '\\|').replaceAll('\n', ' ');

function typeText(t: PortTypeSpec, params: readonly ParamSpec[]): string {
  if (typeof t === 'string') return portTypeLabel(t);
  const p = params.find((x) => x.id === t.param);
  const options = p && p.control === 'select' ? p.options.map((o) => `${o.label} → ${portTypeLabel(t.map[String(o.value)] ?? 'float')}`) : [];
  return `set by **${p?.label ?? t.param}**${options.length ? ` (${options.join(', ')})` : ''}`;
}

const valueText = (v: Value | string | undefined): string => (v === undefined ? '—' : `\`${JSON.stringify(v)}\``);

function rangeText(p: ParamSpec): string {
  switch (p.control) {
    case 'number':
    case 'slider': {
      const parts = [p.min !== undefined || p.max !== undefined ? `${p.min ?? '−∞'} … ${p.max ?? '∞'}` : 'any finite number'];
      if (p.integer) parts.push('whole numbers');
      return parts.join(', ');
    }
    case 'select':
      return p.options.map((o) => `\`${String(o.value)}\` (${o.label})`).join(', ');
    case 'toggle':
      return 'on / off';
    case 'color':
      return 'sRGB hex `#rrggbb` or `#rrggbbaa`';
    case 'text':
      return [p.pattern ? `matches \`${p.pattern}\`` : 'text', p.maxLength ? `≤ ${p.maxLength} chars` : ''].filter(Boolean).join(', ');
  }
}

function inputNotes(p: InputPortSpec): string {
  return [p.description, p.acceptsBroadcast ? 'Accepts a Number (copied to every component).' : '', p.visibleWhen ? `Shown when ${p.visibleWhen.param} ∈ {${p.visibleWhen.in.join(', ')}}.` : '']
    .filter(Boolean)
    .join(' ');
}

/** The source header comment, minus its title line and the Dependencies line. */
function headerText(source: string): { body: string; dependencies: string } {
  const m = /^\/\*\*([\s\S]*?)\*\//.exec(source);
  if (!m) return { body: '', dependencies: 'none' };
  const lines = (m[1] as string).split('\n').map((l) => l.replace(/^\s*\* ?/, ''));
  const depLine = lines.find((l) => /^Dependencies:/.test(l));
  const body = lines
    .filter((l) => !/^Dependencies:/.test(l))
    .join('\n')
    .trim()
    .split('\n')
    .slice(1) // title line — already the README heading
    .join('\n')
    .trim();
  return { body, dependencies: depLine ? depLine.replace(/^Dependencies:\s*/, '').replace(/\.$/, '') : 'none' };
}

export function renderReadme(entry: NodeEntry): string {
  const def = entry.definition;
  const source = readFileSync(join(labRoot, entry.folder, `${entry.name}.node.ts`), 'utf8');
  const { body, dependencies } = headerText(source);
  const diagCodes = [...new Set([...source.matchAll(/'([A-Z][A-Z_]{3,})'/g)].map((x) => x[1] as string))].sort();
  const coreImports = [...new Set([...source.matchAll(/from '(\.\.\/[^']+)'/g)].map((x) => x[1] as string))];
  const out: string[] = [];

  out.push(`# ${def.label} — \`${def.type}\``, '', `> ${def.description}`, '');
  out.push('| Category | Kind | Version | Dependencies |', '|---|---|---|---|');
  out.push(`| ${def.category} | ${def.kind} | ${def.typeVersion} | ${esc(dependencies)} |`, '');
  if (def.provisional) out.push(`> **Provisional:** ${def.provisional}`, '');

  if (body) out.push('## How it works', '', body, '');

  out.push('## Inputs', '');
  if (def.inputs.length === 0) out.push('None — this node is a source.', '');
  else {
    out.push('| Port | Type | Required | Default (when unconnected) | Notes |', '|---|---|---|---|---|');
    for (const p of def.inputs) {
      out.push(`| \`${p.id}\` ${esc(p.label)} | ${esc(typeText(p.type, def.params))} | ${p.required ? 'yes' : 'no'} | ${p.required ? '—' : valueText(p.default ?? 0)} | ${esc(inputNotes(p))} |`);
    }
    out.push('');
  }

  out.push('## Outputs', '', '| Port | Type | Notes |', '|---|---|---|');
  for (const p of def.outputs) {
    const vis = p.visibleWhen ? `Shown when ${p.visibleWhen.param} ∈ {${p.visibleWhen.in.join(', ')}}. ` : '';
    out.push(`| \`${p.id}\` ${esc(p.label)} | ${esc(typeText(p.type, def.params))} | ${esc(vis + (p.description ?? ''))} |`);
  }
  out.push('');

  out.push('## Settings', '');
  if (def.params.length === 0) out.push('None.', '');
  else {
    out.push('| Setting | Control | Default | Allowed values | Description |', '|---|---|---|---|---|');
    for (const p of def.params) {
      out.push(`| \`${p.id}\` ${esc(p.label)} | ${p.control} | ${valueText(p.default)} | ${esc(rangeText(p))} | ${esc(p.description ?? '')} |`);
    }
    out.push('', 'Invalid settings fall back to the default with a warning; numbers outside the range are clamped.', '');
  }

  out.push('## Usage', '', `**When to use:** ${def.docs.whenToUse}`, '', `**Example:** ${def.docs.example}`, '');
  if (def.docs.performance) out.push(`**Performance:** ${def.docs.performance}`, '');
  if (def.docs.compatibleWith?.length) out.push(`**Works well with:** ${def.docs.compatibleWith.map((t) => `\`${t}\``).join(', ')}`, '');
  if (def.docs.troubleshooting?.length) {
    out.push('## Troubleshooting', '', ...def.docs.troubleshooting.map((t) => `- ${t}`), '');
  }
  if (diagCodes.length) out.push('## Diagnostics this node can report', '', diagCodes.map((c) => `\`${c}\``).join(', '), '');

  out.push(
    '## In code',
    '',
    '```ts',
    "import { createNodeLibrary, createNode, createRuntime } from '<node-lab>/src/index.ts';",
    '',
    'const library = createNodeLibrary();',
    `const graph = { nodes: [createNode(library, '${def.type}', 'n1')], edges: [] };`,
    'const runtime = createRuntime(library, graph);',
    'runtime.step({ delta: 1 / 60 });',
    "console.log(runtime.getOutputs('n1'));",
    '```',
    '',
  );

  out.push('## Files', '');
  out.push(`- Definition: \`${entry.name}.node.ts\``, `- Tests: \`${entry.name}.test.ts\` (+ the shared conformance suite in \`tests/core/conformance.test.ts\`)`);
  out.push(`- Imports: ${coreImports.map((i) => `\`${i}\``).join(', ')} — copy \`src/core/\` together with this folder.`, '');
  out.push('<!-- Generated by tools/generate-readmes.ts from the node definition. Edit the definition, then run `pnpm readmes`. -->', '');
  return out.join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const check = process.argv.includes('--check');
  const stale: string[] = [];
  for (const entry of NODE_ENTRIES) {
    const path = join(labRoot, entry.folder, 'README.md');
    const text = renderReadme(entry);
    if (check) {
      if (!existsSync(path) || readFileSync(path, 'utf8') !== text) stale.push(`${entry.folder}/README.md`);
    } else {
      writeFileSync(path, text);
    }
  }
  if (check && stale.length) {
    console.error(`${stale.length} README(s) missing or out of date — run pnpm readmes:\n  - ${stale.join('\n  - ')}`);
    process.exit(1);
  }
  console.info(check ? `All ${NODE_ENTRIES.length} node READMEs are up to date.` : `Wrote ${NODE_ENTRIES.length} node READMEs.`);
}
