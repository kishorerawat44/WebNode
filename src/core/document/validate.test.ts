import { describe, expect, it } from 'vitest';
import { assertValidStructure, DocumentValidationError, findReferenceIssues } from './validate';
import { deserializeDocument, serializeDocument } from './serialize';
import { createElement, createEmptyProject, createMesh } from './factory';
import type { ProjectDocument } from './types';

/** Raw parsed JSON under test: deliberately untyped so it can be corrupted. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = any;

function withDoc(edit: (doc: Raw) => void): string {
  const doc = JSON.parse(serializeDocument(createEmptyProject('V'))) as Raw;
  edit(doc);
  return JSON.stringify(doc);
}

const node = (id: string) => ({ id, type: 'logic.math', typeVersion: 1, category: 'logic', params: {}, position: { x: 0, y: 0 }, collapsed: false });
const object = (id: string, parent: string | null = null) => ({ ...createMesh('box', id, id), parent });

describe('structural validation (load-time)', () => {
  it('accepts a fresh project', () => {
    expect(() => assertValidStructure(createEmptyProject('Ok'))).not.toThrow();
  });

  it.each([
    ['a collection that is not an array', (d: Raw) => (d.scene.objects = {}), /scene\.objects must be an array/],
    ['an entity without an id', (d: Raw) => d.nodeGraph.nodes.push({ ...node('x'), id: '' }), /nodeGraph\.nodes\[0\]\.id must be a non-empty string/],
    ['duplicate ids', (d: Raw) => d.nodeGraph.nodes.push(node('n1'), node('n1')), /nodeGraph\.nodes\[1\]\.id "n1" is a duplicate/],
    ['a non-numeric position', (d: Raw) => d.scene.objects.push({ ...object('o'), position: { x: 'a', y: 0, z: 0 } }), /scene\.objects\[0\]\.position\.x must be a finite number/],
    ['a non-object entity', (d: Raw) => d.website.pages[0].elements.push('section'), /website\.pages\[0\]\.elements\[0\] must be an object/],
    ['a meta that is a string', (d: Raw) => (d.meta = 'x'), /meta must be an object/],
    ['a non-string name', (d: Raw) => (d.meta.name = 42), /meta\.name must be a string/],
    ['children that are not ids', (d: Raw) => d.website.pages[0].elements.push({ ...createElement('text', 's'), children: [1] }), /children must be an array of ids/],
    ['an unknown element type', (d: Raw) => d.website.pages[0].elements.push({ ...createElement('text', 's'), type: 'blink' }), /elements\[0\]\.type must be one of/],
    ['an unknown keyframe easing', (d: Raw) => d.animations.tracks.push({ id: 't', targetId: 'x', property: 'position.x', visible: true, locked: false, keyframes: [{ id: 'k', time: 0, value: 0, interpolation: 'bouncy' }] }), /interpolation must be one of/],
    ['a material with a bad opacity', (d: Raw) => d.scene.objects.push({ ...object('o'), material: { ...object('o').material, opacity: 'x' } }), /material\.opacity must be a finite number/],
    ['a missing assets section', (d: Raw) => delete d.assets, /missing required section "assets"/],
    ['an invalid parent', (d: Raw) => d.scene.objects.push(object('o', 5 as never)), /parent must be an object id or null/],
  ])('rejects %s', (_label, edit, message) => {
    expect(() => deserializeDocument(withDoc(edit))).toThrow(message);
  });

  it('reports every problem but summarises the message', () => {
    const json = withDoc((d) => {
      d.nodeGraph.nodes = [{}, {}, {}, {}, {}];
    });
    try {
      deserializeDocument(json);
      throw new Error('expected failure');
    } catch (error) {
      expect(error).toBeInstanceOf(DocumentValidationError);
      expect((error as DocumentValidationError).problems).toHaveLength(5);
      expect((error as Error).message).toMatch(/and 2 more/);
    }
  });
});

describe('reference checks (non-fatal)', () => {
  const load = (edit: (d: Raw) => void): ProjectDocument => deserializeDocument(withDoc(edit));

  it('finds no issues in a consistent document', () => {
    const doc = load((d) => {
      d.nodeGraph.nodes.push(node('a'), node('b'));
      d.nodeGraph.edges.push({ id: 'e', source: 'a', target: 'b', sourcePort: 'out', targetPort: 'in' });
      d.scene.objects.push(object('root'), object('child', 'root'));
      d.animations.tracks.push({ id: 't', targetId: 'child', property: 'position.x', keyframes: [], visible: true, locked: false });
    });
    expect(findReferenceIssues(doc)).toEqual([]);
  });

  it('reports missing assets, bad element references and a missing active camera', () => {
    const doc = load((d) => {
      d.scene.objects.push({ ...object('m'), material: { ...object('m').material, map: 'asset_gone' } });
      d.scene.activeCameraId = 'cam_gone';
      d.website.pages[0].root.push('el_gone');
    });
    const messages = findReferenceIssues(doc).map((i) => i.message);
    expect(messages).toEqual([
      'Object “m” uses a missing asset “asset_gone”',
      'Active camera “cam_gone” does not exist',
      'Page “Home” references a missing element “el_gone”',
    ]);
  });

  it('loads documents with dangling references and reports them', () => {
    const doc = load((d) => {
      d.nodeGraph.nodes.push(node('a'));
      d.nodeGraph.edges.push({ id: 'e1', source: 'a', target: 'ghost', sourcePort: 'out', targetPort: 'in' });
      d.scene.objects.push(object('orphan', 'missing'));
      d.animations.tracks.push({ id: 't1', targetId: 'nothing', property: 'x', keyframes: [], visible: true, locked: false });
    });
    const messages = findReferenceIssues(doc).map((i) => i.message);
    expect(messages).toEqual([
      'Connection “e1” target node “ghost” does not exist',
      'Object “orphan” has a missing parent “missing”',
      'Track “t1” targets a missing entity “nothing”',
    ]);
  });

  it('detects parent cycles without looping forever', () => {
    const doc = load((d) => {
      d.scene.objects.push(object('a', 'b'), object('b', 'a'));
    });
    const issues = findReferenceIssues(doc);
    expect(issues).toHaveLength(2);
    expect(issues[0].message).toMatch(/parent cycle/);
  });
});
