/**
 * NODEWEB agent tools — one validated tool layer shared by the in-app chat
 * bot and the MCP server (docs/MCP_AND_CHAT.md).
 *
 * Rules:
 *  - Tools are plain functions over a ProjectDocument (no stores, no DOM),
 *    so they run in the app and in Node.
 *  - Arguments are checked against the tool's JSON schema first.
 *  - Write tools run on a clone; the clone must pass full document
 *    validation and introduce no new reference issues, otherwise the call
 *    fails and the original document is untouched.
 *  - Ids are never invented by the model: objects, elements, nodes and
 *    node types must already exist (new ids are generated here).
 *  - No tool executes code, reads files or makes network requests.
 */
import type { BreakpointKey, ElementType, GeometryType, Interpolation, LightType, ProjectDocument, SceneObject, Vec3, WebElement } from '../core/document/types';
import { INTERPOLATIONS } from '../core/document/types';
import { ELEMENT_LABELS, createCamera, createGroup, createLight, createMesh, createText } from '../core/document/factory';
import { findObject } from '../core/document/queries';
import { findReferenceIssues } from '../core/document/validate';
import { validateDocument } from '../core/document/serialize';
import { addObject, deleteObjects, reparent } from '../core/scene/sceneOps';
import { addElement, addPage, findPage, isContainer, removeElements, setElementStyle } from '../website/elementOps';
import { STYLE_KEYS } from '../website/styleKeys';
import { setKeyframe } from '../core/animation/trackOps';
import { NUMERIC_PROPERTIES } from '../runtime/properties';
import { connectPorts, createGraphNode, nodePorts, removeGraphItems } from '../engine/graphOps';
import { nodeRegistry } from '../engine/registry';
import { resolveInputs, resolveOutputs, validateParams, type AnyNodeDefinition, type ParamValue } from '../engine/lab';
import { ArgumentError, checkArgs, type JsonSchema } from './schema';

export class ToolError extends Error {}

export interface AgentTool {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  /** Read-only tools never change the document. */
  readOnly: boolean;
  /** Removes content (shown with a warning in approval UIs). */
  destructive?: boolean;
  /** Write tools mutate `doc` (a clone). Return JSON-serializable data with a `message`. */
  run(doc: ProjectDocument, args: Record<string, unknown>): { message: string } & Record<string, unknown>;
}

export interface ToolOutcome {
  ok: boolean;
  /** JSON-serializable result (or `{ error }`). */
  result: Record<string, unknown>;
  /** One-line human summary. */
  summary: string;
  /** The new document when a write tool succeeded, otherwise the input document. */
  doc: ProjectDocument;
  changed: boolean;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const DEG = Math.PI / 180;
const round = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;
const HEX = /^#[0-9a-fA-F]{6}$/;
const vec3: JsonSchema = {
  type: 'object',
  properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } },
  additionalProperties: false,
};
const id = (description: string): JsonSchema => ({ type: 'string', maxLength: 200, description });
const color = (description: string): JsonSchema => ({ type: 'string', maxLength: 7, description: `${description} (#rrggbb)` });
const GEOMETRIES: GeometryType[] = ['box', 'sphere', 'plane', 'cylinder', 'cone', 'torus'];
const LIGHTS: LightType[] = ['directional', 'point', 'spot', 'ambient', 'hemisphere'];
const ELEMENT_TYPES = Object.keys(ELEMENT_LABELS) as ElementType[];
const BREAKPOINTS: BreakpointKey[] = ['desktop', 'tablet', 'mobile'];

function hex(value: unknown, field: string): string {
  if (typeof value !== 'string' || !HEX.test(value)) throw new ToolError(`${field} must be a colour like #ff8800`);
  return value.toLowerCase();
}

function object(doc: ProjectDocument, objectId: unknown): SceneObject {
  const obj = findObject(doc, String(objectId));
  if (!obj) throw new ToolError(`No scene object with id “${String(objectId)}”. Call list_scene_objects to see the ids.`);
  return obj;
}

function mergeVec(target: Vec3, v: unknown, scale = 1): void {
  const p = v as Partial<Vec3>;
  for (const k of ['x', 'y', 'z'] as const) if (typeof p[k] === 'number') target[k] = p[k]! * scale;
}

function uniqueName(doc: ProjectDocument, name: string): string {
  const names = new Set(doc.scene.objects.map((o) => o.name));
  if (!names.has(name)) return name;
  let i = 2;
  while (names.has(`${name} ${i}`)) i++;
  return `${name} ${i}`;
}

function describeObject(o: SceneObject) {
  return {
    id: o.id,
    name: o.name,
    kind: o.kind,
    parent: o.parent,
    ...(o.geometry ? { geometry: o.geometry.type } : {}),
    ...(o.light ? { light: o.light.type, intensity: o.light.intensity, color: o.light.color } : {}),
    ...(o.camera ? { fov: o.camera.fov, projection: o.camera.projection } : {}),
    ...(o.text ? { text: o.text.content } : {}),
    ...(o.model ? { assetId: o.model.assetId } : {}),
    position: { x: round(o.position.x), y: round(o.position.y), z: round(o.position.z) },
    rotationDegrees: { x: round(o.rotation.x / DEG, 1), y: round(o.rotation.y / DEG, 1), z: round(o.rotation.z / DEG, 1) },
    scale: { x: round(o.scale.x), y: round(o.scale.y), z: round(o.scale.z) },
    visible: o.visible,
    ...(o.material ? { material: { color: o.material.color, metalness: o.material.metalness, roughness: o.material.roughness, opacity: o.material.opacity, emissive: o.material.emissive } } : {}),
  };
}

function pageOf(doc: ProjectDocument, pageId: unknown) {
  const page = pageId === undefined ? doc.website.pages[0] : findPage(doc, String(pageId));
  if (!page) throw new ToolError(`No page with id “${String(pageId)}”. Call get_project_overview to see the pages.`);
  return page;
}

function elementIn(doc: ProjectDocument, elementId: unknown): { page: ReturnType<typeof pageOf>; el: WebElement } {
  for (const page of doc.website.pages) {
    const el = page.elements.find((e) => e.id === elementId);
    if (el) return { page, el };
  }
  throw new ToolError(`No page element with id “${String(elementId)}”. Call get_page to see the ids.`);
}

/** Element content fields the tools may set, per element type. */
const PROP_FIELDS: Partial<Record<ElementType, Record<string, 'string' | 'number' | 'boolean'>>> = {
  heading: { text: 'string', level: 'number' },
  text: { text: 'string' },
  button: { text: 'string', href: 'string' },
  link: { text: 'string', href: 'string' },
  image: { assetId: 'string', alt: 'string' },
  video: { src: 'string', autoplay: 'boolean', loop: 'boolean', muted: 'boolean', controls: 'boolean' },
  scene3d: { interactive: 'boolean' },
};

const propsSchema: JsonSchema = {
  type: 'object',
  description: 'Content fields. heading: text, level(1-6). text: text. button/link: text, href. image: assetId, alt. video: src, autoplay, loop, muted, controls. scene3d: interactive.',
  properties: {
    text: { type: 'string', maxLength: 5000 },
    level: { type: 'integer', minimum: 1, maximum: 6 },
    href: { type: 'string', maxLength: 500 },
    assetId: { type: 'string', maxLength: 200 },
    alt: { type: 'string', maxLength: 500 },
    src: { type: 'string', maxLength: 500 },
    autoplay: { type: 'boolean' },
    loop: { type: 'boolean' },
    muted: { type: 'boolean' },
    controls: { type: 'boolean' },
    interactive: { type: 'boolean' },
  },
  additionalProperties: false,
};

const styleSchema: JsonSchema = {
  type: 'object',
  description: `CSS values as strings, e.g. {"fontSize":"48px","color":"#ffffff"}. Allowed keys: ${STYLE_KEYS.join(', ')}. Empty string clears a value.`,
  properties: Object.fromEntries(STYLE_KEYS.map((k) => [k, { type: 'string', maxLength: 200 } as JsonSchema])),
  additionalProperties: false,
};

function applyProps(doc: ProjectDocument, el: WebElement, props: Record<string, unknown> | undefined): void {
  if (!props) return;
  const fields = PROP_FIELDS[el.type] ?? {};
  for (const [key, value] of Object.entries(props)) {
    if (!fields[key]) throw new ToolError(`A ${el.type} element has no “${key}” field. Allowed: ${Object.keys(fields).join(', ') || 'none'}.`);
    if (key === 'assetId' && value !== '') {
      const asset = doc.assets.find((a) => a.id === value);
      if (!asset || asset.kind !== 'image') throw new ToolError(`“${String(value)}” is not an image asset id. Images must be imported by the user first.`);
    }
    el.props[key] = value as string | number | boolean;
  }
}

function applyStyle(el: WebElement, style: Record<string, unknown> | undefined, bp: BreakpointKey): void {
  if (!style) return;
  for (const [key, value] of Object.entries(style)) {
    if (!setElementStyle(el, bp, key, String(value))) throw new ToolError(`Style ${key}: “${String(value)}” is not allowed (no url(), ;, braces or scripts).`);
  }
}

function describeNodeType(def: AnyNodeDefinition) {
  const params = validateParams(def, {}).params;
  return {
    type: def.type,
    label: def.label,
    category: def.category,
    description: def.description,
    inputs: resolveInputs(def.inputs, params).map((p) => `${p.id}:${p.type}${p.required ? ' (required)' : ''}`),
    outputs: resolveOutputs(def.outputs, params).map((p) => `${p.id}:${p.type}`),
    params: def.params.map((p) => ({
      id: p.id,
      control: p.control,
      default: p.default,
      ...(p.control === 'select' ? { options: p.options.map((o) => o.value) } : {}),
      ...(p.id === 'object' ? { note: 'scene object id' } : {}),
    })),
  };
}

function checkNodeParams(doc: ProjectDocument, def: AnyNodeDefinition, params: Record<string, unknown>): Record<string, ParamValue> {
  const known = new Set([...def.params.map((p) => p.id), ...def.inputs.filter((i) => !i.required).map((i) => i.id)]);
  for (const key of Object.keys(params)) {
    if (!known.has(key)) throw new ToolError(`${def.type} has no parameter or inline input “${key}”. Known: ${[...known].join(', ')}.`);
  }
  if (typeof params.object === 'string' && params.object !== '' && !findObject(doc, params.object)) {
    throw new ToolError(`params.object “${params.object}” is not a scene object id.`);
  }
  const v = validateParams(def, params);
  const bad = v.diagnostics.filter((d) => d.severity === 'error');
  if (bad.length) throw new ToolError(bad.map((d) => d.message).join('; '));
  for (const [key, value] of Object.entries(params)) {
    if (key in v.params && JSON.stringify(v.params[key]) !== JSON.stringify(value)) {
      throw new ToolError(`Parameter ${key}: ${JSON.stringify(value)} is not valid for ${def.type} (it would become ${JSON.stringify(v.params[key])}).`);
    }
  }
  return params as Record<string, ParamValue>;
}

/* ------------------------------------------------------------------ */
/* Tools                                                               */
/* ------------------------------------------------------------------ */

export const AGENT_TOOLS: readonly AgentTool[] = [
  {
    name: 'get_project_overview',
    title: 'Project overview',
    description: 'Summary of the open project: pages, scene objects (ids, names, kinds), active camera, timeline settings, node graph size and assets. Call this first.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    readOnly: true,
    run: (doc) => ({
      message: `Project “${doc.meta.name}”.`,
      name: doc.meta.name,
      pages: doc.website.pages.map((p) => ({ id: p.id, name: p.name, slug: p.slug || '(home)', elements: p.elements.length, has3dScene: p.elements.some((e) => e.type === 'scene3d') })),
      sceneObjects: doc.scene.objects.map((o) => ({ id: o.id, name: o.name, kind: o.kind })),
      activeCameraId: doc.scene.activeCameraId,
      background: doc.scene.environment.background,
      timeline: { duration: doc.animations.duration, fps: doc.animations.fps, loop: doc.animations.loop, autoplay: doc.animations.autoplay, tracks: doc.animations.tracks.length },
      nodeGraph: { nodes: doc.nodeGraph.nodes.length, wires: doc.nodeGraph.edges.length },
      assets: doc.assets.map((a) => ({ id: a.id, name: a.name, kind: a.kind })),
      notes: 'The 3D scene shows on a website page only inside a scene3d element. Rotations are in degrees.',
    }),
  },
  {
    name: 'list_scene_objects',
    title: 'List scene objects',
    description: 'All 3D scene objects with transform (rotation in degrees), visibility, material, light and camera settings.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    readOnly: true,
    run: (doc) => ({ message: `${doc.scene.objects.length} scene objects.`, objects: doc.scene.objects.map(describeObject) }),
  },
  {
    name: 'get_page',
    title: 'Get page',
    description: 'The element tree of one website page (default: the first page) with ids, types, content and desktop styles.',
    inputSchema: { type: 'object', properties: { pageId: id('Page id (optional)') }, additionalProperties: false },
    readOnly: true,
    run: (doc, a) => {
      const page = pageOf(doc, a.pageId);
      const tree = (ids: string[]): unknown[] =>
        ids.flatMap((i) => {
          const el = page.elements.find((e) => e.id === i);
          return el ? [{ id: el.id, type: el.type, name: el.name, props: el.props, style: el.style, ...(el.children.length ? { children: tree(el.children) } : {}) }] : [];
        });
      return { message: `Page “${page.name}” has ${page.elements.length} elements.`, page: { id: page.id, name: page.name, slug: page.slug }, elements: tree(page.root) };
    },
  },
  {
    name: 'list_node_types',
    title: 'List node types',
    description: 'Available node types for the interaction graph, with typed inputs/outputs and parameters. Only these types can be added.',
    inputSchema: { type: 'object', properties: { category: { type: 'string', enum: ['input', 'logic', 'animation', 'd3', 'output'], description: 'Optional filter' } }, additionalProperties: false },
    readOnly: true,
    run: (_doc, a) => {
      const defs = nodeRegistry().list().filter((d) => !a.category || d.category === a.category);
      return { message: `${defs.length} node types.`, nodeTypes: defs.map(describeNodeType) };
    },
  },
  {
    name: 'get_node_graph',
    title: 'Get node graph',
    description: 'Current interaction graph: nodes (id, type, params) and wires.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    readOnly: true,
    run: (doc) => ({
      message: `${doc.nodeGraph.nodes.length} nodes, ${doc.nodeGraph.edges.length} wires.`,
      nodes: doc.nodeGraph.nodes.map((n) => ({ id: n.id, type: n.type, params: n.params })),
      wires: doc.nodeGraph.edges.map((e) => ({ id: e.id, from: `${e.source}.${e.sourcePort}`, to: `${e.target}.${e.targetPort}` })),
    }),
  },
  {
    name: 'validate_project',
    title: 'Validate project',
    description: 'Check the project for broken references (wires, parents, animation targets, missing assets).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    readOnly: true,
    run: (doc) => {
      const issues = findReferenceIssues(doc);
      return { message: issues.length ? `${issues.length} issue(s) found.` : 'No issues found.', issues };
    },
  },

  /* ---------------- scene ---------------- */
  {
    name: 'add_scene_object',
    title: 'Add 3D object',
    description: 'Add a 3D object: a primitive mesh, light, camera, group or 3D text. Returns the new id.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['mesh', 'light', 'camera', 'group', 'text'] },
        geometry: { type: 'string', enum: GEOMETRIES, description: 'For kind=mesh (default box)' },
        lightType: { type: 'string', enum: LIGHTS, description: 'For kind=light (default point)' },
        text: { type: 'string', maxLength: 200, description: 'For kind=text' },
        name: { type: 'string', maxLength: 120 },
        position: vec3,
        rotationDegrees: vec3,
        scale: vec3,
        color: color('Material colour (mesh/text) or light colour'),
        parentId: id('Parent object id (optional)'),
      },
      required: ['kind'],
      additionalProperties: false,
    },
    readOnly: false,
    run: (doc, a) => {
      let obj: SceneObject;
      switch (a.kind) {
        case 'mesh':
          obj = createMesh((a.geometry as GeometryType) ?? 'box');
          if (obj.geometry?.type !== 'plane') obj.position.y = 0.5;
          break;
        case 'light':
          obj = createLight((a.lightType as LightType) ?? 'point');
          break;
        case 'camera':
          obj = createCamera();
          break;
        case 'group':
          obj = createGroup();
          break;
        default:
          obj = createText(typeof a.text === 'string' && a.text ? a.text : 'Hello');
          obj.position.y = 1;
      }
      if (a.name) obj.name = String(a.name);
      obj.name = uniqueName(doc, obj.name);
      if (a.position) mergeVec(obj.position, a.position);
      if (a.rotationDegrees) mergeVec(obj.rotation, a.rotationDegrees, DEG);
      if (a.scale) mergeVec(obj.scale, a.scale);
      if (a.color !== undefined) {
        const c = hex(a.color, 'color');
        if (obj.material) obj.material.color = c;
        else if (obj.light) obj.light.color = c;
        else throw new ToolError(`A ${obj.kind} has no colour.`);
      }
      if (a.parentId !== undefined) object(doc, a.parentId);
      addObject(doc, obj, (a.parentId as string) ?? null);
      if (obj.kind === 'camera' && !doc.scene.activeCameraId) doc.scene.activeCameraId = obj.id;
      return { message: `Added ${obj.kind} “${obj.name}”.`, id: obj.id, object: describeObject(obj) };
    },
  },
  {
    name: 'update_scene_object',
    title: 'Edit 3D object',
    description: 'Change a 3D object: name, transform (rotation in degrees; partial vectors keep other axes), visibility, parent, material, light, camera or text.',
    inputSchema: {
      type: 'object',
      properties: {
        id: id('Scene object id'),
        name: { type: 'string', maxLength: 120 },
        position: vec3,
        rotationDegrees: vec3,
        scale: vec3,
        visible: { type: 'boolean' },
        parentId: { type: 'string', maxLength: 200, description: 'New parent id, or "" for the scene root' },
        material: {
          type: 'object',
          properties: {
            color: color('Base colour'),
            metalness: { type: 'number', minimum: 0, maximum: 1 },
            roughness: { type: 'number', minimum: 0, maximum: 1 },
            opacity: { type: 'number', minimum: 0, maximum: 1 },
            emissive: color('Glow colour'),
            emissiveIntensity: { type: 'number', minimum: 0, maximum: 20 },
            wireframe: { type: 'boolean' },
          },
          additionalProperties: false,
        },
        light: { type: 'object', properties: { color: color('Light colour'), intensity: { type: 'number', minimum: 0, maximum: 1000 } }, additionalProperties: false },
        camera: { type: 'object', properties: { fov: { type: 'number', minimum: 1, maximum: 179 }, near: { type: 'number', minimum: 0.001 }, far: { type: 'number', minimum: 0.01 } }, additionalProperties: false },
        text: { type: 'object', properties: { content: { type: 'string', maxLength: 200 }, size: { type: 'number', minimum: 0.01, maximum: 100 } }, additionalProperties: false },
      },
      required: ['id'],
      additionalProperties: false,
    },
    readOnly: false,
    run: (doc, a) => {
      const obj = object(doc, a.id);
      if (obj.locked) throw new ToolError(`“${obj.name}” is locked. Ask the user to unlock it first.`);
      if (a.name !== undefined) obj.name = String(a.name).trim() || obj.name;
      if (a.position) mergeVec(obj.position, a.position);
      if (a.rotationDegrees) mergeVec(obj.rotation, a.rotationDegrees, DEG);
      if (a.scale) mergeVec(obj.scale, a.scale);
      if (typeof a.visible === 'boolean') obj.visible = a.visible;
      if (a.parentId !== undefined) {
        const parent = a.parentId === '' ? null : object(doc, a.parentId).id;
        if (!reparent(doc, obj.id, parent)) throw new ToolError('That parent would create a loop.');
      }
      const m = a.material as Record<string, unknown> | undefined;
      if (m) {
        if (!obj.material) throw new ToolError(`A ${obj.kind} has no material.`);
        if (m.color !== undefined) obj.material.color = hex(m.color, 'material.color');
        if (m.emissive !== undefined) obj.material.emissive = hex(m.emissive, 'material.emissive');
        for (const k of ['metalness', 'roughness', 'emissiveIntensity'] as const) if (typeof m[k] === 'number') obj.material[k] = m[k] as number;
        if (typeof m.opacity === 'number') {
          obj.material.opacity = m.opacity;
          obj.material.transparent = m.opacity < 1;
        }
        if (typeof m.wireframe === 'boolean') obj.material.wireframe = m.wireframe;
      }
      const l = a.light as Record<string, unknown> | undefined;
      if (l) {
        if (!obj.light) throw new ToolError(`“${obj.name}” is not a light.`);
        if (l.color !== undefined) obj.light.color = hex(l.color, 'light.color');
        if (typeof l.intensity === 'number') obj.light.intensity = l.intensity;
      }
      const c = a.camera as Record<string, number> | undefined;
      if (c) {
        if (!obj.camera) throw new ToolError(`“${obj.name}” is not a camera.`);
        Object.assign(obj.camera, c);
        if (obj.camera.far <= obj.camera.near) throw new ToolError('camera.far must be greater than camera.near.');
      }
      const t = a.text as Record<string, unknown> | undefined;
      if (t) {
        if (!obj.text) throw new ToolError(`“${obj.name}” is not 3D text.`);
        Object.assign(obj.text, t);
      }
      return { message: `Updated “${obj.name}”.`, object: describeObject(obj) };
    },
  },
  {
    name: 'delete_scene_objects',
    title: 'Delete 3D objects',
    description: 'Delete scene objects (and their children and animation tracks).',
    inputSchema: { type: 'object', properties: { ids: { type: 'array', items: id('Scene object id'), minItems: 1, maxItems: 100 } }, required: ['ids'], additionalProperties: false },
    readOnly: false,
    destructive: true,
    run: (doc, a) => {
      const ids = (a.ids as string[]).map((i) => object(doc, i).id);
      const removed = deleteObjects(doc, ids);
      return { message: `Deleted ${removed.length} object(s).`, deleted: removed };
    },
  },
  {
    name: 'set_scene_settings',
    title: 'Scene settings',
    description: 'Set the active camera (used by preview/export) and/or the scene background colour.',
    inputSchema: { type: 'object', properties: { activeCameraId: id('Camera object id'), background: color('Background colour') }, additionalProperties: false },
    readOnly: false,
    run: (doc, a) => {
      if (a.activeCameraId !== undefined) {
        const cam = object(doc, a.activeCameraId);
        if (cam.kind !== 'camera') throw new ToolError(`“${cam.name}” is not a camera.`);
        doc.scene.activeCameraId = cam.id;
      }
      if (a.background !== undefined) doc.scene.environment.background = hex(a.background, 'background');
      return { message: 'Scene settings updated.', activeCameraId: doc.scene.activeCameraId, background: doc.scene.environment.background };
    },
  },

  /* ---------------- website ---------------- */
  {
    name: 'add_page',
    title: 'Add page',
    description: 'Add a website page. Returns its id and URL slug.',
    inputSchema: { type: 'object', properties: { name: { type: 'string', maxLength: 80 } }, required: ['name'], additionalProperties: false },
    readOnly: false,
    run: (doc, a) => {
      const page = addPage(doc, String(a.name));
      return { message: `Added page “${page.name}”.`, id: page.id, slug: page.slug };
    },
  },
  {
    name: 'add_page_element',
    title: 'Add page element',
    description:
      'Add an element to a website page. Containers (section, container, card, navigation) can hold children; top-level elements should be sections. Use type scene3d to show the 3D scene on the page.',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ELEMENT_TYPES },
        pageId: id('Page id (default: first page)'),
        parentId: id('Container element id (omit for top level)'),
        index: { type: 'integer', minimum: 0, description: 'Position among siblings (default: end)' },
        name: { type: 'string', maxLength: 120 },
        props: propsSchema,
        style: styleSchema,
      },
      required: ['type'],
      additionalProperties: false,
    },
    readOnly: false,
    run: (doc, a) => {
      const page = pageOf(doc, a.pageId);
      const parentId = (a.parentId as string | undefined) ?? null;
      if (parentId && !isContainer(page.elements.find((e) => e.id === parentId))) {
        throw new ToolError(`“${parentId}” is not a container on this page (only section, container, card or navigation can hold elements).`);
      }
      let el: WebElement;
      try {
        el = addElement(page, a.type as ElementType, parentId, a.index as number | undefined);
      } catch (error) {
        throw new ToolError((error as Error).message);
      }
      if (a.name) el.name = String(a.name);
      applyProps(doc, el, a.props as Record<string, unknown>);
      applyStyle(el, a.style as Record<string, unknown>, 'desktop');
      return { message: `Added ${el.type} to “${page.name}”.`, id: el.id, pageId: page.id };
    },
  },
  {
    name: 'update_page_element',
    title: 'Edit page element',
    description: 'Change a page element: name, visibility, content fields, or styles for a breakpoint (desktop is the base; tablet/mobile store overrides).',
    inputSchema: {
      type: 'object',
      properties: {
        id: id('Element id'),
        name: { type: 'string', maxLength: 120 },
        visible: { type: 'boolean' },
        props: propsSchema,
        style: styleSchema,
        breakpoint: { type: 'string', enum: BREAKPOINTS, description: 'Breakpoint for style (default desktop)' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    readOnly: false,
    run: (doc, a) => {
      const { el } = elementIn(doc, a.id);
      if (el.locked) throw new ToolError(`Element “${el.name}” is locked.`);
      if (a.name !== undefined) el.name = String(a.name).trim() || el.name;
      if (typeof a.visible === 'boolean') el.visible = a.visible;
      applyProps(doc, el, a.props as Record<string, unknown>);
      applyStyle(el, a.style as Record<string, unknown>, (a.breakpoint as BreakpointKey) ?? 'desktop');
      return { message: `Updated ${el.type} “${el.name}”.`, id: el.id };
    },
  },
  {
    name: 'delete_page_elements',
    title: 'Delete page elements',
    description: 'Delete page elements (with their children).',
    inputSchema: { type: 'object', properties: { ids: { type: 'array', items: id('Element id'), minItems: 1, maxItems: 200 } }, required: ['ids'], additionalProperties: false },
    readOnly: false,
    destructive: true,
    run: (doc, a) => {
      const ids = a.ids as string[];
      for (const i of ids) elementIn(doc, i);
      for (const page of doc.website.pages) removeElements(page, ids.filter((i) => page.elements.some((e) => e.id === i)));
      return { message: `Deleted ${ids.length} element(s).`, deleted: ids };
    },
  },

  /* ---------------- animation ---------------- */
  {
    name: 'add_keyframe',
    title: 'Add keyframe',
    description: `Add (or replace) a timeline keyframe for a numeric object property at a time in seconds. Rotation values are in DEGREES here. Properties: ${NUMERIC_PROPERTIES.map((p) => p.path).join(', ')}.`,
    inputSchema: {
      type: 'object',
      properties: {
        objectId: id('Scene object id'),
        property: { type: 'string', enum: NUMERIC_PROPERTIES.map((p) => p.path) },
        time: { type: 'number', minimum: 0, maximum: 3600 },
        value: { type: 'number' },
        easing: { type: 'string', enum: INTERPOLATIONS, description: 'Easing into this key (default ease-in-out)' },
      },
      required: ['objectId', 'property', 'time', 'value'],
      additionalProperties: false,
    },
    readOnly: false,
    run: (doc, a) => {
      const obj = object(doc, a.objectId);
      const prop = String(a.property);
      const value = prop.startsWith('rotation.') ? (a.value as number) * DEG : (a.value as number);
      const key = setKeyframe(doc, obj.id, prop, a.time as number, value, (a.easing as Interpolation) ?? 'ease-in-out');
      if (!key) throw new ToolError(`Cannot keyframe ${prop} on “${obj.name}” (wrong property for this object, or the track is locked).`);
      return { message: `Keyframe ${prop} = ${String(a.value)} at ${String(a.time)}s on “${obj.name}”.`, keyframeId: key, duration: doc.animations.duration };
    },
  },
  {
    name: 'set_timeline',
    title: 'Timeline settings',
    description: 'Set timeline duration (s), fps, loop and autoplay (autoplay plays keyframes in preview/export).',
    inputSchema: {
      type: 'object',
      properties: { duration: { type: 'number', minimum: 0.1, maximum: 3600 }, fps: { type: 'integer', minimum: 1, maximum: 120 }, loop: { type: 'boolean' }, autoplay: { type: 'boolean' } },
      additionalProperties: false,
    },
    readOnly: false,
    run: (doc, a) => {
      Object.assign(doc.animations, a);
      const { duration, fps, loop, autoplay } = doc.animations;
      return { message: 'Timeline updated.', duration, fps, loop, autoplay };
    },
  },

  /* ---------------- node graph ---------------- */
  {
    name: 'add_node',
    title: 'Add node',
    description: 'Add a node to the interaction graph. type must come from list_node_types. params set parameters or inline input values; a param named "object" takes a scene object id.',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', maxLength: 100 },
        params: { type: 'object', description: 'Parameter values by id' },
        position: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, additionalProperties: false },
      },
      required: ['type'],
      additionalProperties: false,
    },
    readOnly: false,
    run: (doc, a) => {
      const def = nodeRegistry().get(String(a.type));
      if (!def) throw new ToolError(`Unknown node type “${String(a.type)}”. Call list_node_types.`);
      const params = checkNodeParams(doc, def, (a.params as Record<string, unknown>) ?? {});
      const maxX = Math.max(0, ...doc.nodeGraph.nodes.map((n) => n.position.x));
      const pos = (a.position as { x?: number; y?: number }) ?? {};
      const node = createGraphNode(def.type, params, { x: pos.x ?? (doc.nodeGraph.nodes.length ? maxX + 260 : 0), y: pos.y ?? 0 });
      doc.nodeGraph.nodes.push(node);
      const ports = nodePorts(node);
      return { message: `Added node ${def.label}.`, id: node.id, inputs: ports.inputs.map((p) => `${p.id}:${p.type}`), outputs: ports.outputs.map((p) => `${p.id}:${p.type}`) };
    },
  },
  {
    name: 'connect_nodes',
    title: 'Connect nodes',
    description: 'Wire an output port to an input port. Types must be compatible and no loops are allowed; an input holds one wire (an existing one is replaced).',
    inputSchema: {
      type: 'object',
      properties: { sourceId: id('Source node id'), sourcePort: { type: 'string', maxLength: 100 }, targetId: id('Target node id'), targetPort: { type: 'string', maxLength: 100 } },
      required: ['sourceId', 'sourcePort', 'targetId', 'targetPort'],
      additionalProperties: false,
    },
    readOnly: false,
    run: (doc, a) => {
      const r = connectPorts(doc.nodeGraph, String(a.sourceId), String(a.sourcePort), String(a.targetId), String(a.targetPort));
      if (!('source' in r)) throw new ToolError(`Cannot connect: ${r.message ?? r.problem}.`);
      return { message: `Connected ${r.source}.${r.sourcePort} → ${r.target}.${r.targetPort}.`, id: r.id };
    },
  },
  {
    name: 'set_node_params',
    title: 'Set node parameters',
    description: 'Change parameters or inline input values of a node.',
    inputSchema: { type: 'object', properties: { id: id('Node id'), params: { type: 'object' } }, required: ['id', 'params'], additionalProperties: false },
    readOnly: false,
    run: (doc, a) => {
      const node = doc.nodeGraph.nodes.find((n) => n.id === a.id);
      if (!node) throw new ToolError(`No node with id “${String(a.id)}”. Call get_node_graph.`);
      const def = nodeRegistry().get(node.type)!;
      const params = checkNodeParams(doc, def, { ...node.params, ...(a.params as Record<string, unknown>) });
      node.params = params;
      return { message: `Updated ${def.label} parameters.`, params };
    },
  },
  {
    name: 'delete_graph_items',
    title: 'Delete nodes or wires',
    description: 'Delete nodes (with their wires) and/or wires by id.',
    inputSchema: { type: 'object', properties: { ids: { type: 'array', items: id('Node or wire id'), minItems: 1, maxItems: 200 } }, required: ['ids'], additionalProperties: false },
    readOnly: false,
    destructive: true,
    run: (doc, a) => {
      const ids = new Set(a.ids as string[]);
      const known = new Set([...doc.nodeGraph.nodes.map((n) => n.id), ...doc.nodeGraph.edges.map((e) => e.id)]);
      const missing = [...ids].filter((i) => !known.has(i));
      if (missing.length) throw new ToolError(`Unknown node/wire id(s): ${missing.join(', ')}.`);
      removeGraphItems(doc.nodeGraph, ids);
      doc.nodeGraph.edges = doc.nodeGraph.edges.filter((e) => !ids.has(e.id));
      return { message: `Deleted ${ids.size} graph item(s).` };
    },
  },
];

const BY_NAME = new Map(AGENT_TOOLS.map((t) => [t.name, t]));

export function findTool(name: string): AgentTool | undefined {
  return BY_NAME.get(name);
}

/** Run one tool. Never throws; failures come back as `{ ok: false }`. */
export function runTool(doc: ProjectDocument, name: string, rawArgs: unknown): ToolOutcome {
  const tool = BY_NAME.get(name);
  const fail = (error: string): ToolOutcome => ({ ok: false, result: { error }, summary: error, doc, changed: false });
  if (!tool) return fail(`Unknown tool “${name}”. Available: ${AGENT_TOOLS.map((t) => t.name).join(', ')}.`);
  const args = (rawArgs ?? {}) as Record<string, unknown>;
  try {
    checkArgs(tool.inputSchema, args);
    if (tool.readOnly) {
      const result = tool.run(doc, args);
      return { ok: true, result, summary: result.message, doc, changed: false };
    }
    const draft = structuredClone(doc);
    const before = new Set(findReferenceIssues(doc).map((i) => `${i.path}|${i.message}`));
    const result = tool.run(draft, args);
    validateDocument(draft);
    const added = findReferenceIssues(draft).filter((i) => !before.has(`${i.path}|${i.message}`));
    if (added.length) throw new ToolError(`The change would break the project: ${added.map((i) => i.message).join('; ')}`);
    draft.meta.updatedAt = Date.now();
    return { ok: true, result, summary: result.message, doc: draft, changed: true };
  } catch (error) {
    if (error instanceof ToolError || error instanceof ArgumentError) return fail(error.message);
    return fail(`Tool failed: ${(error as Error).message}`);
  }
}
