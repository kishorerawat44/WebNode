import { describe, expect, it } from 'vitest';
import { analyzePrompt } from '../src/analyzer/analyze.ts';
import { buildCatalog, conversionRules, portTypeText } from '../src/catalog/catalog.ts';
import { renderCatalog, renderConnectionRules, renderEntry } from '../src/catalog/context.ts';
import { ALL_NODES, createNodeLibrary, createRegistry } from '../src/catalog/nodeLab.ts';
import { CONCEPT_NODES, selectRelevantNodes } from '../src/catalog/retrieval.ts';
import { catalog } from './helpers.ts';

describe('catalog (built dynamically from the Node Lab registry)', () => {
  it('has one entry per registered node, with nothing invented', () => {
    const registry = createNodeLibrary();
    expect(catalog.entries.map((e) => e.id)).toEqual(registry.list().map((d) => d.type));
    expect(catalog.entries.length).toBe(28);
    expect(catalog.has('logic.mapRange')).toBe(true);
    expect(catalog.has('logic.magicBlend')).toBe(false);
  });

  it('describes ids, names, categories, ports, types, defaults, required inputs, params, ranges, docs', () => {
    const map = catalog.get('logic.mapRange')!;
    expect(map).toMatchObject({ name: 'Map Range', category: 'logic', kind: 'value', typeVersion: 1 });
    expect(map.inputs.find((p) => p.id === 'value')).toMatchObject({ required: true, type: { kind: 'fixed', type: 'float' } });
    expect(map.inputs.find((p) => p.id === 'toMax')).toMatchObject({ required: false, default: 1 });
    expect(map.params.find((p) => p.id === 'interpolation')?.options).toEqual(['linear', 'smoothstep', 'smootherstep']);
    expect(catalog.get('logic.smooth')!.params[0]).toMatchObject({ id: 'halfLife', min: 0.001, max: 10 });
    for (const e of catalog.entries) {
      expect(e.description.length).toBeGreaterThan(5);
      expect(e.whenToUse.length).toBeGreaterThan(5);
      expect(e.example.length).toBeGreaterThan(5);
    }
  });

  it('marks type-selecting settings and param-typed ports', () => {
    const blend = catalog.get('logic.blend')!;
    expect(blend.params.find((p) => p.id === 'valueType')?.requiredInAI).toBe(true);
    expect(blend.params.find((p) => p.id === 'clampFactor')?.requiredInAI).toBe(false);
    expect(portTypeText(blend.outputs[0]!.type)).toBe('valueType: float|vec2|vec3|vec4');
    const split = catalog.get('logic.splitVector')!;
    expect(split.outputs.find((p) => p.id === 'z')?.visibleWhen).toEqual({ param: 'size', in: [3, 4] });
  });

  it('connection rules come from the Node Lab', () => {
    expect(catalog.connection('vec2', 'bool').ok).toBe(false);
    expect(catalog.connection('float', 'bool').reason).toMatch(/Compare/);
    expect(catalog.connection('bool', 'float').ok).toBe(true);
    expect(catalog.connection('trigger', 'bool').ok).toBe(true);
    expect(conversionRules()).toEqual(expect.arrayContaining(['bool → float', 'trigger → float', 'trigger → bool']));
    expect(conversionRules().join()).not.toMatch(/vec2 → bool/);
  });

  it('follows the registry: a smaller registry gives a smaller catalog', () => {
    const small = buildCatalog(createRegistry(ALL_NODES.filter((d) => d.category === 'input')));
    expect(small.entries.every((e) => e.category === 'input')).toBe(true);
    expect(small.has('logic.mapRange')).toBe(false);
  });
});

describe('catalog context rendering', () => {
  it('renders every field the AI needs', () => {
    const text = renderEntry(catalog.get('logic.compare')!);
    expect(text).toMatch(/^- logic\.compare — "Compare" \[category logic, kind value, version 1\]/);
    expect(text).toMatch(/a: float; optional, default 0/);
    expect(text).toMatch(/op \(select\) default "greater"; one of \["greater"/);
    expect(text).toMatch(/epsilon \(number\).*range 0\.\.1/);
    expect(text).toMatch(/use: /);
    expect(text).toMatch(/example: /);
    expect(renderEntry(catalog.get('logic.clamp')!)).toMatch(/value: float; REQUIRED/);
    expect(renderEntry(catalog.get('logic.switch')!)).toMatch(/ALWAYS SET EXPLICITLY/);
    expect(renderEntry(catalog.get('animation.loop')!)).toMatch(/provisional/);
  });
  it('renders connection rules with examples of rejected pairs', () => {
    const rules = renderConnectionRules();
    expect(rules).toMatch(/bool → float/);
    expect(rules).toMatch(/vec2 → bool/);
    expect(rules).toMatch(/at most ONE connection/);
  });
  it('renderCatalog joins entries', () => {
    expect(renderCatalog([catalog.get('logic.not')!, catalog.get('logic.and')!]).match(/^- /gm)).toHaveLength(2);
  });
});

describe('relevant-node retrieval', () => {
  it('selects a small focused set, not the whole catalog', () => {
    const r = selectRelevantNodes(analyzePrompt('subtle mouse parallax'), catalog);
    const ids = r.map((x) => x.entry.id);
    expect(ids).toEqual(expect.arrayContaining(['input.mousePosition', 'logic.splitVector', 'logic.mapRange', 'logic.smooth']));
    expect(ids.length).toBeLessThanOrEqual(10);
    expect(ids).not.toContain('input.keyboard');
  });
  it('always includes planned nodes, even beyond max', () => {
    const planned = ['input.time', 'logic.math', 'logic.mapRange', 'logic.color', 'logic.blend'];
    const r = selectRelevantNodes(analyzePrompt('xyz'), catalog, { plannedTypes: planned, max: 2 });
    expect(r.map((x) => x.entry.id)).toEqual(expect.arrayContaining(planned));
  });
  it('concept map only references real nodes', () => {
    for (const ids of Object.values(CONCEPT_NODES)) for (const id of ids) expect(catalog.has(id)).toBe(true);
  });
});
