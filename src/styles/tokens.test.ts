import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Regression guard for audit finding A: Tailwind 4 resolves `max-w-*`,
 * `w-*`, `size-*`… from the `--spacing-*` theme namespace, so named spacing
 * tokens inside @theme (e.g. `--spacing-sm: 0.5rem`) collapse `max-w-sm`
 * dialogs to 8px. The built CSS is checked end-to-end in e2e/remediation.spec.ts.
 */
const css = readFileSync(resolve(process.cwd(), 'src/styles/index.css'), 'utf8');

function themeBlocks(source: string): string[] {
  const blocks: string[] = [];
  const re = /@theme[^{]*\{/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    let depth = 1;
    let i = match.index + match[0].length;
    const start = i;
    while (depth > 0 && i < source.length) {
      if (source[i] === '{') depth += 1;
      if (source[i] === '}') depth -= 1;
      i += 1;
    }
    blocks.push(source.slice(start, i - 1));
  }
  return blocks;
}

describe('design tokens (index.css)', () => {
  it('defines no named --spacing-* or --container-* overrides inside @theme', () => {
    const theme = themeBlocks(css).join('\n');
    expect(theme.length).toBeGreaterThan(0);
    expect(theme).not.toMatch(/--spacing-[a-z0-9]+\s*:/);
    expect(theme).not.toMatch(/--container-[a-z0-9]+\s*:/);
  });

  it('keeps the named 4pt spacing scale as plain custom properties', () => {
    for (const [name, value] of [
      ['xs', '0.25rem'],
      ['sm', '0.5rem'],
      ['md', '0.75rem'],
      ['lg', '1rem'],
      ['xl', '1.5rem'],
    ]) {
      expect(css).toMatch(new RegExp(`--space-${name}:\\s*${value.replace('.', '\\.')}`));
    }
  });

  it('defines both density levels on the spacing base unit', () => {
    expect(css).toMatch(/:root\[data-density='comfortable'\]\s*\{\s*--spacing:\s*0\.25rem;/);
    expect(css).toMatch(/:root\[data-density='compact'\]\s*\{\s*--spacing:\s*0\.21875rem;/);
  });
});
