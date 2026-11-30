/**
 * Serialization — the document is fully serializable JSON and round-trips
 * losslessly (docs/ARCHITECTURE.md §4). The serialized schema is versioned;
 * loading older versions applies migrations before use.
 */
import { DOCUMENT_SCHEMA_VERSION, type ProjectDocument } from './types';
import { migrateDocument } from './migration';

/** Serialize a document to a pretty-printed JSON string. */
export function serializeDocument(doc: ProjectDocument): string {
  return JSON.stringify(doc, null, 2);
}

/**
 * Parse a stored project file into a valid document.
 * Applies schema migrations for older files and validates the result.
 * Throws on malformed JSON or invalid structure — callers surface the
 * error rather than shipping a broken document.
 */
export function deserializeDocument(json: string): ProjectDocument {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (error) {
    throw new Error(`Project file is not valid JSON: ${(error as Error).message}`, {
      cause: error,
    });
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Project file must contain a JSON object');
  }
  const migrated = migrateDocument(raw as Partial<ProjectDocument>);
  return validateDocument(migrated);
}

/**
 * Minimal structural validation: the document must have the required
 * top-level sections and a known schema version. Deeper validation is
 * added per-feature as its owning phase implements it.
 */
export function validateDocument(doc: ProjectDocument): ProjectDocument {
  if (doc.meta.schemaVersion > DOCUMENT_SCHEMA_VERSION) {
    throw new Error(
      `Project file schema version ${doc.meta.schemaVersion} is newer than this app supports (${DOCUMENT_SCHEMA_VERSION})`,
    );
  }
  const required: (keyof ProjectDocument)[] = [
    'meta',
    'website',
    'scene',
    'animations',
    'effects',
    'nodeGraph',
  ];
  for (const key of required) {
    if (doc[key] === undefined || doc[key] === null) {
      throw new Error(`Project document is missing required section "${String(key)}"`);
    }
  }
  if (typeof doc.meta.id !== 'string' || typeof doc.meta.name !== 'string') {
    throw new Error('Project document meta is missing required fields');
  }
  return doc;
}
