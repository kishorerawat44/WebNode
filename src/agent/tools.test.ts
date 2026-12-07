import { describe, expect, it } from 'vitest';
import { createEmptyProject, createMesh } from '../core/document/factory';
import { deserializeDocument, serializeDocument } from '../core/document/serialize';
import type { ProjectDocument } from '../core/document/types';
import { AGENT_TOOLS, runTool } from './tools';

function project(): ProjectDocument {
  const doc = createEmptyProject('Agent Test', 1);
  doc.scene.objects.push(createMesh('box', 'Card', 'card'));
  return doc;
}

/** Run a tool that must succeed; returns [newDoc, result]. */
function ok(doc: ProjectDocument, name: string, args: unknown = {}) {
  const out = runTool(doc, name, args);
  if (!out.ok) throw new Error(`${name} failed: ${out.summary}`);
  return [out.doc, out.result] as const;
}

function fails(doc: ProjectDocument, name: string, args: unknown, pattern: RegExp) {
  const before = serializeDocument(doc);
  const out = runTool(doc, name, args);
  expect(out.ok).toBe(false);
  expect(out.changed).toBe(false);
  expect(out.summary).toMatch(pattern);
  expect(serializeDocument(out.doc)).toBe(before);
}

describe('agent tool registry', () => {
  it('has unique names and object schemas without unsupported keywords', () => {
    const names = AGENT_TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const t of AGENT_TOOLS) {
      expect(t.name).toMatch(/^[a-z_]{3,64}$/);
      expect(t.inputSchema.type).toBe('object');
      expect(t.description.length).toBeGreaterThan(20);
    }
  });

  it('reads the project without changing it', () => {
    const doc = project();
    for (const t of AGENT_TOOLS.filter((x) => x.readOnly)) {
      const out = runTool(doc, t.name, {});
      expect(out.ok, `${t.name}: ${out.summary}`).toBe(true);
      expect(out.changed).toBe(false);
      expect(out.doc).toBe(doc);
      expect(() => JSON.stringify(out.result)).not.toThrow();
    }
    const [, overview] = ok(doc, 'get_project_overview');
    expect(overview.sceneObjects).toEqual([{ id: 'card', name: 'Card', kind: 'mesh' }]);
  });

  it('rejects unknown tools and bad arguments', () => {
    const doc = project();
    fails(doc, 'make_coffee', {}, /Unknown tool/);
    fails(doc, 'add_scene_object', {}, /arguments\.kind is required/);
    fails(doc, 'add_scene_object', { kind: 'mesh', geometry: 'pyramid' }, /must be one of/);
    fails(doc, 'add_scene_object', { kind: 'mesh', wings: 2 }, /not a known field/);
    fails(doc, 'add_scene_object', { kind: 'mesh', color: 'red' }, /#ff8800/);
    fails(doc, 'update_scene_object', { id: 'nope', visible: false }, /No scene object with id/);
  });
});

describe('scene tools', () => {
  it('adds objects with unique names and default placement, on a copy', () => {
    const doc = project();
    const [d1, r1] = ok(doc, 'add_scene_object', { kind: 'mesh', geometry: 'sphere', name: 'Card', color: '#FF0000', rotationDegrees: { y: 90 } });
    expect(doc.scene.objects).toHaveLength(1); // original untouched
    const ball = d1.scene.objects.find((o) => o.id === r1.id)!;
    expect(ball.name).toBe('Card 2');
    expect(ball.position.y).toBe(0.5);
    expect(ball.rotation.y).toBeCloseTo(Math.PI / 2);
    expect(ball.material?.color).toBe('#ff0000');
    const [d2, r2] = ok(d1, 'add_scene_object', { kind: 'camera', position: { z: 8 } });
    expect(d2.scene.activeCameraId).toBe(r2.id);
    const [d3, r3] = ok(d2, 'add_scene_object', { kind: 'light', lightType: 'spot', color: '#00ff00', parentId: 'card' });
    expect(d3.scene.objects.find((o) => o.id === r3.id)?.parent).toBe('card');
    // Result survives a save/load round trip.
    expect(deserializeDocument(serializeDocument(d3)).scene.objects).toHaveLength(4);
  });

  it('updates transform, material, light and refuses wrong kinds or locked objects', () => {
    let doc = project();
    const use = (name: string, args: unknown = {}) => {
      const [next, result] = ok(doc, name, args);
      doc = next;
      return result;
    };
    use('update_scene_object', { id: 'card', position: { x: 2 }, material: { color: '#123456', opacity: 0.5, metalness: 1 }, visible: false });
    const card = doc.scene.objects[0];
    expect(card.position).toEqual({ x: 2, y: 0, z: 0 });
    expect(card.material).toMatchObject({ color: '#123456', opacity: 0.5, transparent: true, metalness: 1 });
    expect(card.visible).toBe(false);
    fails(doc, 'update_scene_object', { id: 'card', light: { intensity: 2 } }, /not a light/);
    fails(doc, 'update_scene_object', { id: 'card', material: { roughness: 2 } }, /≤ 1/);
    doc.scene.objects[0].locked = true;
    fails(doc, 'update_scene_object', { id: 'card', position: { x: 0 } }, /locked/);
  });

  it('reparents without cycles, deletes, and sets the active camera', () => {
    let doc = project();
    const use = (name: string, args: unknown = {}) => {
      const [next, result] = ok(doc, name, args);
      doc = next;
      return result;
    };
    const group = use('add_scene_object', { kind: 'group' });
    use('update_scene_object', { id: group.id, parentId: 'card' });
    fails(doc, 'update_scene_object', { id: 'card', parentId: group.id as string }, /loop/);
    fails(doc, 'set_scene_settings', { activeCameraId: 'card' }, /not a camera/);
    use('set_scene_settings', { background: '#000000' });
    fails(doc, 'set_scene_settings', { fogHeight: 1 }, /Turn fog on/);
    use('set_scene_settings', { glow: 1.2, fogDensity: 0.05, fogHeight: 0.5 });
    expect(doc.scene.environment.bloom).toMatchObject({ strength: 1.2 });
    expect(doc.scene.environment.fog).toMatchObject({ mode: 'exp2', density: 0.05, heightFalloff: 0.5, color: '#000000' });
    use('set_scene_settings', { glow: 0, fogDensity: 0 });
    expect(doc.scene.environment.bloom).toBeNull();
    expect(doc.scene.environment.fog).toBeNull();
    expect(doc.scene.environment.background).toBe('#000000');
    const [after, res] = ok(doc, 'delete_scene_objects', { ids: ['card'] });
    expect(res.deleted).toEqual(expect.arrayContaining(['card', group.id]));
    expect(after.scene.objects).toHaveLength(0);
  });
});

describe('website tools', () => {
  it('adds pages and elements with props and safe styles', () => {
    let doc = project();
    const use = (name: string, args: unknown = {}) => {
      const [next, result] = ok(doc, name, args);
      doc = next;
      return result;
    };
    const page = use('add_page', { name: 'About Us' });
    expect(page.slug).toBe('about-us');
    const section = use('add_page_element', { type: 'section', pageId: page.id });
    const heading = use('add_page_element', { type: 'heading', pageId: page.id, parentId: section.id, props: { text: 'Hello', level: 1 }, style: { fontSize: '48px', color: '#ffffff' } });
    const el = doc.website.pages[1].elements.find((e) => e.id === heading.id)!;
    expect(el.props).toMatchObject({ text: 'Hello', level: 1 });
    expect(el.style).toMatchObject({ fontSize: '48px', color: '#ffffff' });
    use('update_page_element', { id: heading.id, style: { fontSize: '28px' }, breakpoint: 'mobile' });
    expect(doc.website.pages[1].elements.find((e) => e.id === heading.id)!.responsive.mobile).toEqual({ fontSize: '28px' });
    fails(doc, 'update_page_element', { id: heading.id, style: { background: 'url(javascript:alert(1))' } }, /not allowed/);
    fails(doc, 'add_page_element', { type: 'text', parentId: heading.id as string }, /not a container/);
    fails(doc, 'update_page_element', { id: heading.id, props: { href: '/x' } }, /no “href” field/);
    fails(doc, 'add_page_element', { type: 'image', props: { assetId: 'made-up' } }, /not an image asset/);
    const [, tree] = ok(doc, 'get_page', { pageId: page.id });
    expect(JSON.stringify(tree.elements)).toContain('Hello');
    const [gone] = ok(doc, 'delete_page_elements', { ids: [section.id] });
    expect(gone.website.pages[1].elements).toHaveLength(0);
  });

  it('puts the 3D scene on the home page', () => {
    const [doc] = ok(project(), 'add_page_element', { type: 'scene3d' });
    const [, overview] = ok(doc, 'get_project_overview');
    expect((overview.pages as { has3dScene: boolean }[])[0].has3dScene).toBe(true);
  });
});

describe('animation tools', () => {
  it('adds keyframes (degrees for rotation) and extends the timeline', () => {
    let doc = project();
    const use = (name: string, args: unknown = {}) => {
      const [next, result] = ok(doc, name, args);
      doc = next;
      return result;
    };
    use('add_keyframe', { objectId: 'card', property: 'rotation.y', time: 0, value: 0 });
    use('add_keyframe', { objectId: 'card', property: 'rotation.y', time: 12, value: 180, easing: 'linear' });
    const track = doc.animations.tracks.find((t) => t.targetId === 'card' && t.property === 'rotation.y')!;
    expect(track.keyframes.map((k) => k.time)).toEqual([0, 12]);
    expect(track.keyframes[1].value).toBeCloseTo(Math.PI);
    expect(doc.animations.duration).toBeGreaterThanOrEqual(12);
    use('set_timeline', { autoplay: true, loop: true });
    expect(doc.animations).toMatchObject({ autoplay: true, loop: true });
    fails(doc, 'add_keyframe', { objectId: 'card', property: 'colour', time: 1, value: 1 }, /must be one of/);
  });
});

describe('node graph tools', () => {
  it('adds catalog nodes, wires them with type checks and edits params', () => {
    let doc = project();
    const use = (name: string, args: unknown = {}) => {
      const [next, result] = ok(doc, name, args);
      doc = next;
      return result;
    };
    const num = use('add_node', { type: 'logic.number', params: { value: 2 } });
    const sink = use('add_node', { type: 'output.setProperty', params: { object: 'card', property: 'scale.x' } });
    expect(num.outputs).toEqual(['value:float']);
    const wire = use('connect_nodes', { sourceId: num.id, sourcePort: 'value', targetId: sink.id, targetPort: 'value' });
    expect(doc.nodeGraph.edges).toHaveLength(1);
    fails(doc, 'connect_nodes', { sourceId: sink.id, sourcePort: 'nope', targetId: num.id, targetPort: 'value' }, /Cannot connect/);
    use('set_node_params', { id: sink.id, params: { property: 'position.y' } });
    expect(doc.nodeGraph.nodes.find((n) => n.id === sink.id)?.params.property).toBe('position.y');
    const [, listed] = ok(doc, 'get_node_graph');
    expect(listed.wires).toHaveLength(1);
    const [after] = ok(doc, 'delete_graph_items', { ids: [wire.id] });
    expect(after.nodeGraph.edges).toHaveLength(0);
    expect(after.nodeGraph.nodes).toHaveLength(2);
  });

  it('never accepts invented node types, params or object ids', () => {
    const doc = project();
    fails(doc, 'add_node', { type: 'magic.doEverything' }, /Unknown node type/);
    fails(doc, 'add_node', { type: 'output.setProperty', params: { object: 'ghost' } }, /not a scene object id/);
    fails(doc, 'add_node', { type: 'output.setProperty', params: { property: 'colour.r' } }, /not valid/);
    fails(doc, 'add_node', { type: 'output.setProperty', params: { speed: 3 } }, /no parameter/);
    fails(doc, 'delete_graph_items', { ids: ['ghost'] }, /Unknown node\/wire/);
    const [, types] = ok(doc, 'list_node_types', { category: 'output' });
    expect((types.nodeTypes as { type: string }[]).map((t) => t.type)).toContain('output.setProperty');
  });
});
