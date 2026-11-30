import { describe, expect, it } from 'vitest';
import {
  createRegistry,
  DuplicateNodeTypeError,
  InvalidNodeDefinitionError,
  validateDefinition,
} from '../../src/core/registry.ts';
import { defineNode } from '../../src/core/types.ts';
import { ALL_NODES, NODE_ENTRIES } from '../../src/nodes/index.ts';
import { library } from '../helpers.ts';

const valid = defineNode({
  type: 'logic.testNode',
  typeVersion: 1,
  category: 'logic',
  kind: 'value',
  label: 'Test',
  description: 'Test node.',
  icon: 'box',
  inputs: [{ id: 'a', label: 'A', type: 'float', default: 0 }],
  outputs: [{ id: 'out', label: 'Out', type: 'float' }],
  params: [],
  docs: { whenToUse: 'tests', example: 'tests' },
  evaluate: (_c, i) => ({ outputs: { out: i.a as number } }),
});

describe('node registry', () => {
  it('registers, retrieves and lists nodes', () => {
    const r = createRegistry([valid]);
    expect(r.has('logic.testNode')).toBe(true);
    expect(r.get('logic.testNode')?.label).toBe('Test');
    expect(r.list()).toHaveLength(1);
    expect(r.versionOf('logic.testNode')).toBe(1);
    expect(r.get('logic.nope')).toBeUndefined();
  });

  it('rejects duplicate type ids', () => {
    const r = createRegistry([valid]);
    expect(() => r.register(valid)).toThrow(DuplicateNodeTypeError);
  });

  it('rejects invalid definitions with every problem listed', () => {
    const bad = {
      ...valid,
      type: 'Bad Type',
      typeVersion: 0,
      outputs: [],
      inputs: [
        { id: 'a', label: 'A', type: 'float' as const, required: true, default: 1 },
        { id: 'a', label: 'A2', type: 'wat' as never },
      ],
      docs: { whenToUse: '', example: '' },
    };
    const text = validateDefinition(bad).join('\n');
    expect(text).toMatch(/type must look like/);
    expect(text).toMatch(/typeVersion/);
    expect(text).toMatch(/duplicate input id/);
    expect(text).toMatch(/unknown port type/);
    expect(text).toMatch(/required inputs cannot have an inline default/);
    expect(text).toMatch(/at least one output/);
    expect(text).toMatch(/docs/);
    expect(() => createRegistry([bad])).toThrow(InvalidNodeDefinitionError);
  });

  it('catches param, select and inline-id problems', () => {
    const text = validateDefinition({
      ...valid,
      inputs: [{ id: 'mode', label: 'M', type: { param: 'missing', map: {} } }],
      params: [
        { id: 'mode', label: 'Mode', control: 'select', default: 'x', options: [{ value: 'y', label: 'Y' }] },
        { id: 'n', label: 'N', control: 'number', default: 5, min: 0, max: 1 },
        { id: 'c', label: 'C', control: 'color', default: 'red' },
      ],
    }).join('\n');
    expect(text).toMatch(/not a select param/);
    expect(text).toMatch(/default is not one of the options/);
    expect(text).toMatch(/default above max/);
    expect(text).toMatch(/#rrggbb/);
    expect(text).toMatch(/collides with a param/);
  });

  it('enforces input nodes having no inputs and versioned nodes having migrate()', () => {
    const text = validateDefinition({ ...valid, type: 'input.x', category: 'input', typeVersion: 2 }).join('\n');
    expect(text).toMatch(/input nodes have no inputs/);
    expect(text).toMatch(/requires migrate/);
  });

  it('searches label, type, keywords and port labels; filters by category', () => {
    expect(library.search('remap').map((d) => d.type)).toContain('logic.mapRange');
    expect(library.search('scroll progress').map((d) => d.type)).toContain('input.scrollProgress');
    expect(library.search('')).toHaveLength(ALL_NODES.length);
    expect(library.search('zzzz-nothing')).toEqual([]);
    expect(library.byCategory('input').every((d) => d.category === 'input')).toBe(true);
    expect(library.byCategory('animation').map((d) => d.type)).toEqual([
      'animation.animationProgress',
      'animation.easing',
      'animation.loop',
    ]);
  });

  it('exports function-free metadata', () => {
    const meta = library.exportMetadata();
    expect(meta).toHaveLength(ALL_NODES.length);
    expect(JSON.stringify(meta)).not.toMatch(/function|=>/);
    expect(meta.find((m) => m.type === 'animation.loop')?.provisional).toMatch(/LD-6/);
  });
});

describe('the implemented library', () => {
  it('every definition is valid and type ids are unique', () => {
    for (const def of ALL_NODES) expect(validateDefinition(def), def.type).toEqual([]);
    expect(new Set(ALL_NODES.map((d) => d.type)).size).toBe(ALL_NODES.length);
  });

  it('every node folder is unique', () => {
    expect(new Set(NODE_ENTRIES.map((e) => e.folder)).size).toBe(NODE_ENTRIES.length);
  });
});
