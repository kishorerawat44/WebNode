/**
 * `nodeweb-mcp` — NODEWEB MCP server CLI (bundled by vite.mcp.config.ts to
 * dist-mcp/nodeweb-mcp.mjs). stdout carries protocol messages only; all
 * logging goes to stderr.
 *
 *   node dist-mcp/nodeweb-mcp.mjs --project <file.nodeweb.json> [--create] [--read-only] [--http <port>] [--host <addr>]
 */
import { createInterface } from 'node:readline';
import { createFileStore } from './projectFile';
import { McpServer } from './server';
import { createHttpTransport } from './http';

const HELP = `NODEWEB MCP server

Usage:
  node dist-mcp/nodeweb-mcp.mjs --project <path/to/project.nodeweb.json> [options]

Options:
  --project <file>   NODEWEB project file to edit (or env NODEWEB_PROJECT)
  --create           Create an empty project at <file> if it does not exist
  --read-only        Offer read-only tools only
  --http <port>      Serve Streamable HTTP at http://<host>:<port>/mcp instead of stdio
  --host <addr>      HTTP bind address (default 127.0.0.1)
  --allow-origin <o> Extra browser Origin allowed over HTTP (repeatable)
  --help             Show this help
`;

function parseArgs(argv: string[]) {
  const o: { project?: string; create: boolean; readOnly: boolean; http?: number; host: string; origins: string[]; help: boolean } = {
    create: false,
    readOnly: false,
    host: '127.0.0.1',
    origins: [],
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '--project' || a === '-p') o.project = next();
    else if (a === '--create') o.create = true;
    else if (a === '--read-only') o.readOnly = true;
    else if (a === '--http') {
      o.http = Number(next());
      if (!Number.isInteger(o.http) || o.http < 1 || o.http > 65535) throw new Error('--http needs a port number');
    } else if (a === '--host') o.host = next();
    else if (a === '--allow-origin') o.origins.push(next());
    else if (a === '--help' || a === '-h') o.help = true;
    else throw new Error(`Unknown option ${a}`);
  }
  o.project ??= process.env.NODEWEB_PROJECT;
  return o;
}

function main(): void {
  const log = (msg: string) => process.stderr.write(`[nodeweb-mcp] ${msg}\n`);
  let args: ReturnType<typeof parseArgs>;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n\n${HELP}`);
    process.exit(2);
  }
  if (args.help) {
    process.stderr.write(HELP);
    return;
  }
  if (!args.project) {
    process.stderr.write(`Missing --project.\n\n${HELP}`);
    process.exit(2);
  }
  let store;
  try {
    store = createFileStore(args.project, { create: args.create });
    store.load();
  } catch (error) {
    log(`cannot open project: ${(error as Error).message}`);
    process.exit(1);
  }
  const server = new McpServer(store, { readOnly: args.readOnly, log });
  log(`project ${store.location}${args.readOnly ? ' (read-only)' : ''}`);

  if (args.http !== undefined) {
    const http = createHttpTransport(server, { allowOrigins: args.origins });
    http.listen(args.http, args.host, () => log(`Streamable HTTP on http://${args.host}:${args.http}/mcp`));
    return;
  }

  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    const reply = server.handleText(line);
    if (reply !== null) process.stdout.write(`${JSON.stringify(reply)}\n`);
  });
  rl.on('close', () => process.exit(0));
  log('ready on stdio');
}

main();
