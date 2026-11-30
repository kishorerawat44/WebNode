/**
 * Document model — the single source of truth (docs/ARCHITECTURE.md §4).
 *
 * A project is one serializable document. All state (website structure,
 * 3D scene, animations, effects, node graph) lives here and flows through
 * it. This module is plain serializable data with no dependencies on any
 * other module — nothing imports into it.
 *
 * The schema is versioned (TD-014a); loading older documents applies
 * migrations (see migration.ts). UI state (selection, panel layout) is
 * session state and never lives here.
 */

/** Schema version of the document model written by this build. */
export const DOCUMENT_SCHEMA_VERSION = 1 as const;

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
}

/* ------------------------------------------------------------------ */
/* Website                                                            */
/* ------------------------------------------------------------------ */

export type SectionType =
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

export type BreakpointKey = 'desktop' | 'tablet' | 'mobile';

export interface ResponsiveValues {
  /** Per-breakpoint override values; absent = inherit from desktop. */
  overrides: Partial<Record<BreakpointKey, Record<string, string>>>;
}

export interface SectionLayout {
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

export interface WebsiteSection {
  id: string;
  type: SectionType;
  /** Ordered children (components/containers) within the section. */
  children: string[];
  content: Record<string, unknown>;
  layout: SectionLayout;
  responsive: ResponsiveValues;
}

export interface Website {
  /** Ordered sections (page order). */
  sections: WebsiteSection[];
}

/* ------------------------------------------------------------------ */
/* 3D scene                                                           */
/* ------------------------------------------------------------------ */

export type ObjectType =
  | 'primitive'
  | 'model'
  | 'group'
  | 'camera'
  | 'light';

export type LightType = 'directional' | 'point' | 'spot' | 'hemisphere';

export interface SceneObject {
  id: string;
  type: ObjectType;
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

export interface SceneCamera {
  id: string;
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  fov: number;
  near: number;
  far: number;
  active: boolean;
}

export interface SceneLight {
  id: string;
  type: LightType;
  position: { x: number; y: number; z: number };
  color: string;
  intensity: number;
  castShadow: boolean;
}

export interface Environment {
  /** HDR environment preset name or asset id. */
  preset: string;
  exposure: number;
  toneMapping: string;
}

export interface Scene {
  objects: SceneObject[];
  cameras: SceneCamera[];
  lights: SceneLight[];
  environment: Environment;
}

/* ------------------------------------------------------------------ */
/* Animations                                                          */
/* ------------------------------------------------------------------ */

export type Interpolation = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out';

export interface Keyframe {
  id: string;
  /** Time in seconds. */
  time: number;
  value: number;
  interpolation: Interpolation;
}

export interface AnimationTrack {
  id: string;
  /** Target object id this track animates. */
  targetId: string;
  /** Property path within the target (e.g. "position.x"). */
  property: string;
  keyframes: Keyframe[];
  visible: boolean;
  locked: boolean;
}

export interface Animations {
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
/* Node graph                                                          */
/* ------------------------------------------------------------------ */

export type NodeCategory =
  | 'input'
  | 'd3'
  | 'animation'
  | 'effects'
  | 'logic'
  | 'output';

export interface GraphNode {
  id: string;
  type: string;
  category: NodeCategory;
  /** Node-type parameters. */
  params: Record<string, unknown>;
  /** Position in graph-editor space (px). */
  position: { x: number; y: number };
  collapsed: boolean;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  sourcePort: string;
  targetPort: string;
}

export interface NodeGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/* ------------------------------------------------------------------ */
/* Root document                                                       */
/* ------------------------------------------------------------------ */

export interface ProjectDocument {
  meta: DocumentMeta;
  website: Website;
  scene: Scene;
  animations: Animations;
  effects: Effects;
  nodeGraph: NodeGraph;
}
