/**
 * Serialization — the document is fully serializable JSON and round-trips
 * losslessly (docs/ARCHITECTURE.md §4). The serialized schema is versioned;
 * loading older versions applies migrations before use.
 */
import { DOCUMENT_SCHEMA_VERSION, type ProjectDocument } from './types';
import { migrateDocument } from './migration';
import { assertValidStructure } from './validate';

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
 * Validate a (migrated) document: supported schema version plus full
 * structural validation of every collection (see ./validate.ts). Throws
 * with a precise, user-presentable message on the first problems found.
 */
export function validateDocument(doc: ProjectDocument): ProjectDocument {
  if (typeof doc.meta?.schemaVersion === 'number' && doc.meta.schemaVersion > DOCUMENT_SCHEMA_VERSION) {
    throw new Error(
      `Project file schema version ${doc.meta.schemaVersion} is newer than this app supports (${DOCUMENT_SCHEMA_VERSION})`,
    );
  }
  return assertValidStructure(doc);
}
