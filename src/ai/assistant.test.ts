/**
 * AI assistant pipeline (offline, mock provider): generation through the
 * AI Lab with the app catalog, repair, rejection of invented node types,
 * object binding, output sinks and apply modes.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject, createMesh } from '../core/document/factory';
import type { ProjectDocument } from '../core/document/types';
import { createGraphNode } from '../engine/graphOps';
import { SceneRuntime } from '../runtime/sceneRuntime';
import { createMockProvider } from './aiLab';
import { appCatalog, applyProposal, previewValues, runAssistant, toProposal } from './assistant';
import { createProvider, resetAISettingsForTests, testConnection, useAISettings } from './aiSettings';

function doc(): ProjectDocument {
  const d = createEmptyProject('AI');
  d.scene.objects.push(createMesh('box', 'Cube', 'cube'));
  return d;
}

beforeEach(() => resetAISettingsForTests());

describe('assistant pipeline', () => {
  it('uses the app registry as catalog (includes app nodes)', () => {
    const ids = appCatalog().entries.map((e) => e.id);
    expect(ids).toContain('output.setProperty');
    expect(ids).toContain('logic.math');
  });

  it('generates a validated proposal with the mock provider and applies it with a bound sink', async () => {
    const d = doc();
    const run = await runAssistant('On click, tilt the card to a random rotation between -15 and 15 degrees and smooth it.', d, createMockProvider());
    expect(run.stages.map((s) => s.id)).toEqual(['intent', 'plan', 'generate', 'repair', 'validate', 'preview']);
    expect(run.errors).toEqual([]);
    const p = run.proposal!;
    expect(p.nodes.length).toBeGreaterThan(0);
    expect(p.sinks.length + p.bindings.length).toBeGreaterThan(0);
    expect(previewValues(p).length).toBe(p.sinks.length);
    const bindings = Object.fromEntries(p.bindings.map((b) => [b.nodeId, 'cube']));
    const sinks = Object.fromEntries(p.sinks.map((_s, i) => [i, { object: 'cube', property: 'rotation.y' }]));
    const ids = applyProposal(d, p, { mode: 'add', bindings, sinks, origin: { x: 100, y: 100 } });
    expect(d.nodeGraph.nodes.map((n) => n.id)).toEqual(ids);
    const rt = new SceneRuntime(d);
    rt.playing = true;
    let v: unknown;
    for (let i = 0; i < 60; i++) v = rt.frame(1 / 60).overrides.get('cube')?.get('rotation.y');
    expect(typeof v).toBe('number');
  });

  it('repairs a faulty first answer', async () => {
    const run = await runAssistant('On click, tilt the card to a random rotation between -15 and 15 degrees and smooth it.', doc(), createMockProvider({ faults: ['wrong-port'] }));
    expect(run.result.details.repaired).toBe(true);
    expect(run.proposal).not.toBeNull();
  });

  it('never proposes a graph with invented node types', async () => {
    const bad = JSON.stringify({
      version: 1,
      graph: { nodes: [{ id: 'a', type: 'magic.teleport', params: {} }], edges: [] },
      outputs: [{ nodeId: 'a', port: 'x', label: 'x' }],
      explanation: 'x',
    });
    const run = await runAssistant('On click, tilt the card to a random rotation between -15 and 15 degrees and smooth it.', doc(), createMockProvider({ script: [bad] }));
    expect(run.proposal).toBeNull();
    expect(run.errors.join(' ')).toMatch(/magic\.teleport/);
    expect(run.stages.find((s) => s.id === 'validate')!.status).toBe('failed');
  });

  it('requires object bindings, and only replaces the graph when asked', async () => {
    const d = doc();
    d.nodeGraph.nodes.push(createGraphNode('logic.number', {}, { x: 0, y: 0 }, 'keep'));
    const envelope = {
      format: 'nodeweb-ai-lab/graph' as const,
      version: 1,
      graph: { nodes: [{ id: 'n', type: 'output.setVisible', typeVersion: 1, category: 'output' as const, params: { object: '' }, position: { x: 0, y: 0 }, collapsed: false }], edges: [] },
      outputs: [],
      meta: { title: 't', prompt: 'p', provider: 'mock', recipe: null },
    };
    const p = toProposal(envelope);
    expect(p.bindings).toHaveLength(1);
    expect(() => applyProposal(structuredClone(d), p, { mode: 'add', bindings: {}, sinks: {}, origin: { x: 0, y: 0 } })).toThrow(/Choose a scene object/);
    const added = structuredClone(d);
    applyProposal(added, p, { mode: 'add', bindings: { [p.nodes[0].id]: 'cube' }, sinks: {}, origin: { x: 0, y: 0 } });
    expect(added.nodeGraph.nodes.map((n) => n.id)).toContain('keep');
    expect(added.nodeGraph.nodes.find((n) => n.type === 'output.setVisible')!.params.object).toBe('cube');
    const replaced = structuredClone(d);
    applyProposal(replaced, p, { mode: 'replace', bindings: { [p.nodes[0].id]: 'cube' }, sinks: {}, origin: { x: 0, y: 0 } });
    expect(replaced.nodeGraph.nodes.map((n) => n.id)).not.toContain('keep');
  });
});

describe('AI settings', () => {
  it('keeps the API key out of storage unless remembered', () => {
    useAISettings.getState().update({ provider: 'openai-compatible', apiKey: 'sk-secret', model: 'm' });
    expect(localStorage.getItem('nodeweb.ai.settings')).not.toContain('sk-secret');
    useAISettings.getState().update({ rememberKey: true });
    expect(localStorage.getItem('nodeweb.ai.settings')).toContain('sk-secret');
    expect(() => createProvider({ provider: 'ollama', model: 'x', baseUrl: 'ftp://x', apiKey: '', rememberKey: false })).toThrow(/http/);
  });

  it('tests the mock connection offline and reports unreachable servers', async () => {
    expect((await testConnection({ provider: 'mock', model: '', baseUrl: '', apiKey: '', rememberKey: false })).ok).toBe(true);
    const r = await testConnection({ provider: 'ollama', model: 'x', baseUrl: 'http://127.0.0.1:9', apiKey: '', rememberKey: false });
    expect(r.ok).toBe(false);
  });
});
