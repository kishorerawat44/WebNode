/**
 * "Use NODEWEB from other AI apps": a ready-to-paste MCP client config for
 * the open project (docs/MCP_AND_CHAT.md). Desktop projects have a real
 * file path; browser-build projects live in browser storage, which the MCP
 * server cannot reach — the panel says so instead of showing a fake path.
 */
import { useState } from 'react';
import { Copy, Plug } from 'lucide-react';
import { useDocumentStore } from '../../core/store/documentStore';

const SERVER_PLACEHOLDER = 'C:\\path\\to\\WebNode\\dist-mcp\\nodeweb-mcp.mjs';

export function mcpConfigJson(projectPath: string, serverPath = SERVER_PLACEHOLDER): string {
  return JSON.stringify({ mcpServers: { nodeweb: { command: 'node', args: [serverPath, '--project', projectPath] } } }, null, 2);
}

export function McpConnectInfo() {
  const path = useDocumentStore((s) => s.projectRef?.path ?? null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const json = mcpConfigJson(path ?? 'C:\\path\\to\\My Site.nodeweb.json');

  return (
    <div className="border-b border-border-base px-3 py-2 text-xs">
      <button type="button" aria-expanded={open} className="flex items-center gap-1.5 text-text-secondary hover:text-text-primary" onClick={() => setOpen(!open)}>
        <Plug className="h-3.5 w-3.5" aria-hidden /> Use NODEWEB from other AI apps (MCP)
      </button>
      {open && (
        <div className="mt-2 flex flex-col gap-1.5 text-[11px] text-text-muted" data-testid="mcp-connect">
          <p>LM Studio, Claude Desktop, Cursor, VS Code, Open WebUI and other MCP clients can edit this project with the same tools as this chat.</p>
          <ol className="ml-4 list-decimal space-y-0.5">
            <li>
              In the NODEWEB source folder run <code className="text-text-secondary">pnpm mcp:build</code>.
            </li>
            <li>Paste this into the client’s MCP config (e.g. LM Studio → Program → Edit mcp.json) and fix the server path:</li>
          </ol>
          <pre className="max-h-40 overflow-auto rounded-control bg-canvas p-2 font-mono text-[10px] text-text-primary" data-testid="mcp-config">
            {json}
          </pre>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="inline-flex items-center gap-1 text-accent hover:underline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(json);
                  setCopied('Copied.');
                } catch {
                  setCopied('Copy failed — select the text and copy it manually.');
                }
              }}
            >
              <Copy className="h-3 w-3" aria-hidden /> Copy config
            </button>
            {copied && <span>{copied}</span>}
          </div>
          {path ? (
            <p>Save the project first. The editor does not live-reload MCP changes: reopen the project afterwards, and note that saving here overwrites the file.</p>
          ) : (
            <p className="text-warning">This project is stored in browser storage, which MCP cannot reach. Open or save it as a file in the desktop app to use MCP.</p>
          )}
          <p>Ollama and OpenRouter supply models, not MCP: use them here in Chat, or through an MCP client such as LM Studio, Open WebUI or Cline. Details: docs/MCP_AND_CHAT.md.</p>
        </div>
      )}
    </div>
  );
}
