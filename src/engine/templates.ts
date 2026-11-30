/**
 * Interaction templates (Phase F): ready-made, fully editable node graphs
 * built from catalog nodes — never hidden code. Each template is inserted
 * into the project graph (one undo step) with a comment explaining it.
 */
import type { NodeGraph, ProjectDocument, Vec2 } from '../core/document/types';
import { connectPorts, createComment, createGraphNode } from './graphOps';
import type { ParamValue } from './lab';

export type TemplateTarget = 'object' | 'camera' | 'mesh';

export interface InteractionTemplate {
  id: string;
  label: string;
  description: string;
  /** What the template drives; the user picks it before inserting. */
  target: TemplateTarget;
  build(graph: NodeGraph, targetId: string, origin: Vec2): string[];
}

type Spec = [key: string, type: string, params: Record<string, ParamValue>, col: number, row: number];

function place(graph: NodeGraph, origin: Vec2, specs: Spec[], wires: [string, string, string, string][], note: string): string[] {
  const ids = new Map<string, string>();
  for (const [key, type, params, col, row] of specs) {
    const node = createGraphNode(type, params, { x: origin.x + col * 230, y: origin.y + row * 150 });
    graph.nodes.push(node);
    ids.set(key, node.id);
  }
  for (const [s, sp, t, tp] of wires) {
    const r = connectPorts(graph, ids.get(s)!, sp, ids.get(t)!, tp);
    if (!('source' in r)) throw new Error(`Template wiring failed: ${r.message}`);
  }
  const comment = createComment({ x: origin.x - 20, y: origin.y - 90 }, note);
  comment.width = Math.max(...specs.map((s) => s[3])) * 230 + 260;
  comment.height = 70;
  graph.comments.push(comment);
  return [...ids.values(), comment.id];
}

export const TEMPLATES: readonly InteractionTemplate[] = [
  {
    id: 'click-spin',
    label: 'Click → random smooth rotation',
    description: 'Clicking the object picks a random Y rotation and eases to it.',
    target: 'object',
    build: (g, id, o) =>
      place(
        g,
        o,
        [
          ['click', 'input.objectPointer', { object: id }, 0, 0],
          ['trig', 'logic.trigger', { edge: 'rising' }, 1, 0],
          ['rand', 'logic.random', { min: 0, max: 6.283, seed: 1 }, 2, 0],
          ['smooth', 'logic.smooth', { halfLife: 0.2 }, 3, 0],
          ['out', 'output.setProperty', { object: id, property: 'rotation.y' }, 4, 0],
        ],
        [
          ['click', 'clicked', 'trig', 'condition'],
          ['trig', 'fired', 'rand', 'resample'],
          ['rand', 'value', 'smooth', 'target'],
          ['smooth', 'value', 'out', 'value'],
        ],
        'Click → Trigger → Random → Smooth → Rotation Y. Press Play, then click the object.',
      ),
  },
  {
    id: 'scroll-camera',
    label: 'Scroll → camera dolly',
    description: 'Page scroll progress moves the camera from z = 8 to z = 3.',
    target: 'camera',
    build: (g, id, o) =>
      place(
        g,
        o,
        [
          ['scroll', 'input.scrollProgress', { scope: 'page' }, 0, 0],
          ['map', 'logic.mapRange', { clamp: true, interpolation: 'smooth' }, 1, 0],
          ['out', 'output.setProperty', { object: id, property: 'position.z' }, 2, 0],
        ],
        [
          ['scroll', 'progress', 'map', 'value'],
          ['map', 'result', 'out', 'value'],
        ],
        'Scroll Progress → Map Range (0..1 → 8..3) → Camera position Z. Edit the range on the Map Range node.',
      ),
  },
  {
    id: 'hover-grow',
    label: 'Hover → smooth scale up',
    description: 'Hovering the object scales it to 1.2× smoothly.',
    target: 'object',
    build: (g, id, o) =>
      place(
        g,
        o,
        [
          ['ptr', 'input.objectPointer', { object: id }, 0, 0],
          ['sw', 'logic.switch', { valueType: 'float' }, 1, 0],
          ['smooth', 'logic.smooth', { halfLife: 0.08 }, 2, 0],
          ['sx', 'output.setProperty', { object: id, property: 'scale.x' }, 3, -0.5],
          ['sy', 'output.setProperty', { object: id, property: 'scale.y' }, 3, 0.5],
          ['sz', 'output.setProperty', { object: id, property: 'scale.z' }, 3, 1.5],
        ],
        [
          ['ptr', 'hovered', 'sw', 'condition'],
          ['sw', 'result', 'smooth', 'target'],
          ['smooth', 'value', 'sx', 'value'],
          ['smooth', 'value', 'sy', 'value'],
          ['smooth', 'value', 'sz', 'value'],
        ],
        'Object Pointer.hovered → Switch (1.2 / 1) → Smooth → Scale XYZ.',
      ),
  },
  {
    id: 'key-toggle',
    label: 'Space key → toggle visibility',
    description: 'Each press of Space shows or hides the object.',
    target: 'object',
    build: (g, id, o) =>
      place(
        g,
        o,
        [
          ['key', 'input.keyboard', { key: 'Space' }, 0, 0],
          ['tog', 'logic.toggle', { initial: true }, 1, 0],
          ['out', 'output.setVisible', { object: id }, 2, 0],
        ],
        [
          ['key', 'down', 'tog', 'toggle'],
          ['tog', 'on', 'out', 'visible'],
        ],
        'Keyboard (Space) → Toggle → Set Visible. Focus the viewport while playing, then press Space.',
      ),
  },
  {
    id: 'timer-pulse',
    label: 'Timer → color pulse',
    description: 'Every second the mesh switches between two colors.',
    target: 'mesh',
    build: (g, id, o) =>
      place(
        g,
        o,
        [
          ['tm', 'input.timer', { interval: 1, mode: 'repeat' }, 0, 0],
          ['tog', 'logic.toggle', { initial: false }, 1, 0],
          ['a', 'logic.color', { color: '#7c5cffff' }, 1, 1],
          ['b', 'logic.color', { color: '#ffb547ff' }, 1, 2],
          ['sw', 'logic.switch', { valueType: 'vec4' }, 2, 0],
          ['out', 'output.setColor', { object: id, target: 'material.color' }, 3, 0],
        ],
        [
          ['tm', 'tick', 'tog', 'toggle'],
          ['tog', 'on', 'sw', 'condition'],
          ['a', 'color', 'sw', 'ifTrue'],
          ['b', 'color', 'sw', 'ifFalse'],
          ['sw', 'result', 'out', 'color'],
        ],
        'Timer (1 s) → Toggle → Switch between two colors → Set Color.',
      ),
  },
];

/** Inline values for unconnected inputs that the templates rely on. */
const INPUT_DEFAULTS: Record<string, Record<string, Record<string, number>>> = {
  'scroll-camera': { 'logic.mapRange': { fromMin: 0, fromMax: 1, toMin: 8, toMax: 3 } },
  'hover-grow': { 'logic.switch': { ifTrue: 1.2, ifFalse: 1 } },
};

export function templateTargets(doc: ProjectDocument, target: TemplateTarget) {
  return doc.scene.objects.filter((o) =>
    target === 'camera' ? o.kind === 'camera' : target === 'mesh' ? o.kind === 'mesh' || o.kind === 'text' : o.kind !== 'light',
  );
}

/** Insert a template into a draft document; returns the new item ids. */
export function insertTemplate(doc: ProjectDocument, templateId: string, targetId: string, origin: Vec2): string[] {
  const t = TEMPLATES.find((x) => x.id === templateId);
  if (!t) throw new Error(`Unknown template “${templateId}”.`);
  if (!templateTargets(doc, t.target).some((o) => o.id === targetId)) throw new Error('Pick a valid target object for this template.');
  const before = new Set(doc.nodeGraph.nodes.map((n) => n.id));
  const ids = t.build(doc.nodeGraph, targetId, origin);
  const defaults = INPUT_DEFAULTS[t.id] ?? {};
  for (const node of doc.nodeGraph.nodes) {
    if (before.has(node.id)) continue;
    const values = defaults[node.type];
    if (values) node.params = { ...node.params, ...values };
  }
  return ids;
}
