import { defineConfig } from 'vite';

// Bundles the NODEWEB MCP server (src/agent/mcp/main.ts) into one Node
// script with no runtime dependencies: dist-mcp/nodeweb-mcp.mjs.
export default defineConfig({
  build: {
    ssr: 'src/agent/mcp/main.ts',
    outDir: 'dist-mcp',
    emptyOutDir: true,
    target: 'node20',
    minify: false,
    sourcemap: false,
    rollupOptions: {
      output: { entryFileNames: 'nodeweb-mcp.mjs', banner: '#!/usr/bin/env node' },
    },
  },
  ssr: { noExternal: true, target: 'node' },
  logLevel: 'warn',
});
