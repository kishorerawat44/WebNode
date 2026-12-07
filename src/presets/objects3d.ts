/**
 * 3D presets: drag into the 3D viewport (dropped on the ground where the
 * cursor points) or click + to add at the centre. Everything created is a
 * normal scene object, keyframe track or Node Lab node.
 */
import type { ProjectDocument, SceneObject, Vec3 } from '../core/document/types';
import type { ScenePreset } from './types';
import { animate, at, camera, group, interaction, light, loopMotion, mesh, text3d } from './sceneKit';

/** Loop length for looping motions: the current timeline length (at least 4 s), so loops stay seamless. */
const loopLength = (doc: ProjectDocument) => Math.max(4, doc.animations.duration);

/**
 * The NOVA Orb device: frosted glass sphere, glowing core, three orbit
 * rings and a graphite base. Exported for the demo project.
 */
export function buildOrb(doc: ProjectDocument, origin: Vec3, name = 'NOVA Orb'): { root: SceneObject; shell: SceneObject; rings: SceneObject } {
  const total = loopLength(doc);
  const root = group(doc, { name, position: origin });
  const base = mesh(doc, 'cylinder', {
    name: 'Base',
    parent: root.id,
    position: { y: 0.12 },
    params: { radiusTop: 0.62, radiusBottom: 0.72, height: 0.24, radialSegments: 64 },
    material: { color: '#2a2d34', metalness: 0.7, roughness: 0.35 },
  });
  mesh(doc, 'torus', {
    name: 'Base light',
    parent: base.id,
    position: { y: 0.125 },
    rotation: { x: 90 },
    params: { radius: 0.6, tube: 0.015, radialSegments: 12, tubularSegments: 96 },
    material: { color: '#59e6ff', emissive: '#59e6ff', emissiveIntensity: 2.5 },
    castShadow: false,
  });
  const body = group(doc, { name: 'Body', parent: root.id, position: { y: 1.25 } });
  const shell = mesh(doc, 'sphere', {
    name: 'Glass shell',
    parent: body.id,
    params: { radius: 0.9, widthSegments: 64, heightSegments: 32 },
    material: { color: '#dfe9ff', metalness: 0.1, roughness: 0.15, opacity: 0.35 },
  });
  mesh(doc, 'sphere', {
    name: 'Core',
    parent: body.id,
    params: { radius: 0.32, widthSegments: 48, heightSegments: 24 },
    material: { color: '#7ff3ff', emissive: '#38d9ff', emissiveIntensity: 3 },
    castShadow: false,
  });
  const rings = group(doc, { name: 'Rings', parent: body.id });
  const ringSpec: [string, string, number, Vec3][] = [
    ['Ring cyan', '#38d9ff', 1.12, { x: 90, y: 0, z: 0 }],
    ['Ring violet', '#9b6bff', 1.22, { x: 70, y: 0, z: 35 }],
    ['Ring magenta', '#ff5fd2', 1.32, { x: 110, y: 0, z: -35 }],
  ];
  for (const [n, c, r, rot] of ringSpec) {
    mesh(doc, 'torus', {
      name: n,
      parent: rings.id,
      rotation: rot,
      params: { radius: r, tube: 0.02, radialSegments: 12, tubularSegments: 128 },
      material: { color: c, emissive: c, emissiveIntensity: 2.2, metalness: 0.2, roughness: 0.3 },
      castShadow: false,
    });
  }
  light(doc, 'point', { name: 'Core glow', parent: body.id, color: '#59e6ff', intensity: 6, castShadow: false });
  loopMotion(doc, rings, 'spin', total, total, { axis: 'y' });
  loopMotion(doc, body, 'float', 4, total, { amount: 0.12 });
  return { root, shell, rings };
}

const preset = (id: string, label: string, description: string, build: ScenePreset['build']): ScenePreset => ({ kind: 'object3d', id, label, description, build });

export const OBJECT_PRESETS: readonly ScenePreset[] = [
  preset('object.orb', 'Glowing orb device', 'Glass sphere, glowing core and spinning orbit rings on a base. Hover it while playing.', (doc, o) => {
    const { root, shell } = buildOrb(doc, o);
    interaction(doc, 'hover-grow', shell.id);
    return [root.id];
  }),
  preset('object.interactive-cube', 'Interactive cube', 'Click it to spin, hover it to grow (press Play).', (doc, o) => {
    const cube = mesh(doc, 'box', { name: 'Interactive cube', position: at(o, 0, 0.6), scale: 1.2, material: { color: '#6c8cff', metalness: 0.3, roughness: 0.35 } });
    interaction(doc, 'click-spin', cube.id);
    interaction(doc, 'hover-grow', cube.id);
    return [cube.id];
  }),
  preset('object.floating-shapes', 'Floating shapes', 'Five colourful shapes gently floating and turning.', (doc, o) => {
    const total = loopLength(doc);
    const root = group(doc, { name: 'Floating shapes', position: o });
    const shapes: [Parameters<typeof mesh>[1], string, Vec3][] = [
      ['sphere', '#6c8cff', { x: -1.6, y: 1.2, z: 0 }],
      ['box', '#ff6ad5', { x: -0.5, y: 1.8, z: -0.6 }],
      ['torus', '#38d9ff', { x: 0.6, y: 1.1, z: 0.3 }],
      ['cone', '#ffb84d', { x: 1.6, y: 1.6, z: -0.3 }],
      ['cylinder', '#9b6bff', { x: 0.1, y: 2.4, z: 0.4 }],
    ];
    shapes.forEach(([type, color, p], i) => {
      const m = mesh(doc, type, { parent: root.id, position: p, scale: 0.6, rotation: { x: 20 * i, z: 15 * i }, material: { color, metalness: 0.25, roughness: 0.3 } });
      loopMotion(doc, m, 'float', 3 + (i % 3), total, { amount: 0.15 + 0.05 * i });
      loopMotion(doc, m, 'spin', total, total, { axis: i % 2 ? 'x' : 'y' });
    });
    return [root.id];
  }),
  preset('object.pedestal', 'Product pedestal', 'Display stand with a glowing edge for showing a product or model.', (doc, o) => {
    const root = group(doc, { name: 'Pedestal', position: o });
    mesh(doc, 'cylinder', { name: 'Stand', parent: root.id, position: { y: 0.3 }, params: { radiusTop: 1, radiusBottom: 1.1, height: 0.6, radialSegments: 64 }, material: { color: '#1d2027', metalness: 0.6, roughness: 0.4 } });
    mesh(doc, 'torus', {
      name: 'Glow edge',
      parent: root.id,
      position: { y: 0.6 },
      rotation: { x: 90 },
      params: { radius: 1, tube: 0.02, radialSegments: 12, tubularSegments: 128 },
      material: { color: '#6c8cff', emissive: '#6c8cff', emissiveIntensity: 2.5 },
      castShadow: false,
    });
    const item = mesh(doc, 'box', { name: 'Product (replace me)', parent: root.id, position: { y: 1.1 }, scale: 0.7, rotation: { y: 30 }, material: { color: '#e8ecf5', metalness: 0.2, roughness: 0.25 } });
    animate(doc, item, 'pop-in', { duration: 1 });
    return [root.id];
  }),
  preset('object.stage', 'Studio floor', 'Large dark floor disc that catches shadows, with a soft rim light.', (doc, o) => {
    const root = group(doc, { name: 'Studio floor', position: o });
    mesh(doc, 'cylinder', { name: 'Floor', parent: root.id, position: { y: -0.02 }, params: { radiusTop: 8, radiusBottom: 8, height: 0.04, radialSegments: 96 }, material: { color: '#14161c', metalness: 0.1, roughness: 0.85 }, castShadow: false, receiveShadow: true });
    light(doc, 'spot', { name: 'Rim light', parent: root.id, position: { x: -4, y: 6, z: -4 }, color: '#9b6bff', intensity: 80 });
    return [root.id];
  }),
  preset('object.lighting', 'Three-point lighting', 'Key, fill and rim lights plus soft ambient: a clean product-shot setup.', (doc, o) => {
    const root = group(doc, { name: 'Three-point lighting', position: o });
    light(doc, 'directional', { name: 'Key light', parent: root.id, position: { x: 4, y: 6, z: 4 }, intensity: 2.2 });
    light(doc, 'point', { name: 'Fill light', parent: root.id, position: { x: -4, y: 2.5, z: 3 }, color: '#bcd2ff', intensity: 12, castShadow: false });
    light(doc, 'spot', { name: 'Rim light', parent: root.id, position: { x: 0, y: 4, z: -5 }, color: '#ff8fe0', intensity: 60, castShadow: false });
    light(doc, 'hemisphere', { name: 'Ambient', parent: root.id, color: '#cfe0ff', groundColor: '#1a1a2a', intensity: 0.5 });
    return [root.id];
  }),
  preset('object.title', '3D title', 'Glowing 3D text that rises into view.', (doc, o) => {
    const t = text3d(doc, 'HELLO', { name: '3D title', position: at(o, 0, 1.2), size: 0.8, material: { color: '#ffffff', emissive: '#6c8cff', emissiveIntensity: 0.6 } });
    animate(doc, t, 'rise-in', { duration: 1.4 });
    return [t.id];
  }),
  preset('object.scroll-camera', 'Scroll camera', 'A camera that moves closer as the page scrolls; becomes the active camera.', (doc, o) => {
    const cam = camera(doc, { name: 'Scroll camera', position: { x: o.x, y: 1.5, z: 8 }, pitch: 6, makeActive: true });
    interaction(doc, 'scroll-camera', cam.id);
    return [cam.id];
  }),
];
