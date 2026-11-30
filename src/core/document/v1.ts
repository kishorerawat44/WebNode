/**
 * Frozen schema v1 types (NODEWEB ≤ Milestone 3.1R). Used only by the
 * v1 → v2 migration (migration.ts). Never change these: they describe
 * files that already exist on users' disks.
 */
export interface V1DocumentMeta {
  id: string;
  schemaVersion: number;
  name: string;
  createdAt: number;
  updatedAt: number;
  createdBy: string;
}

export type V1SectionType =
  | 'container'
  | 'text'
  | 'image'
  | 'video'
  | 'button'
  | 'navigation'
  | 'portfolio-grid'
  | 'form'
  | 'footer'
  | '3d-section';

export type V1BreakpointKey = 'desktop' | 'tablet' | 'mobile';

export interface V1ResponsiveValues {
  /** Per-breakpoint override values; absent = inherit from desktop. */
  overrides: Partial<Record<V1BreakpointKey, Record<string, string>>>;
}

export interface V1SectionLayout {
  /** Layout mode: flow / flex / grid (§5.2.1). */
  mode: 'flow' | 'flex' | 'grid';
  /** Flex/grid direction controls. */
  direction: 'row' | 'column';
  wrap: boolean;
  /** Spacing (px). */
  padding: { top: number; right: number; bottom: number; left: number };
  margin: { top: number; right: number; bottom: number; left: number };
  gap: number;
  /** Alignment. */
  alignItems: 'start' | 'center' | 'end' | 'stretch';
  justifyContent: 'start' | 'center' | 'end' | 'between';
  /** Sizing. */
  width: 'auto' | 'full' | number;
  height: 'auto' | 'full' | number;
  /** Visibility toggle (§5.2.1 hierarchy controls). */
  visible: boolean;
  locked: boolean;
}

export interface V1WebsiteSection {
  id: string;
  type: V1SectionType;
  /** Ordered children (components/containers) within the section. */
  children: string[];
  content: Record<string, unknown>;
  layout: V1SectionLayout;
  responsive: V1ResponsiveValues;
}

export interface V1Website {
  /** Ordered sections (page order). */
  sections: V1WebsiteSection[];
}

/* ------------------------------------------------------------------ */
/* 3D scene                                                           */
/* ------------------------------------------------------------------ */

export type V1ObjectType =
  | 'primitive'
  | 'model'
  | 'group'
  | 'camera'
  | 'light';

export type V1LightType = 'directional' | 'point' | 'spot' | 'hemisphere';

export interface V1SceneObject {
  id: string;
  type: V1ObjectType;
  /** Local transform (world transform composed from parent chain). */
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  scale: { x: number; y: number; z: number };
  visible: boolean;
  /** Parent object id (null = scene root). */
  parent: string | null;
  /** Type-specific parameters (geometry, material, light, camera). */
  params: Record<string, unknown>;
}

export interface V1SceneCamera {
  id: string;
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  fov: number;
  near: number;
  far: number;
  active: boolean;
}

export interface V1SceneLight {
  id: string;
  type: V1LightType;
  position: { x: number; y: number; z: number };
  color: string;
  intensity: number;
  castShadow: boolean;
}

export interface V1Environment {
  /** HDR environment preset name or asset id. */
  preset: string;
  exposure: number;
  toneMapping: string;
}

export interface V1Scene {
  objects: V1SceneObject[];
  cameras: V1SceneCamera[];
  lights: V1SceneLight[];
  environment: V1Environment;
}

/* ------------------------------------------------------------------ */
/* V1Animations                                                          */
/* ------------------------------------------------------------------ */

export type V1Interpolation = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out';

export interface V1Keyframe {
  id: string;
  /** Time in seconds. */
  time: number;
  value: number;
  interpolation: V1Interpolation;
}

export interface V1AnimationTrack {
  id: string;
  /** Target object id this track animates. */
  targetId: string;
  /** Property path within the target (e.g. "position.x"). */
  property: string;
  keyframes: V1Keyframe[];
  visible: boolean;
  locked: boolean;
}

export interface V1Animations {
  tracks: V1AnimationTrack[];
}

/* ------------------------------------------------------------------ */
/* V1Effects                                                             */
/* ------------------------------------------------------------------ */

export interface V1EffectInstance {
  id: string;
  /** Effect preset id (Particles, Ripple, Dissolve, …). */
  preset: string;
  /** Preset parameters overridable per instance. */
  params: Record<string, unknown>;
}

export interface V1Effects {
  instances: V1EffectInstance[];
}

/* ------------------------------------------------------------------ */
/* Node graph                                                          */
/* ------------------------------------------------------------------ */

export type V1NodeCategory =
  | 'input'
  | 'd3'
  | 'animation'
  | 'effects'
  | 'logic'
  | 'output';

export interface V1GraphNode {
  id: string;
  type: string;
  category: V1NodeCategory;
  /** Node-type parameters. */
  params: Record<string, unknown>;
  /** Position in graph-editor space (px). */
  position: { x: number; y: number };
  collapsed: boolean;
}

export interface V1GraphEdge {
  id: string;
  source: string;
  target: string;
  sourcePort: string;
  targetPort: string;
}

export interface V1NodeGraph {
  nodes: V1GraphNode[];
  edges: V1GraphEdge[];
}

/* ------------------------------------------------------------------ */
/* Root document                                                       */
/* ------------------------------------------------------------------ */

export interface V1ProjectDocument {
  meta: V1DocumentMeta;
  website: V1Website;
  scene: V1Scene;
  animations: V1Animations;
  effects: V1Effects;
  nodeGraph: V1NodeGraph;
}
