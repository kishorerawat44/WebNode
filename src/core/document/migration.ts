/**
 * Schema migrations — the serialized schema is versioned and loading an
 * older version applies migrations stepwise (docs/ARCHITECTURE.md §4,
 * TD-014a, docs/PROJECT_FORMAT.md).
 *
 *   v0 (no schemaVersion) → v1: fill the v1 structure from the v1 template,
 *                               keeping every stored value.
 *   v1 → v2: pages/elements, unified scene objects (cameras and lights are
 *            objects), materials, assets, timeline settings, graph comments,
 *            export settings (docs/PHASE4_EDITOR_WORKSPACE_ARCHITECTURE.md §8).
 *   v2 → v3: Lighting & Glow library (docs/LIGHTING.md). Every new field is
 *            optional (lightmap, emissive pattern, reflection, area light
 *            size, fog mode / height fog, glow), so a v2 document is a valid
 *            v3 document as-is: only the version changes. The bump exists so
 *            older builds refuse v3 files instead of silently dropping the
 *            lighting data on load-and-save.
 *
 * Rules (§8): pure, deterministic, idempotent (current-version input is returned
 * unchanged), never mutates its input, ids preserved, names generated
 * deterministically, and every v1 entity keeps its original data under
 * `extra.v1` so nothing is lost.
 */
import {
  DOCUMENT_SCHEMA_VERSION,
  INTERPOLATIONS,
  type AnimationTrack,
  type ElementStyle,
  type ElementType,
  type GeometryType,
  type Interpolation,
  type LightType,
  type ProjectDocument,
  type SceneObject,
  type WebElement,
} from './types';
import {
  APP_NAME,
  ELEMENT_LABELS,
  GEOMETRY_DEFAULTS,
  GEOMETRY_LABELS,
  LIGHT_LABELS,
  defaultCamera,
  defaultLight,
  defaultMaterial,
} from './factory';
import { DocumentValidationError, assertValidV1Structure } from './validate';
import type {
  V1ProjectDocument,
  V1SceneCamera,
  V1SceneLight,
  V1SceneObject,
  V1SectionLayout,
  V1WebsiteSection,
} from './v1';

const V1_SECTIONS = ['meta', 'website', 'scene', 'animations', 'effects', 'nodeGraph'] as const;

type Rec = Record<string, unknown>;
const isRecord = (v: unknown): v is Rec => v !== null && typeof v === 'object' && !Array.isArray(v);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Migrate a raw parsed object to the current schema version. */
export function migrateDocument(raw: Rec | Partial<ProjectDocument>): ProjectDocument {
  const input = raw as Rec;
  const meta = isRecord(input.meta) ? input.meta : undefined;
  const schemaVersion = typeof meta?.schemaVersion === 'number' ? meta.schemaVersion : 0;

  if (schemaVersion > DOCUMENT_SCHEMA_VERSION) {
    throw new Error(
      `Cannot migrate project file: schema version ${schemaVersion} is newer than this app supports (${DOCUMENT_SCHEMA_VERSION})`,
    );
  }
  // Current → current is a no-op (idempotent); structural validation runs afterwards.
  if (schemaVersion === DOCUMENT_SCHEMA_VERSION) return input as unknown as ProjectDocument;
  if (schemaVersion === 2) return migrateV2ToV3(input, 2);

  // Old files are validated against the v1 schema first, so migration only
  // sees well-formed v1 data and error paths match the file the user has.
  const v1 = assertValidV1Structure(migrateToV1(input));
  return migrateV2ToV3(migrateV1ToV2(v1, schemaVersion) as unknown as Rec, schemaVersion);
}

/* ------------------------------------------------------------------ */
/* v2 → v3                                                             */
/* ------------------------------------------------------------------ */

/** v2 → v3: additive optional lighting fields only, so the data is kept verbatim. */
function migrateV2ToV3(v2: Rec, fromVersion: number): ProjectDocument {
  const doc = clone(v2) as unknown as ProjectDocument;
  doc.meta = { ...doc.meta, schemaVersion: DOCUMENT_SCHEMA_VERSION, migratedFrom: fromVersion };
  return doc;
}

/* ------------------------------------------------------------------ */
/* v0 → v1                                                             */
/* ------------------------------------------------------------------ */

function migrateToV1(raw: Rec): V1ProjectDocument {
  // A section that is present but not an object is corruption, not an old
  // schema — reject it instead of spreading it into the template.
  const wrongType = V1_SECTIONS.filter((key) => {
    const value = raw[key];
    return value !== undefined && !isRecord(value);
  });
  if (wrongType.length > 0) {
    throw new DocumentValidationError(wrongType.map((key) => `${key} must be an object`));
  }
  const rawScene = raw.scene as Rec | undefined;
  if (rawScene?.environment !== undefined && !isRecord(rawScene.environment)) {
    throw new DocumentValidationError(['scene.environment must be an object']);
  }

  const meta = (raw.meta ?? {}) as Rec;
  const website = (raw.website ?? {}) as Rec;
  const scene = (rawScene ?? {}) as Rec;
  const animations = (raw.animations ?? {}) as Rec;
  const effects = (raw.effects ?? {}) as Rec;
  const nodeGraph = (raw.nodeGraph ?? {}) as Rec;
  const now = Date.now();
  const listOr = (v: unknown) => (v === undefined ? [] : v);

  const v1 = {
    meta: {
      createdBy: APP_NAME,
      ...meta,
      id: meta.id ?? `doc_migrated_${typeof meta.createdAt === 'number' ? meta.createdAt : now}`,
      name: typeof meta.name === 'string' ? meta.name : 'Untitled Project',
      schemaVersion: 1,
      createdAt: meta.createdAt ?? now,
      updatedAt: meta.updatedAt ?? meta.createdAt ?? now,
    },
    website: { ...website, sections: listOr(website.sections) },
    scene: {
      ...scene,
      objects: listOr(scene.objects),
      cameras: listOr(scene.cameras),
      lights: listOr(scene.lights),
      environment: { preset: 'studio', exposure: 1, toneMapping: 'aces', ...(scene.environment as Rec | undefined) },
    },
    animations: { ...animations, tracks: listOr(animations.tracks) },
    effects: { ...effects, instances: listOr(effects.instances) },
    nodeGraph: { ...nodeGraph, nodes: listOr(nodeGraph.nodes), edges: listOr(nodeGraph.edges) },
  };
  return v1 as unknown as V1ProjectDocument;
}

/* ------------------------------------------------------------------ */
/* v1 → v2                                                             */
/* ------------------------------------------------------------------ */

const SECTION_TYPE_MAP: Record<string, ElementType> = {
  container: 'container',
  text: 'text',
  image: 'image',
  video: 'video',
  button: 'button',
  navigation: 'navigation',
  'portfolio-grid': 'container',
  form: 'container',
  footer: 'section',
  '3d-section': 'scene3d',
};

const ALIGN: Record<string, string> = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch' };
const JUSTIFY: Record<string, string> = { start: 'flex-start', center: 'center', end: 'flex-end', between: 'space-between' };
const GEOMETRIES = new Set<GeometryType>(['box', 'sphere', 'plane', 'cylinder', 'cone', 'torus']);
const LIGHT_TYPES = new Set<LightType>(['directional', 'point', 'spot', 'ambient', 'hemisphere']);

const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);
const vec3 = (v: unknown, fallback: number) => {
  const r = isRecord(v) ? v : {};
  return { x: num(r.x, fallback), y: num(r.y, fallback), z: num(r.z, fallback) };
};
const box4 = (v: unknown) => {
  if (!isRecord(v)) return undefined;
  return `${num(v.top, 0)}px ${num(v.right, 0)}px ${num(v.bottom, 0)}px ${num(v.left, 0)}px`;
};
const size = (v: unknown) => (v === 'full' ? '100%' : typeof v === 'number' ? `${v}px` : undefined);

function layoutToStyle(layout: Partial<V1SectionLayout> | undefined): ElementStyle {
  if (!isRecord(layout)) return {};
  const style: ElementStyle = {};
  if (layout.mode === 'flex' || layout.mode === 'grid') style.display = layout.mode;
  if (layout.mode === 'flex') {
    if (layout.direction) style.flexDirection = layout.direction;
    if (layout.wrap) style.flexWrap = 'wrap';
    if (layout.alignItems && ALIGN[layout.alignItems]) style.alignItems = ALIGN[layout.alignItems];
    if (layout.justifyContent && JUSTIFY[layout.justifyContent]) style.justifyContent = JUSTIFY[layout.justifyContent];
  }
  const padding = box4(layout.padding);
  if (padding) style.padding = padding;
  const margin = box4(layout.margin);
  if (margin) style.margin = margin;
  if (typeof layout.gap === 'number') style.gap = `${layout.gap}px`;
  const width = size(layout.width);
  if (width) style.width = width;
  const height = size(layout.height);
  if (height) style.height = height;
  return style;
}

function sectionToElement(section: V1WebsiteSection, index: number, counters: Map<string, number>): WebElement {
  const type = SECTION_TYPE_MAP[section.type] ?? 'container';
  const count = (counters.get(type) ?? 0) + 1;
  counters.set(type, count);
  const props: WebElement['props'] = {};
  if (isRecord(section.content)) {
    for (const [key, value] of Object.entries(section.content)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') props[key] = value;
    }
  }
  const responsive: WebElement['responsive'] = {};
  const overrides = isRecord(section.responsive) ? section.responsive.overrides : undefined;
  if (isRecord(overrides)) {
    for (const bp of ['tablet', 'mobile'] as const) {
      const o = overrides[bp];
      if (isRecord(o)) {
        responsive[bp] = Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === 'string')) as ElementStyle;
      }
    }
  }
  const layout = isRecord(section.layout) ? section.layout : undefined;
  return {
    id: section.id,
    name: `${ELEMENT_LABELS[type]} ${count}`,
    type,
    children: [],
    props,
    style: layoutToStyle(layout),
    responsive,
    visible: layout?.visible !== false,
    locked: layout?.locked === true,
    extra: { v1: clone(section), v1Index: index },
  };
}

function objectBase(id: string, name: string, kind: SceneObject['kind']): SceneObject {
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
    castShadow: kind === 'mesh' || kind === 'model',
    receiveShadow: kind === 'mesh' || kind === 'model',
  };
}

function cameraProps(source: Partial<V1SceneCamera> | Rec | undefined) {
  const c = defaultCamera();
  const s = (source ?? {}) as Rec;
  return { ...c, fov: num(s.fov, c.fov), near: num(s.near, c.near), far: num(s.far, c.far) };
}

function lightProps(source: Partial<V1SceneLight> | Rec | undefined) {
  const s = (source ?? {}) as Rec;
  const type = LIGHT_TYPES.has(s.type as LightType) ? (s.type as LightType) : 'point';
  const l = defaultLight(type);
  return { ...l, color: str(s.color, l.color), intensity: num(s.intensity, l.intensity) };
}

function migrateObjects(v1: V1ProjectDocument): { objects: SceneObject[]; activeCameraId: string | null } {
  const counters = new Map<string, number>();
  const nextName = (label: string) => {
    const n = (counters.get(label) ?? 0) + 1;
    counters.set(label, n);
    return `${label} ${n}`;
  };
  const cameras = new Map(v1.scene.cameras.map((c) => [c.id, c]));
  const lights = new Map(v1.scene.lights.map((l) => [l.id, l]));
  const used = new Set<string>();
  const objects: SceneObject[] = [];

  for (const o of v1.scene.objects as V1SceneObject[]) {
    const params = isRecord(o.params) ? o.params : {};
    let obj: SceneObject;
    switch (o.type) {
      case 'primitive': {
        const g = [params.geometry, params.shape, params.primitive].find((v) => GEOMETRIES.has(v as GeometryType));
        const geometry = (g as GeometryType | undefined) ?? 'box';
        obj = objectBase(o.id, nextName(GEOMETRY_LABELS[geometry]), 'mesh');
        obj.geometry = { type: geometry, params: { ...GEOMETRY_DEFAULTS[geometry] } };
        obj.material = defaultMaterial(str(params.color, '#8fa3ff'));
        break;
      }
      case 'model':
        obj = objectBase(o.id, nextName('Model'), 'model');
        obj.model = { assetId: str(params.assetId, ''), animation: null };
        break;
      case 'camera': {
        obj = objectBase(o.id, nextName('Camera'), 'camera');
        obj.camera = cameraProps(cameras.get(o.id) ?? params);
        if (cameras.has(o.id)) used.add(`camera:${o.id}`);
        break;
      }
      case 'light': {
        const l = lights.get(o.id) ?? params;
        obj = objectBase(o.id, nextName(LIGHT_LABELS[lightProps(l).type]), 'light');
        obj.light = lightProps(l);
        obj.castShadow = (lights.get(o.id)?.castShadow ?? params.castShadow) === true;
        if (lights.has(o.id)) used.add(`light:${o.id}`);
        break;
      }
      default:
        obj = objectBase(o.id, nextName('Group'), 'group');
    }
    obj.parent = typeof o.parent === 'string' ? o.parent : null;
    obj.position = vec3(o.position, 0);
    obj.rotation = vec3(o.rotation, 0);
    obj.scale = vec3(o.scale, 1);
    obj.visible = o.visible !== false;
    obj.extra = { v1: clone(o) };
    objects.push(obj);
  }

  // Cameras / lights that only existed in the separate v1 collections.
  // v1 kept cameras/lights in separate collections, so their ids could
  // collide with an unrelated object. Such entries get a deterministic
  // suffixed id (the original id stays in extra).
  const taken = new Set(objects.map((o) => o.id));
  const freeId = (id: string, suffix: string) => {
    if (!taken.has(id)) return id;
    let candidate = `${id}__${suffix}`;
    for (let i = 2; taken.has(candidate); i++) candidate = `${id}__${suffix}${i}`;
    return candidate;
  };
  for (const cam of v1.scene.cameras) {
    if (used.has(`camera:${cam.id}`)) continue;
    const id = freeId(cam.id, 'camera');
    taken.add(id);
    const obj = objectBase(id, nextName('Camera'), 'camera');
    obj.position = vec3(cam.position, 0);
    obj.rotation = vec3(cam.rotation, 0);
    obj.camera = cameraProps(cam);
    obj.extra = { v1Camera: clone(cam) };
    objects.push(obj);
  }
  for (const light of v1.scene.lights) {
    if (used.has(`light:${light.id}`)) continue;
    const props = lightProps(light);
    const id = freeId(light.id, 'light');
    taken.add(id);
    const obj = objectBase(id, nextName(LIGHT_LABELS[props.type]), 'light');
    obj.position = vec3(light.position, 0);
    obj.light = props;
    obj.castShadow = light.castShadow === true;
    obj.extra = { v1Light: clone(light) };
    objects.push(obj);
  }
  // Keep both representations of a duplicated camera/light (§8 "no data loss").
  for (const obj of objects) {
    if (obj.extra && 'v1' in obj.extra) {
      const cam = cameras.get(obj.id);
      const light = lights.get(obj.id);
      if (cam && obj.kind === 'camera') obj.extra.v1Camera = clone(cam);
      if (light && obj.kind === 'light') obj.extra.v1Light = clone(light);
    }
  }

  const active = v1.scene.cameras.find((c) => c.active === true);
  const activeObj = active
    ? objects.find((o) => o.kind === 'camera' && (o.extra?.v1Camera as Rec | undefined)?.id === active.id)
    : undefined;
  return { objects, activeCameraId: activeObj ? activeObj.id : null };
}

/** v1 camera/light properties lived at the top level; v2 nests them. */
function remapTrackProperty(property: string, target: SceneObject | undefined): string {
  if (!target) return property;
  if (target.kind === 'camera' && ['fov', 'near', 'far'].includes(property)) return `camera.${property}`;
  if (target.kind === 'light' && ['intensity'].includes(property)) return `light.${property}`;
  return property;
}

function migrateV1ToV2(v1: V1ProjectDocument, fromVersion: number): ProjectDocument {
  const counters = new Map<string, number>();
  const sections = Array.isArray(v1.website.sections) ? v1.website.sections : [];
  const elements = sections.map((s, i) => (isRecord(s) ? sectionToElement(s, i, counters) : (s as never)));
  const { objects, activeCameraId } = migrateObjects(v1);
  const byId = new Map(objects.map((o) => [o.id, o]));

  const tracks: AnimationTrack[] = v1.animations.tracks.map((t) => ({
    id: t.id,
    targetId: t.targetId,
    property: remapTrackProperty(t.property, byId.get(t.targetId)),
    visible: t.visible,
    locked: t.locked,
    keyframes: (Array.isArray(t.keyframes) ? t.keyframes : []).map((k) => ({
      id: k.id,
      time: k.time,
      value: k.value,
      interpolation: INTERPOLATIONS.includes(k.interpolation as Interpolation) ? (k.interpolation as Interpolation) : 'linear',
    })),
  }));
  const lastKey = Math.max(0, ...tracks.flatMap((t) => t.keyframes.map((k) => (Number.isFinite(k.time) ? k.time : 0))));

  const env = v1.scene.environment;
  const name = v1.meta.name;
  return {
    meta: {
      id: v1.meta.id,
      schemaVersion: 2,
      name,
      createdAt: v1.meta.createdAt,
      updatedAt: v1.meta.updatedAt,
      createdBy: v1.meta.createdBy,
      migratedFrom: fromVersion,
    },
    website: {
      pages: [
        {
          id: 'page_home',
          name: 'Home',
          slug: '',
          title: name,
          root: elements.map((e) => e.id),
          elements,
        },
      ],
      theme: { fontFamily: 'Inter, system-ui, sans-serif', background: '#0b0d12', text: '#e8eaf0', accent: '#6c8cff' },
    },
    scene: {
      objects,
      activeCameraId,
      environment: {
        background: '#101218',
        preset: env.preset,
        exposure: env.exposure,
        toneMapping: env.toneMapping,
        fog: null,
      },
    },
    assets: [],
    animations: { duration: Math.max(5, Math.ceil(lastKey)), fps: 30, loop: true, autoplay: true, tracks },
    effects: { instances: v1.effects.instances.map((e) => clone(e)) },
    nodeGraph: {
      nodes: v1.nodeGraph.nodes.map((n) => ({ ...clone(n), typeVersion: 1 })),
      edges: v1.nodeGraph.edges.map((e) => clone(e)),
      comments: [],
    },
    exportSettings: { siteTitle: name, description: '', language: 'en', includeProjectFile: true, maxPixelRatio: 2 },
  };
}
