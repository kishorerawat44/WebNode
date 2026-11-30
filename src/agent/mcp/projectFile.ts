/**
 * Node-only project file store for the MCP server: the same
 * `*.nodeweb.json` document the desktop app saves (serializeDocument), read
 * fresh before every tool call and written atomically (temp file + rename).
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { createEmptyProject } from '../../core/document/factory';
import { deserializeDocument, serializeDocument } from '../../core/document/serialize';
import type { ProjectDocument } from '../../core/document/types';
import type { ProjectStore } from './server';

export function createFileStore(path: string, options: { create?: boolean } = {}): ProjectStore {
  const file = resolve(path);
  if (!/\.json$/i.test(file)) throw new Error(`Project files must end in .json (got ${file}).`);
  const store: ProjectStore = {
    location: file,
    load(): ProjectDocument {
      let text: string;
      try {
        text = readFileSync(file, 'utf8');
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        throw new Error(code === 'ENOENT' ? `${file} does not exist (start the server with --create to make a new project)` : `cannot read ${file}: ${(error as Error).message}`, { cause: error });
      }
      // Guard: never adopt (and later overwrite) an unrelated JSON file.
      let meta: unknown;
      try {
        meta = (JSON.parse(text) as { meta?: unknown })?.meta;
      } catch {
        meta = null;
      }
      if (meta === null || typeof meta !== 'object' || Array.isArray(meta)) {
        throw new Error(`${file} is not a NODEWEB project file (no “meta” section)`);
      }
      return deserializeDocument(text);
    },
    save(doc) {
      const tmp = `${file}.${process.pid}.tmp`;
      writeFileSync(tmp, serializeDocument(doc), 'utf8');
      renameSync(tmp, file);
    },
  };
  if (options.create && !existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true });
    const name = basename(file).replace(/\.nodeweb\.json$|\.json$/i, '') || 'Untitled Project';
    store.save(createEmptyProject(name));
  }
  return store;
}
