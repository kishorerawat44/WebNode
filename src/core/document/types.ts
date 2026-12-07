/**
 * Document model — the single source of truth (docs/ARCHITECTURE.md §4,
 * docs/PROJECT_FORMAT.md).
 *
 * A project is one serializable document: website pages and elements, the
 * 3D scene (unified objects with materials, lights and cameras), asset
 * metadata, the animation timeline, effects, the node graph and export
 * settings. Binary asset data is NOT stored here (it would bloat every
 * undo snapshot) — see src/core/assets/assetStore.ts.
 *
 * The schema is versioned (TD-014a); loading older documents applies
 * migrations (migration.ts). UI state (selection, panels, editor camera,
 * tools) is session state and never lives here (D5).
 */

/** Schema version of the document model written by this build. */
export const DOCUMENT_SCHEMA_VERSION = 3 as const;

/** File extension for NODEWEB project files. */
export const PROJECT_FILE_EXTENSION = 'nodeweb.json';

export interface DocumentMeta {
  /** Unique document id (stable across renames). */
  id: string;
  /** Document schema version (see DOCUMENT_SCHEMA_VERSION). */
  schemaVersion: number;
  /** Project display name. */
  name: string;
  /** Creation time (epoch ms). */
  createdAt: number;
  /** Last modification time (epoch ms). */
  updatedAt: number;
  /** Application that last wrote the file. */
  createdBy: string;
  /** Schema version the project was originally migrated from (absent = created as v2). */
  migratedFrom?: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

/** Data that a migration could not map to a v2 field, kept verbatim (no data loss, §8). */
export type Extra = Record<string, unknown>;

/* ------------------------------------------------------------------ */
/* Website                                                            */
/* ------------------------------------------------------------------ */

export type BreakpointKey = 'desktop' | 'tablet' | 'mobile';
export const BREAKPOINTS: readonly BreakpointKey[] = ['desktop', 'tablet', 'mobile'];
/** Max viewport width (px) of each non-desktop breakpoint. */
export const BREAKPOINT_WIDTHS: Readonly<Record<BreakpointKey, number>> = { desktop: 1280, tablet: 834, mobile: 390 };

export type ElementType =
  | 'section'
  | 'container'
  | 'heading'
  | 'text'
  | 'image'
  | 'button'
  | 'link'
  | 'navigation'
  | 'card'
  | 'scene3d'
  | 'video'
  | 'spacer';

/**
 * Element style. Keys are a whitelist of CSS properties (see
 * src/website/styleKeys.ts); values are CSS values as strings.
 */
export type ElementStyle = Partial<Record<string, string>>;

export interface WebElement {
  id: string;
  name: string;
  type: ElementType;
  /** Ordered child element ids (containers only). */
  children: string[];
  /** Type-specific content: text, href, assetId, level, alt, … */
  props: Record<string, string | number | boolean>;
  /** Desktop (base) style. */
  style: ElementStyle;
  /** Per-breakpoint overrides; absent keys inherit from the larger breakpoint. */
  responsive: Partial<Record<'tablet' | 'mobile', ElementStyle>>;
  visible: boolean;
  locked: boolean;
  extra?: Extra;
}

export interface Page {
  id: string;
  name: string;
  /** URL path segment ('' = index). */
  slug: string;
  title: string;
  /** Ordered top-level element ids. */
  root: string[];
  /** All elements of this page (flat; tree via `root` + `children`). */
  elements: WebElement[];
}

export interface WebsiteTheme {
  fontFamily: string;
  background: string;
  text: string;
  accent: string;
}

export interface Website {
  pages: Page[];
  theme: WebsiteTheme;
}

/* ------------------------------------------------------------------ */
/* 3D scene                                                           */
/* ------------------------------------------------------------------ */

export type ObjectKind = 'mesh' | 'model' | 'group' | 'camera' | 'light' | 'text';

export type GeometryType = 'box' | 'sphere' | 'plane' | 'cylinder' | 'cone' | 'torus';

export interface Geometry {
  type: GeometryType;
  /** Geometry dimensions (width, height, depth, radius, tube, segments, …). */
  params: Record<string, number>;
}

export interface Material {
  type: 'standard' | 'basic';
  color: string;
  metalness: number;
  roughness: number;
  opacity: number;
  transparent: boolean;
  emissive: string;
  emissiveIntensity: number;
  /** Image asset ids. */
  map: string | null;
  normalMap: string | null;
  uvRepeat: Vec2;
  uvOffset: Vec2;
  wireframe: boolean;
  doubleSided: boolean;
  /*
   * Lighting & Glow library (optional; absent = off, so older v2 files
   * load unchanged — docs/LIGHTING.md).
   */
  /** Baked lightmap image asset id (uses the second UV set when the mesh has one). */
  lightMap?: string | null;
  /** Lightmap strength (default 1). */
  lightMapIntensity?: number;
  /** Procedural emissive pattern (LED dots / grid / lines), tinted by `emissive`. */
  emissivePattern?: EmissivePattern | null;
  /** Mirror reflection (flat plane meshes only). */
  reflection?: ReflectionProps | null;
}

export type EmissivePatternKind = 'dots' | 'grid' | 'lines';
export const EMISSIVE_PATTERN_KINDS: readonly EmissivePatternKind[] = ['dots', 'grid', 'lines'];

export interface EmissivePattern {
  kind: EmissivePatternKind;
  /** Repeats across the surface (cells per side), 1–200. */
  count: number;
  /** Lit part of each cell, 0.05–1. */
  size: number;
}

export interface ReflectionProps {
  /** 0 = no reflection, 1 = a perfect mirror. */
  strength: number;
  /** Reflection texture size in px (128–2048); lower is softer and faster. */
  resolution: number;
}

export type LightType = 'directional' | 'point' | 'spot' | 'ambient' | 'hemisphere' | 'area';

export interface LightProps {
  type: LightType;
  color: string;
  /** Hemisphere only. */
  groundColor: string;
  intensity: number;
  /** Point / spot: 0 = infinite. */
  distance: number;
  /** Spot: cone angle (radians) and penumbra (0..1). */
  angle: number;
  penumbra: number;
  decay: number;
  /** Area (rectangle) light size in metres; it shines along its local −Z. */
  width?: number;
  height?: number;
}

export interface CameraProps {
  projection: 'perspective' | 'orthographic';
  fov: number;
  near: number;
  far: number;
  /** Orthographic zoom. */
  zoom: number;
}

export interface ModelProps {
  assetId: string;
  /** Name of the GLB animation clip to play (null = none). */
  animation: string | null;
}

export interface TextProps {
  content: string;
  size: number;
}

export interface SceneObject {
  id: string;
  name: string;
  kind: ObjectKind;
  /** Parent object id (null = scene root). Order = array order. */
  parent: string | null;
  /** Local transform; rotation in radians (XYZ Euler). */
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  visible: boolean;
  locked: boolean;
  castShadow: boolean;
  receiveShadow: boolean;
  geometry?: Geometry;
  material?: Material;
  light?: LightProps;
  camera?: CameraProps;
  model?: ModelProps;
  text?: TextProps;
  extra?: Extra;
}

export interface Environment {
  /** Scene background colour. */
  background: string;
  /** Lighting preset name (informational). */
  preset: string;
  exposure: number;
  toneMapping: string;
  fog: Fog | null;
  /** Glow on bright / emissive parts (null or absent = off). */
  bloom?: Bloom | null;
}

export interface Fog {
  color: string;
  /** Linear fog: starts at `near`, full at `far` (metres from the camera). */
  near: number;
  far: number;
  /** 'linear' (default) or 'exp2' (density-based, softer). */
  mode?: 'linear' | 'exp2';
  /** exp2 density (0–1). */
  density?: number;
  /** Height fog: thickest below `heightBase`, thinning upward by `heightFalloff` per metre (0 / absent = off). */
  heightFalloff?: number;
  heightBase?: number;
}

export interface Bloom {
  /** Glow strength (0–3). */
  strength: number;
  /** Brightness above which pixels glow (0–1). */
  threshold: number;
  /** Glow spread (0–1). */
  radius: number;
}

export interface Scene {
  objects: SceneObject[];
  /** Camera object used by preview / export (null = default camera). */
  activeCameraId: string | null;
  environment: Environment;
}

/* ------------------------------------------------------------------ */
/* Assets (metadata only)                                              */
/* ------------------------------------------------------------------ */

export type AssetKind = 'image' | 'model';

export interface Asset {
  id: string;
  name: string;
  kind: AssetKind;
  mime: string;
  /** Size in bytes. */
  size: number;
  /** SHA-256 of the bytes (hex); key in the binary asset store. */
  hash: string;
  createdAt: number;
  width?: number;
  height?: number;
  /** GLB / glTF: animation clip names and node count. */
  animations?: string[];
  nodeCount?: number;
  /** GLB / glTF: bounding box of the default scene in model units (metres). */
  bounds?: { min: [number, number, number]; max: [number, number, number] };
}

/* ------------------------------------------------------------------ */
/* Animations                                                          */
/* ------------------------------------------------------------------ */

export type Interpolation =
  | 'linear'
  | 'ease-in'
  | 'ease-out'
  | 'ease-in-out'
  | 'cubic-in'
  | 'cubic-out'
  | 'cubic-in-out'
  | 'step';

export const INTERPOLATIONS: readonly Interpolation[] = [
  'linear',
  'ease-in',
  'ease-out',
  'ease-in-out',
  'cubic-in',
  'cubic-out',
  'cubic-in-out',
  'step',
];

export interface Keyframe {
  id: string;
  /** Time in seconds. */
  time: number;
  value: number;
  /** Easing from this keyframe to the next. */
  interpolation: Interpolation;
}

export interface AnimationTrack {
  id: string;
  /** Target scene object id. */
  targetId: string;
  /** Property path within the target (e.g. "position.x", "material.opacity"). */
  property: string;
  keyframes: Keyframe[];
  /** Disabled tracks do not animate. */
  visible: boolean;
  locked: boolean;
}

export interface Animations {
  /** Timeline length (seconds). */
  duration: number;
  fps: number;
  loop: boolean;
  /** Play the timeline automatically in preview / export. */
  autoplay: boolean;
  tracks: AnimationTrack[];
}

/* ------------------------------------------------------------------ */
/* Effects                                                             */
/* ------------------------------------------------------------------ */

export interface EffectInstance {
  id: string;
  /** Effect preset id (Particles, Ripple, Dissolve, …). */
  preset: string;
  /** Preset parameters overridable per instance. */
  params: Record<string, unknown>;
}

export interface Effects {
  instances: EffectInstance[];
}

/* ------------------------------------------------------------------ */
/* Node graph (Node Lab graph format + comments)                       */
/* ------------------------------------------------------------------ */

export type NodeCategory = 'input' | 'd3' | 'animation' | 'effects' | 'logic' | 'output';

export interface GraphNode {
  id: string;
  /** Registered node type id (Node Lab / app node). */
  type: string;
  typeVersion: number;
  category: NodeCategory;
  /** Node-type parameters and inline input values (LD-8). */
  params: Record<string, unknown>;
  /** Position in graph-editor space (px). */
  position: Vec2;
  collapsed: boolean;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  sourcePort: string;
  targetPort: string;
}

export interface GraphComment {
  id: string;
  text: string;
  position: Vec2;
  width: number;
  height: number;
  color: string;
}

export interface NodeGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  comments: GraphComment[];
}

/* ------------------------------------------------------------------ */
/* Export settings                                                     */
/* ------------------------------------------------------------------ */

export interface ExportSettings {
  siteTitle: string;
  description: string;
  language: string;
  /** Include the editable project file in the static site zip. */
  includeProjectFile: boolean;
  /** Cap on renderer device pixel ratio in the exported site. */
  maxPixelRatio: number;
}

/* ------------------------------------------------------------------ */
/* Root document                                                       */
/* ------------------------------------------------------------------ */

export interface ProjectDocument {
  meta: DocumentMeta;
  website: Website;
  scene: Scene;
  assets: Asset[];
  animations: Animations;
  effects: Effects;
  nodeGraph: NodeGraph;
  exportSettings: ExportSettings;
}
