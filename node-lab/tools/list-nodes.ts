/**
 * List every implemented node with its ports and settings.
 *
 *   pnpm nodes:list            → readable table
 *   pnpm nodes:list --json     → metadata JSON (same as registry.exportMetadata)
 *   pnpm nodes:list --search=mouse
 */
import { NODE_ENTRIES, createNodeLibrary } from '../src/nodes/index.ts';
import { portTypeLabel } from '../src/core/ports.ts';
import type { PortTypeSpec } from '../src/core/types.ts';

const args = process.argv.slice(2);
const library = createNodeLibrary();
const search = args.find((a) => a.startsWith('--search='))?.slice('--search='.length);

const typeText = (t: PortTypeSpec): string => (typeof t === 'string' ? portTypeLabel(t) : `(by “${t.param}”)`);

if (args.includes('--json')) {
  console.info(JSON.stringify(library.exportMetadata(), null, 2));
} else {
  const defs = search ? library.search(search) : NODE_ENTRIES.map((e) => e.definition);
  for (const def of defs) {
    const folder = NODE_ENTRIES.find((e) => e.definition.type === def.type)?.folder ?? '';
    console.info(`${def.type}  v${def.typeVersion}  [${def.category}/${def.kind}]  ${def.label}${def.provisional ? '  (provisional)' : ''}`);
    console.info(`    ${folder}`);
    if (def.inputs.length) {
      console.info(`    in:  ${def.inputs.map((p) => `${p.id}${p.required ? '★' : ''}:${typeText(p.type)}`).join(', ')}`);
    }
    console.info(`    out: ${def.outputs.map((p) => `${p.id}:${typeText(p.type)}`).join(', ')}`);
    if (def.params.length) {
      console.info(`    set: ${def.params.map((p) => `${p.id}=${JSON.stringify(p.default)}`).join(', ')}`);
    }
  }
  console.info(`\n${defs.length} node(s).`);
}
