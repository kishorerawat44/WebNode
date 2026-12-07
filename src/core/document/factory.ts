/**
 * Document factory — creates valid NODEWEB project documents and the
 * default values of every entity (objects, materials, lights, elements…).
 * All "create X" defaults live here so the editor, migration, AI apply and
 * tests build identical entities.
 */
import {
  DOCUMENT_SCHEMA_VERSION,
  type CameraProps,
  type ElementType,
  type GeometryType,
  type LightProps,
  type LightType,
  type Material,
  type Page,
  type ProjectDocument,
  type SceneObject,
  type WebElement,
} from './types';
import { createId } from './ids';

/** Application name recorded in document meta. */
export const APP_NAME = 'NODEWEB';

/** Create an empty project document with the given name (one empty page). */
export function createEmptyProject(name: string, now = Date.now()): ProjectDocument {
  const projectName = name.trim() || 'Untitled Project';
  return {
    meta: {
      id: createId('doc'),
      schemaVersion: DOCUMENT_SCHEMA_VERSION,
      name: projectName,
      createdAt: now,
      updatedAt: now,
      createdBy: APP_NAME,
    },
    website: {
      pages: [createPage('Home', '')],
      theme: { fontFamily: 'Inter, system-ui, sans-serif', background: '#0b0d12', text: '#e8eaf0', accent: '#6c8cff' },
    },
    scene: {
      objects: [],
      activeCameraId: null,
      environment: { background: '#101218', preset: 'studio', exposure: 1, toneMapping: 'aces', fog: null },
    },
    assets: [],
    animations: { duration: 5, fps: 30, loop: true, autoplay: true, tracks: [] },
    effects: { instances: [] },
    nodeGraph: { nodes: [], edges: [], comments: [] },
    exportSettings: {
      siteTitle: projectName,
      description: '',
      language: 'en',
      includeProjectFile: true,
      maxPixelRatio: 2,
    },
  };
}

export function createPage(name: string, slug: string, id = createId('page')): Page {
  return { id, name, slug, title: name, root: [], elements: [] };
}

/* ------------------------------------------------------------------ */
/* Scene defaults                                                      */
/* ------------------------------------------------------------------ */

export const GEOMETRY_DEFAULTS: Readonly<Record<GeometryType, Record<string, number>>> = {
  box: { width: 1, height: 1, depth: 1 },
  sphere: { radius: 0.5, widthSegments: 32, heightSegments: 16 },
  plane: { width: 2, height: 2 },
  cylinder: { radiusTop: 0.5, radiusBottom: 0.5, height: 1, radialSegments: 32 },
  cone: { radius: 0.5, height: 1, radialSegments: 32 },
  torus: { radius: 0.5, tube: 0.18, radialSegments: 16, tubularSegments: 48 },
};

export const GEOMETRY_LABELS: Readonly<Record<GeometryType, string>> = {
  box: 'Cube',
  sphere: 'Sphere',
  plane: 'Plane',
  cylinder: 'Cylinder',
  cone: 'Cone',
  torus: 'Torus',
};

export function defaultMaterial(color = '#8fa3ff'): Material {
  return {
    type: 'standard',
    color,
    metalness: 0.1,
    roughness: 0.5,
    opacity: 1,
    transparent: false,
    emissive: '#000000',
    emissiveIntensity: 1,
    map: null,
    normalMap: null,
    uvRepeat: { x: 1, y: 1 },
    uvOffset: { x: 0, y: 0 },
    wireframe: false,
    doubleSided: false,
  };
}

export function defaultLight(type: LightType): LightProps {
  const light: LightProps = {
    type,
    color: '#ffffff',
    groundColor: '#444466',
    intensity: type === 'ambient' ? 0.4 : type === 'hemisphere' ? 0.6 : type === 'directional' ? 1.5 : type === 'area' ? 4 : 20,
    distance: 0,
    angle: Math.PI / 6,
    penumbra: 0.3,
    decay: 2,
  };
  if (type === 'area') {
    light.width = 2;
    light.height = 1;
  }
  return light;
}

export function defaultCamera(): CameraProps {
  return { projection: 'perspective', fov: 50, near: 0.1, far: 200, zoom: 1 };
}

function baseObject(kind: SceneObject['kind'], name: string, id: string): SceneObject {
  return {
    id,
    name,
    kind,
    parent: null,
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    visible: true,
    locked: false,
    castShadow: kind === 'mesh' || kind === 'model' || kind === 'text',
    receiveShadow: kind === 'mesh' || kind === 'model',
  };
}

export function createMesh(type: GeometryType, name = GEOMETRY_LABELS[type], id = createId('obj')): SceneObject {
  const obj = baseObject('mesh', name, id);
  obj.geometry = { type, params: { ...GEOMETRY_DEFAULTS[type] } };
  obj.material = defaultMaterial();
  if (type === 'plane') obj.rotation.x = -Math.PI / 2;
  return obj;
}

export const LIGHT_LABELS: Readonly<Record<LightType, string>> = {
  directional: 'Directional Light',
  point: 'Point Light',
  spot: 'Spot Light',
  ambient: 'Ambient Light',
  hemisphere: 'Hemisphere Light',
  area: 'Area Light',
};

export function createLight(type: LightType, name = LIGHT_LABELS[type], id = createId('obj')): SceneObject {
  const obj = baseObject('light', name, id);
  obj.light = defaultLight(type);
  obj.castShadow = type === 'directional' || type === 'spot';
  if (type !== 'ambient' && type !== 'hemisphere') obj.position = { x: 3, y: 5, z: 4 };
  // An area light shines along its local −Z: face it down, like a ceiling panel.
  if (type === 'area') {
    obj.position = { x: 0, y: 3, z: 0 };
    obj.rotation = { x: -Math.PI / 2, y: 0, z: 0 };
  }
  return obj;
}

export function createCamera(name = 'Camera', id = createId('obj')): SceneObject {
  const obj = baseObject('camera', name, id);
  obj.camera = defaultCamera();
  obj.position = { x: 0, y: 1.5, z: 6 };
  return obj;
}

export function createGroup(name = 'Group', id = createId('obj')): SceneObject {
  return baseObject('group', name, id);
}

export function createText(content = 'Hello', id = createId('obj')): SceneObject {
  const obj = baseObject('text', 'Text', id);
  obj.text = { content, size: 0.5 };
  obj.material = defaultMaterial('#ffffff');
  return obj;
}

export function createModel(assetId: string, name: string, id = createId('obj')): SceneObject {
  const obj = baseObject('model', name, id);
  obj.model = { assetId, animation: null };
  return obj;
}

/* ------------------------------------------------------------------ */
/* Website element defaults                                            */
/* ------------------------------------------------------------------ */

export const ELEMENT_LABELS: Readonly<Record<ElementType, string>> = {
  section: 'Section',
  container: 'Container',
  heading: 'Heading',
  text: 'Text',
  image: 'Image',
  button: 'Button',
  link: 'Link',
  navigation: 'Navigation',
  card: 'Card',
  scene3d: '3D Scene',
  video: 'Video',
  spacer: 'Spacer',
};

/** Element types that may contain children. */
export const CONTAINER_TYPES: ReadonlySet<ElementType> = new Set(['section', 'container', 'card', 'navigation']);

export function createElement(type: ElementType, id = createId('el')): WebElement {
  const el: WebElement = {
    id,
    name: ELEMENT_LABELS[type],
    type,
    children: [],
    props: {},
    style: {},
    responsive: {},
    visible: true,
    locked: false,
  };
  switch (type) {
    case 'section':
      el.style = { display: 'flex', flexDirection: 'column', gap: '16px', padding: '64px 48px', minHeight: '320px' };
      break;
    case 'container':
      el.style = { display: 'flex', flexDirection: 'row', gap: '16px', padding: '0px' };
      break;
    case 'card':
      el.style = {
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        padding: '24px',
        borderRadius: '12px',
        background: '#1a1d26',
      };
      break;
    case 'navigation':
      el.style = { display: 'flex', flexDirection: 'row', gap: '24px', padding: '16px 48px', alignItems: 'center' };
      break;
    case 'heading':
      el.props = { text: 'Heading', level: 2 };
      el.style = { fontSize: '40px', fontWeight: '700', margin: '0px' };
      break;
    case 'text':
      el.props = { text: 'Write something here.' };
      el.style = { fontSize: '16px', lineHeight: '1.6', margin: '0px' };
      break;
    case 'image':
      el.props = { assetId: '', alt: '' };
      el.style = { width: '100%', borderRadius: '8px' };
      break;
    case 'button':
      el.props = { text: 'Button', href: '' };
      el.style = {
        padding: '12px 24px',
        borderRadius: '8px',
        background: '#6c8cff',
        color: '#ffffff',
        fontWeight: '600',
        border: 'none',
      };
      break;
    case 'link':
      el.props = { text: 'Link', href: '#' };
      el.style = { color: '#6c8cff' };
      break;
    case 'scene3d':
      el.props = { interactive: true };
      el.style = { width: '100%', height: '480px', borderRadius: '12px' };
      break;
    case 'video':
      el.props = { src: '', autoplay: false, loop: false, muted: true, controls: true };
      el.style = { width: '100%' };
      break;
    case 'spacer':
      el.style = { height: '48px' };
      break;
  }
  return el;
}
