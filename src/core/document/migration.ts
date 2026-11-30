/**
 * Schema migrations — the serialized schema is versioned and loading an
 * older version applies migrations (docs/ARCHITECTURE.md §4, TD-014a).
 *
 * Current schema: version 1. The migration path from v0 (documents written
 * without a schemaVersion) fills the full structure from the current
 * template, preserving whatever fields the stored document provides.
 * Future versions add explicit, stepwise migration functions here.
 */
import { DOCUMENT_SCHEMA_VERSION, type ProjectDocument } from './types';
import { createEmptyProject } from './factory';
import { DocumentValidationError } from './validate';

const SECTIONS = ['meta', 'website', 'scene', 'animations', 'effects', 'nodeGraph'] as const;

/** Migrate a raw parsed object to the current schema version. */
export function migrateDocument(raw: Partial<ProjectDocument>): ProjectDocument {
  // Migration fills *missing* sections only. A section that is present but
  // not an object (e.g. `"meta": "x"`) is corruption, not an old schema —
  // reject it instead of spreading it into the template.
  const wrongType = SECTIONS.filter((key) => {
    const value: unknown = raw[key];
    return value !== undefined && (value === null || typeof value !== 'object' || Array.isArray(value));
  });
  if (wrongType.length > 0) {
    throw new DocumentValidationError(wrongType.map((key) => `${key} must be an object`));
  }
  if (raw.scene?.environment !== undefined && (typeof raw.scene.environment !== 'object' || raw.scene.environment === null)) {
    throw new DocumentValidationError(['scene.environment must be an object']);
  }

  const schemaVersion = typeof raw.meta?.schemaVersion === 'number' ? raw.meta.schemaVersion : 0;

  if (schemaVersion > DOCUMENT_SCHEMA_VERSION) {
    throw new Error(
      `Cannot migrate project file: schema version ${schemaVersion} is newer than this app supports (${DOCUMENT_SCHEMA_VERSION})`,
    );
  }

  // v0 → v1: fill the document structure from the current template,
  // keeping all stored values. This keeps old files loadable as the
  // schema grows without losing user data.
  // Only trust well-typed values for the template; anything else is left in
  // place for structural validation to reject with a precise message.
  const name = typeof raw.meta?.name === 'string' ? raw.meta.name : 'Untitled Project';
  const createdAt = typeof raw.meta?.createdAt === 'number' ? raw.meta.createdAt : Date.now();
  const template = createEmptyProject(name, createdAt);

  const migrated: ProjectDocument = {
    meta: {
      ...template.meta,
      ...raw.meta,
      id: raw.meta?.id ?? template.meta.id,
      schemaVersion: DOCUMENT_SCHEMA_VERSION,
      createdAt: raw.meta?.createdAt ?? template.meta.createdAt,
      updatedAt: raw.meta?.updatedAt ?? template.meta.updatedAt,
    },
    website: {
      ...template.website,
      ...raw.website,
      sections: raw.website?.sections ?? [],
    },
    scene: {
      ...template.scene,
      ...raw.scene,
      objects: raw.scene?.objects ?? [],
      cameras: raw.scene?.cameras ?? [],
      lights: raw.scene?.lights ?? [],
      environment: { ...template.scene.environment, ...raw.scene?.environment },
    },
    animations: {
      ...template.animations,
      ...raw.animations,
      tracks: raw.animations?.tracks ?? [],
    },
    effects: {
      ...template.effects,
      ...raw.effects,
      instances: raw.effects?.instances ?? [],
    },
    nodeGraph: {
      ...template.nodeGraph,
      ...raw.nodeGraph,
      nodes: raw.nodeGraph?.nodes ?? [],
      edges: raw.nodeGraph?.edges ?? [],
    },
  };

  return migrated;
}
