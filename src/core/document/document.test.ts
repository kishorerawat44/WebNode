import { describe, expect, it } from 'vitest';
import { createEmptyProject } from './factory';
import { deserializeDocument, serializeDocument, validateDocument } from './serialize';
import { migrateDocument } from './migration';
import { DOCUMENT_SCHEMA_VERSION } from './types';

describe('document factory', () => {
  it('creates a valid empty project document', () => {
    const doc = createEmptyProject('Test Site');
    expect(doc.meta.name).toBe('Test Site');
    expect(doc.meta.schemaVersion).toBe(DOCUMENT_SCHEMA_VERSION);
    expect(doc.website.pages).toHaveLength(1);
    expect(doc.website.pages[0].elements).toEqual([]);
    expect(doc.assets).toEqual([]);
    expect(doc.nodeGraph.comments).toEqual([]);
    expect(doc.scene.objects).toEqual([]);
    expect(doc.animations.tracks).toEqual([]);
    expect(doc.effects.instances).toEqual([]);
    expect(doc.nodeGraph.nodes).toEqual([]);
    expect(doc.nodeGraph.edges).toEqual([]);
  });

  it('falls back to a default name for empty names', () => {
    const doc = createEmptyProject('   ');
    expect(doc.meta.name).toBe('Untitled Project');
  });

  it('generates unique document ids', () => {
    const a = createEmptyProject('A');
    const b = createEmptyProject('B');
    expect(a.meta.id).not.toBe(b.meta.id);
  });
});

describe('serialization', () => {
  it('round-trips a document losslessly', () => {
    const doc = createEmptyProject('Round Trip');
    const json = serializeDocument(doc);
    const restored = deserializeDocument(json);
    expect(restored).toEqual(doc);
  });

  it('rejects malformed JSON', () => {
    expect(() => deserializeDocument('not json')).toThrow(/not valid JSON/);
  });

  it('rejects non-object JSON', () => {
    expect(() => deserializeDocument('[1,2,3]')).toThrow(/JSON object/);
  });

  it('rejects documents missing required sections', () => {
    const broken = { meta: { id: 'x', name: 'x', schemaVersion: 1 } };
    expect(() => validateDocument(broken as never)).toThrow(/missing required section/);
  });

  it('rejects schema versions newer than supported', () => {
    const future = createEmptyProject('Future');
    future.meta.schemaVersion = DOCUMENT_SCHEMA_VERSION + 1;
    expect(() => validateDocument(future)).toThrow(/newer than this app supports/);
  });
});

describe('migration', () => {
  it('migrates a v0 document (no schemaVersion) to the current schema', () => {
    const v0 = {
      meta: { id: 'legacy', name: 'Legacy Project', createdAt: 1000 },
      website: { sections: [] },
    };
    const migrated = migrateDocument(v0 as never);
    expect(migrated.meta.schemaVersion).toBe(DOCUMENT_SCHEMA_VERSION);
    expect(migrated.meta.id).toBe('legacy');
    expect(migrated.meta.name).toBe('Legacy Project');
    // All sections are filled from the template.
    expect(migrated.scene).toBeDefined();
    expect(migrated.nodeGraph.nodes).toEqual([]);
  });

  it('preserves stored values while filling defaults', () => {
    const partial = {
      meta: { id: 'p1', name: 'Partial', schemaVersion: 1 },
      website: { sections: [] },
      scene: {
        objects: [
          {
            id: 'obj1',
            type: 'primitive',
            position: { x: 1, y: 2, z: 3 },
            rotation: { x: 0, y: 0, z: 0 },
            scale: { x: 1, y: 1, z: 1 },
            visible: true,
            parent: null,
            params: {},
          },
        ],
        cameras: [],
        lights: [],
        environment: { preset: 'studio', exposure: 2, toneMapping: 'aces' },
      },
      animations: { tracks: [] },
      effects: { instances: [] },
      nodeGraph: { nodes: [], edges: [] },
    };
    const migrated = migrateDocument(partial as never);
    expect(migrated.scene.objects).toHaveLength(1);
    expect(migrated.scene.objects[0].position).toEqual({ x: 1, y: 2, z: 3 });
    expect(migrated.scene.objects[0].kind).toBe('mesh');
    expect(migrated.scene.environment.exposure).toBe(2);
  });

  it('refuses documents with a future schema version', () => {
    const future = { meta: { schemaVersion: 999 } };
    expect(() => migrateDocument(future as never)).toThrow(/newer than this app supports/);
  });
});
