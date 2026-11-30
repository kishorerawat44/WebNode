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

/** Migrate a raw parsed object to the current schema version. */
export function migrateDocument(raw: Partial<ProjectDocument>): ProjectDocument {
  const schemaVersion = typeof raw.meta?.schemaVersion === 'number' ? raw.meta.schemaVersion : 0;

  if (schemaVersion > DOCUMENT_SCHEMA_VERSION) {
    throw new Error(
      `Cannot migrate project file: schema version ${schemaVersion} is newer than this app supports (${DOCUMENT_SCHEMA_VERSION})`,
    );
  }

  // v0 → v1: fill the document structure from the current template,
  // keeping all stored values. This keeps old files loadable as the
  // schema grows without losing user data.
  const template = createEmptyProject(raw.meta?.name ?? 'Untitled Project', raw.meta?.createdAt ?? Date.now());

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
