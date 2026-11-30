/**
 * Phase F interaction templates, run through the real SceneRuntime and the
 * editor's play-mode input bridge (pointer, scroll, keyboard, objects).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createCamera, createEmptyProject, createMesh } from '../core/document/factory';
import type { ProjectDocument } from '../core/document/types';
import { SceneRuntime } from '../runtime/sceneRuntime';
import { editorRuntime } from '../runtime/editorRuntime';
import { useEditorStore } from '../core/store/editorStore';
import { insertTemplate, TEMPLATES, templateTargets } from './templates';
import { GraphController } from './graphController';
import { createAppInput } from './appInput';
import { createInput } from './lab';

function doc(): ProjectDocument {
  const d = createEmptyProject('Templates');
  d.scene.objects.push(createMesh('box', 'Cube', 'cube'), createCamera('Camera', 'cam'));
  return d;
}

const value = (rt: SceneRuntime, id: string, path: string, dt = 1 / 60, extra = {}) => rt.frame(dt, extra).overrides.get(id)?.get(path);

describe('interaction templates', () => {
  it('every template inserts a valid, fully connected graph with an explanatory comment', () => {
    for (const t of TEMPLATES) {
      const d = doc();
      const target = templateTargets(d, t.target)[0];
      const ids = insertTemplate(d, t.id, target.id, { x: 0, y: 0 });
      expect(ids.length).toBe(d.nodeGraph.nodes.length + 1);
      expect(d.nodeGraph.comments).toHaveLength(1);
      expect(d.nodeGraph.edges.length).toBeGreaterThan(0);
      const c = new GraphController(d.nodeGraph);
      c.step(1 / 60, createAppInput());
      expect(c.rejectedEdges().size, t.id).toBe(0);
      expect(c.diagnostics().filter((x) => x.severity === 'error'), t.id).toEqual([]);
    }
    expect(() => insertTemplate(doc(), 'scroll-camera', 'cube', { x: 0, y: 0 })).toThrow(/valid target/);
  });

  it('click → trigger → random → smooth → rotation', () => {
    const d = doc();
    insertTemplate(d, 'click-spin', 'cube', { x: 0, y: 0 });
    const rt = new SceneRuntime(d);
    rt.playing = true;
    const start = value(rt, 'cube', 'rotation.y') as number;
    rt.frame(1 / 60, { objects: { clicked: ['cube'], hovered: 'cube', pressed: 'cube' } });
    rt.frame(1 / 60, { objects: { clicked: [], hovered: 'cube', pressed: null } });
    const early = value(rt, 'cube', 'rotation.y') as number;
    for (let i = 0; i < 180; i++) rt.frame(1 / 60);
    const settled = value(rt, 'cube', 'rotation.y') as number;
    expect(settled).not.toBeCloseTo(start, 2);
    expect(Math.abs(early - start)).toBeLessThan(Math.abs(settled - start));
    expect(settled).toBeGreaterThanOrEqual(0);
    expect(settled).toBeLessThanOrEqual(6.283);
  });

  it('scroll → map range → camera position', () => {
    const d = doc();
    insertTemplate(d, 'scroll-camera', 'cam', { x: 0, y: 0 });
    const rt = new SceneRuntime(d);
    const at = (top: number) => value(rt, 'cam', 'position.z', 1 / 60, { input: createInput({ scroll: { top, scrollHeight: 2000, clientHeight: 1000 } }) });
    expect(at(0)).toBeCloseTo(8);
    expect(at(1000)).toBeCloseTo(3);
    const mid = at(500) as number;
    expect(mid).toBeGreaterThan(3);
    expect(mid).toBeLessThan(8);
  });

  it('hover → scale and timer → color produce overrides', () => {
    const d = doc();
    insertTemplate(d, 'hover-grow', 'cube', { x: 0, y: 0 });
    insertTemplate(d, 'timer-pulse', 'cube', { x: 0, y: 600 });
    const rt = new SceneRuntime(d);
    rt.playing = true;
    for (let i = 0; i < 60; i++) rt.frame(1 / 60, { objects: { clicked: [], hovered: 'cube', pressed: null } });
    const o = rt.frame(1 / 60, { objects: { clicked: [], hovered: 'cube', pressed: null } }).overrides.get('cube')!;
    expect(o.get('scale.x')).toBeCloseTo(1.2, 2);
    expect(typeof o.get('material.color')).toBe('string');
  });
});

describe('editor play-mode input bridge', () => {
  beforeEach(() => {
    useEditorStore.setState({ playing: false, time: 0, speed: 1 });
    editorRuntime.runtime = null;
  });

  it('keyboard codes and simulated scroll reach the graph while playing', () => {
    const d = doc();
    insertTemplate(d, 'key-toggle', 'cube', { x: 0, y: 0 });
    insertTemplate(d, 'scroll-camera', 'cam', { x: 0, y: 400 });
    editorRuntime.attach(d);
    useEditorStore.setState({ playing: true });
    editorRuntime.step(1 / 60);
    expect(editorRuntime.overrides.get('cube')?.get('visible')).toBe(1);
    editorRuntime.keyDown('Space');
    editorRuntime.step(1 / 60);
    editorRuntime.keyUp('Space');
    editorRuntime.step(1 / 60);
    expect(editorRuntime.overrides.get('cube')?.get('visible')).toBe(0);
    editorRuntime.setScrollProgress(1);
    editorRuntime.step(1 / 60);
    expect(editorRuntime.overrides.get('cam')?.get('position.z')).toBeCloseTo(3);
    expect(useEditorStore.getState().scrollProgress).toBe(1);
    editorRuntime.resetPlayback();
    expect(useEditorStore.getState().scrollProgress).toBe(0);
  });

  it('a page click is a press followed by a release', () => {
    const d = doc();
    d.scene.objects[0].position.x = 0;
    editorRuntime.attach(d);
    editorRuntime.pointerUp('primary'); // release without press: no click
    editorRuntime.pointerDown('primary');
    expect(editorRuntime.down.primary).toBe(true);
    editorRuntime.pointerUp('primary');
    expect(editorRuntime.down.primary).toBe(false);
  });
});
