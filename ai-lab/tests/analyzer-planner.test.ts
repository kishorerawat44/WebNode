import { describe, expect, it } from 'vitest';
import { MAX_PROMPT_LENGTH, analyzePrompt, sanitizePrompt } from '../src/analyzer/analyze.ts';
import { ALL_NODES, createRegistry } from '../src/catalog/nodeLab.ts';
import { RECIPE_IDS, planGraph, rankRecipes } from '../src/planner/plan.ts';
import { validateResponse } from '../src/validation/validate.ts';
import { catalog } from './helpers.ts';

describe('prompt analyzer', () => {
  it('detects concepts, amount, speed and axes', () => {
    const i = analyzePrompt('Make a subtle, slow parallax that follows the mouse on the Y axis');
    expect(i.concepts).toEqual(expect.arrayContaining(['mouse', 'parallax', 'follow']));
    expect(i.amount).toBe('subtle');
    expect(i.speed).toBe('slow');
    expect(i.axes).toEqual(['y']);
  });
  it('extracts thresholds, ranges, durations, keys, colours and comparisons', () => {
    expect(analyzePrompt('when scroll passes 75%').threshold).toBe(0.75);
    expect(analyzePrompt('rotate between -20 and 20 degrees').range).toEqual([-20, 20]);
    expect(analyzePrompt('loop every 1500ms').durationSeconds).toBe(1.5);
    expect(analyzePrompt('toggle when the W key is pressed').key).toBe('KeyW');
    expect(analyzePrompt('press the space bar to toggle').key).toBe('Space');
    expect(analyzePrompt('blend red and #00ff00 colours').colors).toEqual(expect.arrayContaining(['#00ff00']));
    expect(analyzePrompt('if the value is below 0.2').comparison).toBe('less');
  });
  it('flags features the catalog does not have', () => {
    const i = analyzePrompt('particles with bloom and a camera shake');
    expect(i.unsupported.map((u) => u.feature)).toEqual(expect.arrayContaining(['Particles', 'Camera']));
  });
  it('sanitizes control characters and limits length', () => {
    expect(sanitizePrompt('a\u0000b\u0007  c\n\nd')).toBe('ab c d');
    expect(analyzePrompt('x'.repeat(5000)).prompt.length).toBe(MAX_PROMPT_LENGTH);
  });
});

describe('graph planner', () => {
  const registry = catalog.registry;
  it('never plans a node type that is not in the registry', () => {
    const prompts = ['parallax mouse', 'scroll fade opacity', 'click random', 'proximity colour', 'colour loop time', 'key W toggle', 'viewport portrait'];
    for (const p of prompts) {
      const plan = planGraph(analyzePrompt(p), registry);
      expect(plan).not.toBeNull();
      for (const n of plan!.graph.nodes) expect(registry.has(n.type)).toBe(true);
    }
  });
  it('every recipe produces a graph that passes full validation', () => {
    const prompts: Record<string, string> = {
      'mouse-parallax': 'mouse parallax on both axes',
      'scroll-opacity': 'fade out opacity on scroll between 20 and 80',
      'scroll-trigger': 'trigger a random value when scroll passes half',
      'scroll-map': 'scale up on scroll with easing and smooth',
      'click-random': 'click to get a random value, released, smooth',
      proximity: 'proximity glow colour, smooth',
      'animated-color': 'animate colour every 3 seconds',
      'interactive-animation': 'mouse driven animation on the y axis',
      'keyboard-switch': 'hold Enter key to show, smooth',
      'viewport-switch': 'responsive viewport value',
      'time-loop': 'loop between 0 and 100 every 3 seconds ping pong with easing',
      conditional: 'if the value is at least 0.3 then 1',
      'smooth-value': 'smooth position value',
    };
    expect(Object.keys(prompts).sort()).toEqual([...RECIPE_IDS].sort());
    for (const [recipe, prompt] of Object.entries(prompts)) {
      const plan = planGraph(analyzePrompt(prompt), registry);
      expect(plan?.recipe, prompt).toBe(recipe);
      const v = validateResponse({ version: 1, graph: plan!.graph, outputs: plan!.outputs, explanation: plan!.title }, catalog);
      expect(v.errors, `${recipe}: ${JSON.stringify(v.errors)}`).toEqual([]);
    }
  });
  it('fills settings from the prompt', () => {
    const plan = planGraph(analyzePrompt('fade in opacity while scrolling from 10% to 40%'), registry)!;
    expect(plan.graph.nodes.find((n) => n.id === 'clamp')?.params).toEqual({ min: 0.1, max: 0.4 });
    const loop = planGraph(analyzePrompt('ping pong loop every 3 seconds'), registry)!;
    expect(loop.graph.nodes.find((n) => n.type === 'animation.loop')?.params).toMatchObject({ duration: 3, mode: 'pingpong' });
  });
  it('returns null for unrelated or unsupported requests', () => {
    expect(planGraph(analyzePrompt('write me a poem'), registry)).toBeNull();
    expect(planGraph(analyzePrompt('play a sound when the camera moves'), registry)).toBeNull();
    expect(rankRecipes(analyzePrompt('hello'))[0]!.score).toBeLessThan(3);
  });
  it('skips recipes whose nodes are missing from the registry', () => {
    const noSmooth = createRegistry(ALL_NODES.filter((d) => d.type !== 'logic.distance'));
    const plan = planGraph(analyzePrompt('proximity to the mouse'), noSmooth);
    expect(plan?.recipe ?? null).not.toBe('proximity');
  });
});
