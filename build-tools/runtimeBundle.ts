/**
 * Vite plugin: `virtual:nodeweb-runtime` exports the exported-site runtime
 * (src/export/runtime/main.ts) as a single minified IIFE string, built on
 * demand with Vite itself (three.js and the engine inlined). Used by the
 * export engine so a static export is self-contained in dev and prod.
 */
import type { Plugin } from 'vite';
import { fileURLToPath } from 'node:url';

const ID = 'virtual:nodeweb-runtime';
const RESOLVED = `\0${ID}`;

export async function buildRuntimeBundle(root: string): Promise<string> {
  const { build } = await import('vite');
  const result = await build({
    configFile: false,
    root,
    logLevel: 'silent',
    publicDir: false,
    build: {
      write: false,
      target: 'es2020',
      minify: true,
      emptyOutDir: false,
      lib: { entry: fileURLToPath(new URL('../src/export/runtime/main.ts', import.meta.url)), formats: ['iife'], name: 'NodewebRuntime', fileName: () => 'runtime.js' },
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
  });
  const outputs = (Array.isArray(result) ? result : [result]) as { output?: { type: string; code?: string }[] }[];
  const chunk = outputs.flatMap((o) => o.output ?? []).find((o) => o.type === 'chunk');
  if (!chunk?.code) throw new Error('NODEWEB runtime bundle produced no code.');
  return `/*! NODEWEB runtime — includes three.js (MIT) */\n${chunk.code}`;
}

export function nodewebRuntime(): Plugin {
  let cached: Promise<string> | null = null;
  let root = process.cwd();
  return {
    name: 'nodeweb-runtime',
    configResolved(c) {
      root = c.root;
    },
    resolveId(id) {
      return id === ID ? RESOLVED : null;
    },
    async load(id) {
      if (id !== RESOLVED) return null;
      cached ??= buildRuntimeBundle(root);
      const code = await cached;
      return `export default ${JSON.stringify(code)};`;
    },
    handleHotUpdate(ctx) {
      // Rebuild after runtime sources change.
      if (/src[\\/](runtime|engine|export[\\/]runtime|core[\\/]document)/.test(ctx.file)) cached = null;
    },
  };
}
