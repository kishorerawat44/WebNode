/**
 * SceneGraph — builds and keeps a three.js object tree in sync with the
 * document's scene. Framework-free: the editor viewport (R3F, as a
 * <primitive>), the Preview and the exported site all render this same
 * tree, so they cannot drift apart.
 *
 *  - sync(scene): creates / updates / re-parents / disposes objects by id.
 *  - applyOverrides(overrides): per-frame runtime values (timeline + nodes)
 *    applied on top of document values; objects without overrides this
 *    frame are restored to their document values.
 *
 * Every three object carries `userData.nodewebId` for picking.
 */
import * as THREE from 'three';
import type { Material as DocMaterial, Scene, SceneObject } from '../../core/document/types';
import { resolveObject, type Overrides } from '../properties';

/** Resolves an asset id to a loadable URL (object URL / exported path). */
export type AssetUrlResolver = (assetId: string) => string | undefined;
/** Loads a model asset; returns its scene (cloned per object) and clips. */
export type ModelLoader = (assetId: string) => Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] } | null>;

export interface SceneGraphOptions {
  assetUrl?: AssetUrlResolver;
  loadModel?: ModelLoader;
  /** Editor-only helpers (light/camera gizmos). */
  helpers?: boolean;
}

interface Entry {
  src: SceneObject;
  obj: THREE.Object3D;
  /** Signature of the parts that force a rebuild (kind, geometry type/params, light type, projection, text, model). */
  sig: string;
  mixer?: THREE.AnimationMixer;
  clips?: THREE.AnimationClip[];
  action?: THREE.AnimationAction;
}

function rebuildSignature(o: SceneObject, assetUrl?: AssetUrlResolver): string {
  // A model rebuilds when its asset's bytes change (new URL) or first become available.
  const model = o.model ? [o.model.assetId, assetUrl?.(o.model.assetId) ?? null] : null;
  return JSON.stringify([o.kind, o.geometry, o.light?.type, o.camera?.projection, o.text, model]);
}

export function createGeometry(o: SceneObject): THREE.BufferGeometry {
  const g = o.geometry;
  const p = g?.params ?? {};
  const n = (key: string, fallback: number, min = 0.0001) => Math.max(min, Number.isFinite(p[key]) ? p[key] : fallback);
  const seg = (key: string, fallback: number) => Math.round(Math.min(256, n(key, fallback, 3)));
  switch (g?.type) {
    case 'sphere':
      return new THREE.SphereGeometry(n('radius', 0.5), seg('widthSegments', 32), seg('heightSegments', 16));
    case 'plane':
      return new THREE.PlaneGeometry(n('width', 2), n('height', 2));
    case 'cylinder':
      return new THREE.CylinderGeometry(n('radiusTop', 0.5, 0), n('radiusBottom', 0.5, 0), n('height', 1), seg('radialSegments', 32));
    case 'cone':
      return new THREE.ConeGeometry(n('radius', 0.5), n('height', 1), seg('radialSegments', 32));
    case 'torus':
      return new THREE.TorusGeometry(n('radius', 0.5), n('tube', 0.18), seg('radialSegments', 16), seg('tubularSegments', 48));
    case 'box':
    default:
      return new THREE.BoxGeometry(n('width', 1), n('height', 1), n('depth', 1));
  }
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    mesh.geometry?.dispose?.();
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) {
      for (const value of Object.values(m)) if (value instanceof THREE.Texture) value.dispose();
      m.dispose();
    }
  });
}

function textCanvasTexture(content: string, color: string): { texture: THREE.Texture | null; aspect: number } {
  if (typeof document === 'undefined') return { texture: null, aspect: 1 };
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return { texture: null, aspect: 1 };
  const font = 'bold 96px Inter, system-ui, sans-serif';
  ctx.font = font;
  const lines = content.split('\n');
  const width = Math.max(1, ...lines.map((l) => ctx.measureText(l).width)) + 32;
  const height = lines.length * 112 + 16;
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = 'top';
  lines.forEach((l, i) => ctx.fillText(l, 16, 8 + i * 112));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { texture, aspect: canvas.width / canvas.height };
}

export class SceneGraph {
  readonly root = new THREE.Group();
  private readonly entries = new Map<string, Entry>();
  private readonly textures = new Map<string, THREE.Texture>();
  private readonly loader = new THREE.TextureLoader();
  private overridden = new Set<string>();
  private readonly opts: SceneGraphOptions;
  private disposed = false;

  constructor(options: SceneGraphOptions = {}) {
    this.opts = options;
    this.root.name = 'NODEWEB scene';
  }

  get(id: string): THREE.Object3D | undefined {
    return this.entries.get(id)?.obj;
  }

  ids(): string[] {
    return [...this.entries.keys()];
  }

  /** Animation clip names of a loaded model object. */
  clipsOf(id: string): string[] {
    return this.entries.get(id)?.clips?.map((c) => c.name) ?? [];
  }

  /** Bring the three tree in line with the document scene. */
  sync(scene: Scene): void {
    if (this.disposed) return;
    const live = new Set(scene.objects.map((o) => o.id));
    for (const [id, entry] of this.entries) {
      if (!live.has(id)) {
        entry.obj.removeFromParent();
        entry.mixer?.stopAllAction();
        disposeObject(entry.obj);
        this.entries.delete(id);
      }
    }
    for (const o of scene.objects) {
      const sig = rebuildSignature(o, this.opts.assetUrl);
      let entry = this.entries.get(o.id);
      if (!entry || entry.sig !== sig) {
        if (entry) {
          const children = entry.obj.children.filter((c) => c.userData.nodewebId && c.userData.nodewebId !== o.id);
          entry.obj.removeFromParent();
          disposeObject(entry.obj);
          entry = { src: o, obj: this.build(o), sig };
          for (const c of children) entry.obj.add(c);
        } else {
          entry = { src: o, obj: this.build(o), sig };
        }
        this.entries.set(o.id, entry);
      }
      entry.src = o;
      this.apply(entry, o);
    }
    // Parenting (after all objects exist). Unknown/cyclic parents fall back to the root.
    for (const o of scene.objects) {
      const entry = this.entries.get(o.id) as Entry;
      const parent = o.parent ? this.entries.get(o.parent)?.obj : undefined;
      const target = parent && !this.isAncestor(entry.obj, parent) ? parent : this.root;
      if (entry.obj.parent !== target) target.add(entry.obj);
    }
    this.overridden.clear();
  }

  private isAncestor(obj: THREE.Object3D, maybeChild: THREE.Object3D): boolean {
    let p: THREE.Object3D | null = maybeChild;
    while (p) {
      if (p === obj) return true;
      p = p.parent;
    }
    return false;
  }

  private build(o: SceneObject): THREE.Object3D {
    let obj: THREE.Object3D;
    switch (o.kind) {
      case 'mesh': {
        obj = new THREE.Mesh(createGeometry(o), this.createMaterial(o.material));
        break;
      }
      case 'text': {
        const { texture, aspect } = textCanvasTexture(o.text?.content ?? '', '#ffffff');
        const size = o.text?.size ?? 0.5;
        const mat = this.createMaterial(o.material) as THREE.MeshStandardMaterial;
        mat.map = texture;
        mat.transparent = true;
        mat.alphaTest = 0.05;
        mat.side = THREE.DoubleSide;
        obj = new THREE.Mesh(new THREE.PlaneGeometry(size * aspect, size), mat);
        break;
      }
      case 'light':
        obj = this.createLight(o);
        break;
      case 'camera': {
        const c = o.camera;
        obj =
          c?.projection === 'orthographic'
            ? new THREE.OrthographicCamera(-4, 4, 3, -3, c.near, c.far)
            : new THREE.PerspectiveCamera(c?.fov ?? 50, 16 / 9, c?.near ?? 0.1, c?.far ?? 200);
        if (this.opts.helpers) {
          const marker = new THREE.Mesh(
            new THREE.ConeGeometry(0.18, 0.35, 4),
            new THREE.MeshBasicMaterial({ color: '#22d3ee', wireframe: true }),
          );
          marker.rotation.x = Math.PI / 2;
          marker.userData.helper = true;
          marker.userData.pickId = o.id;
          obj.add(marker);
        }
        break;
      }
      case 'model': {
        obj = new THREE.Group();
        this.loadModel(o, obj as THREE.Group);
        break;
      }
      case 'group':
      default:
        obj = new THREE.Group();
    }
    obj.userData.nodewebId = o.id;
    obj.name = o.name;
    return obj;
  }

  private loadModel(o: SceneObject, holder: THREE.Group): void {
    const assetId = o.model?.assetId;
    const markMissing = () => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#f87171', wireframe: true }));
      box.userData.pickId = o.id;
      box.userData.missing = true;
      holder.add(box);
    };
    if (!assetId || !this.opts.loadModel) {
      markMissing();
      return;
    }
    void this.opts.loadModel(assetId).then(
      (result) => {
        if (this.disposed || this.entries.get(o.id)?.obj !== holder) return;
        if (!result) return markMissing();
        const scene = result.scene.clone(true);
        scene.traverse((c) => {
          c.userData.pickId = o.id;
          if ((c as THREE.Mesh).isMesh) {
            c.castShadow = this.entries.get(o.id)?.src.castShadow ?? true;
            c.receiveShadow = this.entries.get(o.id)?.src.receiveShadow ?? true;
          }
        });
        holder.add(scene);
        const entry = this.entries.get(o.id);
        if (entry) {
          entry.clips = result.animations;
          if (result.animations.length) entry.mixer = new THREE.AnimationMixer(scene);
          this.apply(entry, entry.src);
        }
      },
      () => markMissing(),
    );
  }

  private createLight(o: SceneObject): THREE.Object3D {
    const l = o.light;
    let light: THREE.Light;
    switch (l?.type) {
      case 'point':
        light = new THREE.PointLight();
        break;
      case 'spot': {
        const spot = new THREE.SpotLight();
        spot.target.position.set(0, -1, 0);
        spot.add(spot.target);
        light = spot;
        break;
      }
      case 'ambient':
        light = new THREE.AmbientLight();
        break;
      case 'hemisphere':
        light = new THREE.HemisphereLight();
        break;
      case 'directional':
      default: {
        const dir = new THREE.DirectionalLight();
        // Target sits at the world origin direction: placed relative to the light, pointing at its local -position.
        dir.shadow.camera.left = -10;
        dir.shadow.camera.right = 10;
        dir.shadow.camera.top = 10;
        dir.shadow.camera.bottom = -10;
        light = dir;
      }
    }
    if ((light as THREE.DirectionalLight).shadow) {
      (light as THREE.DirectionalLight).shadow.mapSize.set(1024, 1024);
      (light as THREE.DirectionalLight).shadow.bias = -0.0005;
    }
    if (this.opts.helpers && l?.type !== 'ambient' && l?.type !== 'hemisphere') {
      const marker = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.15),
        new THREE.MeshBasicMaterial({ color: '#fbbf24', wireframe: true }),
      );
      marker.userData.helper = true;
      marker.userData.pickId = o.id;
      light.add(marker);
    }
    return light;
  }

  private texture(assetId: string | null): THREE.Texture | null {
    if (!assetId) return null;
    const url = this.opts.assetUrl?.(assetId);
    if (!url) return null;
    // Cached by URL: a replaced asset gets a new URL and therefore a new texture.
    const cached = this.textures.get(url);
    if (cached) return cached;
    const tex = this.loader.load(url);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    this.textures.set(url, tex);
    return tex;
  }

  private createMaterial(m: DocMaterial | undefined): THREE.Material {
    return m?.type === 'basic' ? new THREE.MeshBasicMaterial() : new THREE.MeshStandardMaterial();
  }

  private applyMaterial(mesh: THREE.Mesh, m: DocMaterial, isText: boolean): void {
    const wantBasic = m.type === 'basic';
    let mat = mesh.material as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
    if (wantBasic !== (mat instanceof THREE.MeshBasicMaterial)) {
      const textMap = isText ? mat.map : null;
      mat.dispose();
      mat = this.createMaterial(m) as THREE.MeshStandardMaterial;
      if (isText) {
        mat.map = textMap;
        mat.alphaTest = 0.05;
      }
      mesh.material = mat;
    }
    mat.color.set(m.color);
    mat.opacity = m.opacity;
    mat.transparent = isText || m.transparent || m.opacity < 1;
    mat.wireframe = m.wireframe;
    mat.side = isText || m.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
    if (!isText) {
      const map = this.texture(m.map);
      if (mat.map !== map) {
        mat.map = map;
        if (map) map.colorSpace = THREE.SRGBColorSpace;
        mat.needsUpdate = true;
      }
      if (map) {
        map.repeat.set(m.uvRepeat.x, m.uvRepeat.y);
        map.offset.set(m.uvOffset.x, m.uvOffset.y);
      }
    }
    if (mat instanceof THREE.MeshStandardMaterial) {
      mat.metalness = m.metalness;
      mat.roughness = m.roughness;
      mat.emissive.set(m.emissive);
      mat.emissiveIntensity = m.emissiveIntensity;
      const normal = this.texture(m.normalMap);
      if (mat.normalMap !== normal) {
        mat.normalMap = normal;
        mat.needsUpdate = true;
      }
      if (normal) {
        normal.repeat.set(m.uvRepeat.x, m.uvRepeat.y);
        normal.offset.set(m.uvOffset.x, m.uvOffset.y);
      }
    }
  }

  private apply(entry: Entry, o: SceneObject): void {
    const obj = entry.obj;
    obj.name = o.name;
    obj.position.set(o.position.x, o.position.y, o.position.z);
    obj.rotation.set(o.rotation.x, o.rotation.y, o.rotation.z);
    obj.scale.set(o.scale.x || 1e-4, o.scale.y || 1e-4, o.scale.z || 1e-4);
    obj.visible = o.visible;
    obj.castShadow = o.castShadow;
    obj.receiveShadow = o.receiveShadow;
    if ((o.kind === 'mesh' || o.kind === 'text') && o.material) {
      this.applyMaterial(obj as THREE.Mesh, o.material, o.kind === 'text');
    }
    if (o.kind === 'model') {
      obj.traverse((c) => {
        if ((c as THREE.Mesh).isMesh && !c.userData.missing) {
          c.castShadow = o.castShadow;
          c.receiveShadow = o.receiveShadow;
        }
      });
      const want = o.model?.animation ?? null;
      const clip = want ? entry.clips?.find((c) => c.name === want) : undefined;
      if (entry.mixer && entry.action?.getClip() !== clip) {
        entry.action?.stop();
        entry.action = clip ? entry.mixer.clipAction(clip).play() : undefined;
      }
    }
    if (o.kind === 'light' && o.light) {
      const l = o.light;
      const light = obj as THREE.Light;
      light.color.set(l.color);
      light.intensity = l.intensity;
      if (light instanceof THREE.HemisphereLight) light.groundColor.set(l.groundColor);
      if (light instanceof THREE.PointLight || light instanceof THREE.SpotLight) {
        light.distance = l.distance;
        light.decay = l.decay;
      }
      if (light instanceof THREE.SpotLight) {
        light.angle = Math.min(Math.PI / 2, Math.max(0.01, l.angle));
        light.penumbra = Math.min(1, Math.max(0, l.penumbra));
      }
    }
    if (o.kind === 'camera' && o.camera) {
      const c = o.camera;
      if (obj instanceof THREE.PerspectiveCamera) obj.fov = c.fov;
      const cam = obj as THREE.PerspectiveCamera | THREE.OrthographicCamera;
      cam.near = c.near;
      cam.far = c.far;
      cam.zoom = c.zoom;
      cam.updateProjectionMatrix();
    }
  }

  /** Per-frame runtime values. Objects overridden last frame but not now are restored. */
  applyOverrides(overrides: Overrides): void {
    const next = new Set<string>();
    for (const [id, values] of overrides) {
      const entry = this.entries.get(id);
      if (!entry || values.size === 0) continue;
      this.apply(entry, resolveObject(entry.src, values));
      next.add(id);
    }
    for (const id of this.overridden) {
      const entry = this.entries.get(id);
      if (entry && !next.has(id)) this.apply(entry, entry.src);
    }
    this.overridden = next;
  }

  /** Advance model animations. */
  update(delta: number): void {
    for (const e of this.entries.values()) e.mixer?.update(delta);
  }

  /** Resolve a picked three object to its NODEWEB object id. */
  pick(object: THREE.Object3D | null): string | null {
    let o: THREE.Object3D | null = object;
    while (o) {
      if (typeof o.userData.pickId === 'string') return o.userData.pickId;
      if (typeof o.userData.nodewebId === 'string') return o.userData.nodewebId;
      o = o.parent;
    }
    return null;
  }

  /** The camera object for the scene's active camera (if any). */
  activeCamera(scene: Scene): THREE.Camera | null {
    const id = scene.activeCameraId;
    const obj = id ? this.entries.get(id)?.obj : undefined;
    return obj instanceof THREE.Camera ? obj : null;
  }

  dispose(): void {
    this.disposed = true;
    for (const e of this.entries.values()) {
      e.mixer?.stopAllAction();
      disposeObject(e.obj);
    }
    for (const t of this.textures.values()) t.dispose();
    this.entries.clear();
    this.textures.clear();
    this.root.clear();
  }
}
