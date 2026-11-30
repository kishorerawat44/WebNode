import { describe, expect, it } from 'vitest';
import { NODEWEB_NODES, createAppRegistry, nodeRegistry } from './registry';
import { APP_NODES } from './nodes';
import { GraphController } from './graphController';
import { checkConnection, connectPorts, copyGraphItems, createGraphNode, pasteGraphItems, pruneInvalidEdges, removeGraphItems } from './graphOps';
import { createAppInput } from './appInput';
import { createEmptyProject, createCamera, createMesh } from '../core/document/factory';
import type { NodeGraph, ProjectDocument } from '../core/document/types';
import { SceneRuntime } from '../runtime/sceneRuntime';
import { EASINGS, evaluateTimeline, sampleTrack, timelineTime } from '../runtime/timeline';
import { linearToHex, readProperty, resolveObject, writeProperty } from '../runtime/properties';
import { ALL_NODES, createInput } from './lab';

const graph = (): NodeGraph => ({ nodes: [], edges: [], comments: [] });

function connect(g: NodeGraph, s: string, sp: string, t: string, tp: string) {
  const r = connectPorts(g, s, sp, t, tp);
  if (!('source' in r)) throw new Error(`connect failed: ${r.message}`);
}

describe('node registry', () => {
  it('registers every Node Lab node plus the app nodes', () => {
    const reg = createAppRegistry();
    expect(reg.list()).toHaveLength(ALL_NODES.length + APP_NODES.length);
    expect(NODEWEB_NODES.length).toBe(37);
    for (const def of APP_NODES) expect(reg.has(def.type)).toBe(true);
  });

  it('searches across lab and app nodes', () => {
    const types = nodeRegistry().search('click').map((d) => d.type);
    expect(types).toContain('input.mouseClick');
    expect(types).toContain('input.objectPointer');
  });
});

describe('graph operations', () => {
  it('validates typed connections and rejects cycles and self loops', () => {
    const g = graph();
    g.nodes.push(createGraphNode('logic.math', {}, undefined, 'a'), createGraphNode('logic.math', {}, undefined, 'b'));
    g.nodes.push(createGraphNode('logic.color', {}, undefined, 'c'));
    expect(checkConnection(g, 'a', 'result', 'b', 'a').ok).toBe(true);
    expect(checkConnection(g, 'a', 'result', 'a', 'a').problem).toBe('self');
    expect(checkConnection(g, 'c', 'color', 'a', 'a').problem).toBe('type-mismatch');
    expect(checkConnection(g, 'a', 'nope', 'b', 'a').problem).toBe('unknown-port');
    connect(g, 'a', 'result', 'b', 'a');
    expect(checkConnection(g, 'b', 'result', 'a', 'b').problem).toBe('cycle');
  });

  it('replaces an existing connection into the same input (one wire per input)', () => {
    const g = graph();
    g.nodes.push(...['a', 'b', 'c'].map((id) => createGraphNode('logic.math', {}, undefined, id)));
    connect(g, 'a', 'result', 'c', 'a');
    connect(g, 'b', 'result', 'c', 'a');
    expect(g.edges).toHaveLength(1);
    expect(g.edges[0].source).toBe('b');
  });

  it('copies/pastes with fresh ids and internal edges only; removes nodes with their edges', () => {
    const g = graph();
    g.nodes.push(...['a', 'b', 'c'].map((id) => createGraphNode('logic.math', {}, { x: 0, y: 0 }, id)));
    connect(g, 'a', 'result', 'b', 'a');
    connect(g, 'b', 'result', 'c', 'a');
    const clip = copyGraphItems(g, ['a', 'b']);
    expect(clip.edges).toHaveLength(1);
    const ids = pasteGraphItems(g, clip);
    expect(ids).toHaveLength(2);
    expect(g.nodes).toHaveLength(5);
    expect(g.edges).toHaveLength(3);
    expect(g.nodes.find((n) => n.id === ids[0])?.position).toEqual({ x: 40, y: 40 });
    removeGraphItems(g, ['b']);
    expect(g.edges.filter((e) => e.source === 'b' || e.target === 'b')).toEqual([]);
  });

  it('prunes edges made invalid by a type-changing setting', () => {
    const g = graph();
    g.nodes.push(createGraphNode('logic.math', {}, undefined, 'm'), createGraphNode('logic.blend', { valueType: 'float' }, undefined, 'b'));
    connect(g, 'm', 'result', 'b', 'a');
    g.nodes[1].params.valueType = 'vec4';
    pruneInvalidEdges(g);
    // float → vec4 is not allowed without broadcast on Blend.a, so the wire is removed.
    expect(g.edges.length).toBeLessThanOrEqual(1);
  });
});

function sceneDoc(): ProjectDocument {
  const doc = createEmptyProject('Engine');
  doc.scene.objects.push(createMesh('box', 'Cube', 'cube'), createCamera('Camera', 'cam'));
  return doc;
}

describe('workflow 2 — a node graph changes an object', () => {
  it('Number → Set Property drives the cube position without touching the document', () => {
    const doc = sceneDoc();
    const g = doc.nodeGraph;
    g.nodes.push(createGraphNode('logic.number', { value: 2.5 }, undefined, 'n'));
    g.nodes.push(createGraphNode('output.setProperty', { object: 'cube', property: 'position.y' }, undefined, 's'));
    connect(g, 'n', 'value', 's', 'value');
    const rt = new SceneRuntime(doc);
    const { overrides } = rt.frame(1 / 60);
    expect(overrides.get('cube')?.get('position.y')).toBe(2.5);
    expect(doc.scene.objects[0].position.y).toBe(0);
    expect(resolveObject(doc.scene.objects[0], overrides.get('cube')).position.y).toBe(2.5);
  });

  it('Time → Combine Vector → Set Transform animates every frame', () => {
    const doc = sceneDoc();
    const g = doc.nodeGraph;
    g.nodes.push(createGraphNode('input.time', {}, undefined, 't'));
    g.nodes.push(createGraphNode('logic.combineVector', {}, undefined, 'v'));
    g.nodes.push(createGraphNode('output.setTransform', { object: 'cube', target: 'rotation' }, undefined, 's'));
    connect(g, 't', 'seconds', 'v', 'y');
    connect(g, 'v', 'vector', 's', 'vector');
    const rt = new SceneRuntime(doc);
    // Time clamps its delta to 0.1 s per frame (Node Lab), so use 20 × 50 ms.
    for (let i = 0; i < 19; i++) rt.frame(0.05);
    const last = rt.frame(0.05).overrides.get('cube')?.get('rotation.y') as number;
    expect(last).toBeCloseTo(1, 5);
  });
});

describe('workflow 6 — clicking an object rotates it', () => {
  it('Object Pointer → Random → Smooth → Set Property(rotation.y)', () => {
    const doc = sceneDoc();
    const g = doc.nodeGraph;
    g.nodes.push(createGraphNode('input.objectPointer', { object: 'cube' }, undefined, 'p'));
    g.nodes.push(createGraphNode('logic.random', { min: 1, max: 6, seed: 7 }, undefined, 'r'));
    g.nodes.push(createGraphNode('logic.smooth', { halfLife: 0.05 }, undefined, 'sm'));
    g.nodes.push(createGraphNode('output.setProperty', { object: 'cube', property: 'rotation.y' }, undefined, 'out'));
    connect(g, 'p', 'clicked', 'r', 'resample');
    connect(g, 'r', 'value', 'sm', 'target');
    connect(g, 'sm', 'value', 'out', 'value');
    const rt = new SceneRuntime(doc);
    rt.playing = true;
    for (let i = 0; i < 60; i++) rt.frame(1 / 60);
    const before = rt.frame(1 / 60).overrides.get('cube')?.get('rotation.y') as number;
    // Click on another object: no change.
    rt.frame(1 / 60, { objects: { clicked: ['cam'], hovered: null, pressed: null } });
    for (let i = 0; i < 60; i++) rt.frame(1 / 60);
    expect(rt.frame(1 / 60).overrides.get('cube')?.get('rotation.y')).toBeCloseTo(before, 5);
    // Click the cube: a new random target, smoothly approached.
    rt.frame(1 / 60, { objects: { clicked: ['cube'], hovered: 'cube', pressed: null } });
    const mid = rt.frame(1 / 60).overrides.get('cube')?.get('rotation.y') as number;
    for (let i = 0; i < 120; i++) rt.frame(1 / 60);
    const after = rt.frame(1 / 60).overrides.get('cube')?.get('rotation.y') as number;
    expect(after).not.toBeCloseTo(before, 3);
    expect(Math.abs(mid - before)).toBeLessThan(Math.abs(after - before)); // smooth, not a jump
    expect(after).toBeGreaterThanOrEqual(1);
    expect(after).toBeLessThanOrEqual(6);
  });
});

describe('workflow 7 — scroll moves the camera', () => {
  it('Scroll Progress → Map Range → Set Property(camera position.z)', () => {
    const doc = sceneDoc();
    const g = doc.nodeGraph;
    g.nodes.push(createGraphNode('input.scrollProgress', {}, undefined, 'sp'));
    g.nodes.push(createGraphNode('logic.mapRange', { toMin: 8, toMax: 2 }, undefined, 'mr'));
    g.nodes.push(createGraphNode('output.setProperty', { object: 'cam', property: 'position.z' }, undefined, 'out'));
    connect(g, 'sp', 'progress', 'mr', 'value');
    connect(g, 'mr', 'result', 'out', 'value');
    const rt = new SceneRuntime(doc);
    const at = (top: number) =>
      rt.frame(1 / 60, { input: createInput({ scroll: { top, scrollHeight: 2000, clientHeight: 1000 } }) }).overrides.get('cam')?.get('position.z');
    expect(at(0)).toBeCloseTo(8);
    expect(at(500)).toBeCloseTo(5);
    expect(at(1000)).toBeCloseTo(2);
  });
});

describe('app nodes', () => {
  it('Timer fires on its interval and Toggle flips on each trigger', () => {
    const doc = sceneDoc();
    const g = doc.nodeGraph;
    g.nodes.push(createGraphNode('input.timer', { interval: 0.5 }, undefined, 'tm'));
    g.nodes.push(createGraphNode('logic.toggle', {}, undefined, 'tg'));
    g.nodes.push(createGraphNode('output.setVisible', { object: 'cube' }, undefined, 'sv'));
    connect(g, 'tm', 'tick', 'tg', 'toggle');
    connect(g, 'tg', 'on', 'sv', 'visible');
    const c = new GraphController(g);
    const vis = () => c.step(0.25, createAppInput()).get('cube')?.get('visible');
    expect(vis()).toBe(0);
    expect(vis()).toBe(1); // 0.5 s → tick → on
    expect(vis()).toBe(1);
    expect(vis()).toBe(0); // 1.0 s → tick → off
  });

  it('Object Transform reads keyframed base values; Timeline Time reports the playhead', () => {
    const doc = sceneDoc();
    doc.animations.tracks.push({
      id: 't', targetId: 'cube', property: 'position.x', visible: true, locked: false,
      keyframes: [{ id: 'k1', time: 0, value: 0, interpolation: 'linear' }, { id: 'k2', time: 2, value: 4, interpolation: 'linear' }],
    });
    const g = doc.nodeGraph;
    g.nodes.push(createGraphNode('d3.objectTransform', { object: 'cube' }, undefined, 'ot'));
    g.nodes.push(createGraphNode('logic.splitVector', {}, undefined, 'sv'));
    g.nodes.push(createGraphNode('output.setProperty', { object: 'cam', property: 'position.x' }, undefined, 'o'));
    g.nodes.push(createGraphNode('animation.timelineTime', {}, undefined, 'tt'));
    g.nodes.push(createGraphNode('output.setProperty', { object: 'cam', property: 'camera.fov' }, undefined, 'o2'));
    connect(g, 'ot', 'position', 'sv', 'vector');
    connect(g, 'sv', 'x', 'o', 'value');
    connect(g, 'tt', 'progress', 'o2', 'value');
    const rt = new SceneRuntime(doc);
    rt.seek(1);
    const ov = rt.frame(0).overrides;
    expect(ov.get('cube')?.get('position.x')).toBeCloseTo(2);
    expect(ov.get('cam')?.get('position.x')).toBeCloseTo(2);
    expect(ov.get('cam')?.get('camera.fov')).toBeCloseTo(0.2);
  });

  it('Set Color converts linear RGBA to sRGB hex', () => {
    expect(linearToHex([1, 0, 0, 1])).toBe('#ff0000');
    expect(linearToHex([0.2158605, 0.2158605, 0.2158605, 1])).toBe('#808080');
    const doc = sceneDoc();
    doc.nodeGraph.nodes.push(createGraphNode('logic.color', { color: '#3366cc' }, undefined, 'c'));
    doc.nodeGraph.nodes.push(createGraphNode('output.setColor', { object: 'cube' }, undefined, 'sc'));
    connect(doc.nodeGraph, 'c', 'color', 'sc', 'color');
    expect(new SceneRuntime(doc).frame(0).overrides.get('cube')?.get('material.color')).toBe('#3366cc');
  });
});

describe('debug data', () => {
  it('records per-node timing, outputs and diagnostics; cycles are reported, not run', () => {
    const g = graph();
    g.nodes.push(createGraphNode('logic.number', { value: 3 }, undefined, 'n'));
    g.nodes.push(createGraphNode('logic.math', {}, undefined, 'a'), createGraphNode('logic.math', {}, undefined, 'b'));
    g.edges.push({ id: 'e1', source: 'a', sourcePort: 'result', target: 'b', targetPort: 'a' });
    g.edges.push({ id: 'e2', source: 'b', sourcePort: 'result', target: 'a', targetPort: 'a' });
    const c = new GraphController(g);
    c.step(1 / 60, createAppInput());
    expect(c.outputs('n')).toEqual({ value: 3 });
    expect(c.nodeTime('n')).toBeGreaterThanOrEqual(0);
    expect(c.frameStats().evaluated).toContain('n');
    expect(c.rejectedEdges().size).toBeGreaterThan(0);
    expect(c.diagnostics().some((d) => d.severity === 'error')).toBe(true);
    expect(c.isActive('a')).toBe(false);
  });

  it('keeps node state across graph edits (setGraph) and resets on reset()', () => {
    const g = graph();
    g.nodes.push(createGraphNode('input.timer', { interval: 1 }, undefined, 'tm'));
    const c = new GraphController(g);
    for (let i = 0; i < 3; i++) c.step(1, createAppInput());
    expect(c.outputs('tm')?.count).toBe(3);
    const edited = structuredClone(g);
    edited.nodes[0].position = { x: 50, y: 0 };
    c.setGraph(edited);
    c.step(1, createAppInput());
    expect(c.outputs('tm')?.count).toBe(4);
    c.reset();
    c.step(0.1, createAppInput());
    expect(c.outputs('tm')?.count).toBe(0);
  });
});

describe('timeline engine', () => {
  const track = {
    id: 't', targetId: 'cube', property: 'position.x', visible: true, locked: false,
    keyframes: [
      { id: 'b', time: 2, value: 10, interpolation: 'linear' as const },
      { id: 'a', time: 0, value: 0, interpolation: 'ease-in' as const },
    ],
  };

  it('samples with easing, holds before the first and after the last key', () => {
    expect(sampleTrack(track, -1)).toBe(0);
    expect(sampleTrack(track, 1)).toBeCloseTo(2.5); // ease-in: 0.5² × 10
    expect(sampleTrack(track, 5)).toBe(10);
    expect(sampleTrack({ ...track, keyframes: [] }, 1)).toBeUndefined();
  });

  it('every easing maps 0 → 0 and 1 → 1 (step holds)', () => {
    for (const [name, fn] of Object.entries(EASINGS)) {
      expect(fn(0)).toBeCloseTo(0);
      if (name !== 'step') expect(fn(1)).toBeCloseTo(1);
    }
  });

  it('loops or clamps time and skips disabled tracks', () => {
    const anim = { duration: 4, fps: 30, loop: true, autoplay: true, tracks: [track] };
    expect(timelineTime(anim, 9)).toBeCloseTo(1);
    expect(timelineTime({ ...anim, loop: false }, 9)).toBe(4);
    expect(evaluateTimeline(anim, 2).get('cube')?.get('position.x')).toBe(10);
    expect(evaluateTimeline({ ...anim, tracks: [{ ...track, visible: false }] }, 2).size).toBe(0);
  });

  it('SceneRuntime plays keyframes over time and node values win over keyframes', () => {
    const doc = sceneDoc();
    doc.animations = { duration: 2, fps: 30, loop: false, autoplay: true, tracks: [track] };
    const rt = new SceneRuntime(doc);
    rt.playing = true;
    rt.frame(0.25);
    rt.frame(0.25);
    rt.frame(0.25);
    expect(rt.frame(0.25).overrides.get('cube')?.get('position.x')).toBeCloseTo(2.5);
    for (let i = 0; i < 10; i++) rt.frame(0.25);
    expect(rt.playing).toBe(false); // non-looping timeline stops at the end
    expect(rt.time()).toBe(2);

    doc.nodeGraph.nodes.push(createGraphNode('logic.number', { value: -1 }, undefined, 'n'));
    doc.nodeGraph.nodes.push(createGraphNode('output.setProperty', { object: 'cube', property: 'position.x' }, undefined, 's'));
    connect(doc.nodeGraph, 'n', 'value', 's', 'value');
    rt.setDocument(structuredClone(doc));
    expect(rt.frame(0).overrides.get('cube')?.get('position.x')).toBe(-1);
  });

  it('property helpers read and write nested values safely', () => {
    const cube = createMesh('box', 'C', 'c');
    writeProperty(cube, 'material.opacity', 0.4);
    writeProperty(cube, 'scale.uniform', 2);
    writeProperty(cube, 'visible', 0.2);
    writeProperty(cube, 'light.intensity', 5); // not a light: ignored
    writeProperty(cube, 'position.x', Number.NaN); // ignored
    expect(readProperty(cube, 'material.opacity')).toBe(0.4);
    expect(cube.scale).toEqual({ x: 2, y: 2, z: 2 });
    expect(cube.visible).toBe(false);
    expect(readProperty(cube, 'light.intensity')).toBeUndefined();
    expect(cube.position.x).toBe(0);
  });
});
