/**
 * Document factory — creates a valid, empty NODEWEB project document.
 * A new project starts with the full document structure in place (empty
 * collections) so later phases extend it without schema migrations. The
 * scene starts empty — the 3D viewport empty state ("Scene is empty —
 * add a primitive or import a model", UI_UX_DESIGN.md §5.3) matches the
 * document state.
 */
import {
  DOCUMENT_SCHEMA_VERSION,
  type ProjectDocument,
} from './types';
import { createId } from './ids';

/** Application name recorded in document meta. */
export const APP_NAME = 'NODEWEB';

/** Create an empty project document with the given name. */
export function createEmptyProject(name: string, now = Date.now()): ProjectDocument {
  return {
    meta: {
      id: createId('doc'),
      schemaVersion: DOCUMENT_SCHEMA_VERSION,
      name: name.trim() || 'Untitled Project',
      createdAt: now,
      updatedAt: now,
      createdBy: APP_NAME,
    },
    website: {
      sections: [],
    },
    scene: {
      objects: [],
      cameras: [],
      lights: [],
      environment: {
        preset: 'studio',
        exposure: 1,
        toneMapping: 'aces',
      },
    },
    animations: {
      tracks: [],
    },
    effects: {
      instances: [],
    },
    nodeGraph: {
      nodes: [],
      edges: [],
    },
  };
}
