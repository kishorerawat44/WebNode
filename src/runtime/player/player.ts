/**
 * Website player — the published runtime (Phase H/I). Framework-free: it is
 * bundled into the exported site's `runtime.js` and also drives the in-app
 * Preview (inside an iframe), so Preview and export behave the same.
 *
 * One SceneRuntime (timeline + node graph) and one SceneGraph feed every
 * `.nw-scene` mount on the page; each mount has its own WebGL renderer.
 * Real page input is collected: pointer/clicks (with raycast object
 * picking), hover/press, keyboard codes, window scroll and viewport size.
 */
import * as THREE from 'three';
import type { ProjectDocument } from '../../core/document/types';
import { SceneRuntime } from '../sceneRuntime';
import { SceneGraph, type SceneGraphOptions } from '../three/sceneGraph';
import { applySceneEnvironment, applyToneMapping, normalizeBloom } from '../three/lighting';
import { GlowRenderer } from '../three/glow';
import type { PointerButton } from '../../engine/lab';

export interface PlayerOptions extends Pick<SceneGraphOptions, 'assetUrl' | 'loadModel'> {
  doc: ProjectDocument;
  /** The page window (an iframe's window in Preview). */
  win: Window;
  /** Elements to render the 3D scene into. */
  mounts: HTMLElement[];
  /** Override for tests / environments without WebGL. */
  createRenderer?: (canvas: HTMLCanvasElement) => THREE.WebGLRenderer | null;
  /** Override for tests: the glow (bloom) renderer for a mount. */
  createGlow?: (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => Pick<GlowRenderer, 'setBloom' | 'setSize' | 'render' | 'dispose'> | null;
}

interface Mount {
  el: HTMLElement;
  renderer: THREE.WebGLRenderer;
  interactive: boolean;
  /** Present when the scene has glow (bloom) on. */
  glow: Pick<GlowRenderer, 'setBloom' | 'setSize' | 'render' | 'dispose'> | null;
}

function defaultGlow(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): GlowRenderer | null {
  try {
    return new GlowRenderer(renderer, scene, camera);
  } catch {
    return null; // glow is an enhancement: render without it
  }
}

const BUTTONS: Record<number, PointerButton> = { 0: 'primary', 1: 'middle', 2: 'secondary' };

function defaultRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer | null {
  try {
    if (!canvas.getContext('webgl2')) return null;
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    r.shadowMap.enabled = true;
    r.outputColorSpace = THREE.SRGBColorSpace;
    return r;
  } catch {
    return null;
  }
}

export class Player {
  readonly runtime: SceneRuntime;
  readonly graph: SceneGraph;
  readonly scene = new THREE.Scene();
  private readonly fallbackCamera = new THREE.PerspectiveCamera(50, 1, 0.05, 500);
  private readonly mounts: Mount[] = [];
  private readonly win: Window;
  private readonly cleanups: (() => void)[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private raf = 0;
  private last = 0;
  private disposed = false;

  // Input state.
  private pointer = { x: 0, y: 0, inside: false };
  private down: Record<PointerButton, boolean> = { primary: false, secondary: false, middle: false };
  private clicks: PointerButton[] = [];
  private objectClicks: string[] = [];
  private hovered: string | null = null;
  private pressed: string | null = null;
  private keysDown = new Set<string>();
  private keysPressed: string[] = [];
  private keysReleased: string[] = [];
  /** Mounts without WebGL get an explanatory message instead of a canvas. */
  readonly unsupported: HTMLElement[] = [];

  constructor(private readonly opts: PlayerOptions) {
    this.win = opts.win;
    const doc = opts.doc;
    this.runtime = new SceneRuntime(doc);
    this.runtime.playing = doc.animations.autoplay;
    this.graph = new SceneGraph({ assetUrl: opts.assetUrl, loadModel: opts.loadModel });
    this.graph.sync(doc.scene);
    this.scene.add(this.graph.root);
    const env = doc.scene.environment;
    applySceneEnvironment(this.scene, env, this.graph.heightFog);
    const bloom = normalizeBloom(env.bloom);
    this.fallbackCamera.position.set(4, 3, 6);
    this.fallbackCamera.lookAt(0, 0.5, 0);

    const make = opts.createRenderer ?? defaultRenderer;
    for (const el of opts.mounts) {
      const canvas = el.ownerDocument.createElement('canvas');
      canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
      const renderer = make(canvas);
      if (!renderer) {
        const msg = el.ownerDocument.createElement('div');
        msg.className = 'nw-scene-fallback';
        msg.textContent = 'This 3D scene needs WebGL2, which is not available in this browser.';
        msg.style.cssText = 'display:flex;align-items:center;justify-content:center;height:100%;min-height:120px;padding:16px;text-align:center;font:14px system-ui;color:#9aa0b0;background:#111318';
        el.appendChild(msg);
        this.unsupported.push(el);
        continue;
      }
      applyToneMapping(renderer, env);
      el.appendChild(canvas);
      const glow = bloom ? (opts.createGlow ?? defaultGlow)(renderer, this.scene, this.fallbackCamera) : null;
      glow?.setBloom(bloom!);
      const mount: Mount = { el, renderer, interactive: el.dataset.interactive !== 'false', glow };
      this.mounts.push(mount);
      if (mount.interactive) this.bindMount(mount);
    }
    this.bindWindow();
  }

  private listen<K extends keyof WindowEventMap>(target: Window, type: K, fn: (e: WindowEventMap[K]) => void): void;
  private listen<K extends keyof HTMLElementEventMap>(target: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void): void;
  private listen(target: Window | HTMLElement, type: string, fn: (e: Event) => void): void {
    target.addEventListener(type, fn);
    this.cleanups.push(() => target.removeEventListener(type, fn));
  }

  private pick(mount: Mount, clientX: number, clientY: number): string | null {
    const r = mount.el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const cam = this.cameraFor(r.width / r.height);
    // Picking can happen between renders: make sure world matrices are current.
    this.scene.updateMatrixWorld();
    cam.updateMatrixWorld();
    this.raycaster.setFromCamera(ndc, cam);
    for (const hit of this.raycaster.intersectObject(this.graph.root, true)) {
      if (!hit.object.visible) continue;
      const id = this.graph.pick(hit.object);
      if (id) return id;
    }
    return null;
  }

  private bindMount(m: Mount): void {
    const el = m.renderer.domElement;
    this.listen(el, 'pointermove', (e) => {
      const r = m.el.getBoundingClientRect();
      this.pointer = { x: e.clientX - r.left, y: e.clientY - r.top, inside: true };
      this.hovered = this.pick(m, e.clientX, e.clientY);
      el.style.cursor = this.hovered ? 'pointer' : '';
    });
    this.listen(el, 'pointerleave', () => {
      this.pointer = { ...this.pointer, inside: false };
      this.hovered = null;
    });
    this.listen(el, 'pointerdown', (e) => {
      this.pressed = this.pick(m, e.clientX, e.clientY);
    });
    this.listen(el, 'click', (e) => {
      const id = this.pick(m, e.clientX, e.clientY);
      if (id) this.objectClicks.push(id);
    });
  }

  private bindWindow(): void {
    const w = this.win;
    this.listen(w, 'pointerdown', (e) => {
      const b = BUTTONS[e.button];
      if (b) this.down = { ...this.down, [b]: true };
    });
    this.listen(w, 'pointerup', (e) => {
      const b = BUTTONS[e.button];
      if (b && this.down[b]) this.clicks.push(b);
      if (b) this.down = { ...this.down, [b]: false };
      this.pressed = null;
    });
    this.listen(w, 'keydown', (e) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('input, textarea, select, [contenteditable="true"]') || !e.code || e.repeat) return;
      if (!this.keysDown.has(e.code)) this.keysPressed.push(e.code);
      this.keysDown.add(e.code);
    });
    this.listen(w, 'keyup', (e) => {
      if (!e.code) return;
      this.keysDown.delete(e.code);
      this.keysReleased.push(e.code);
    });
    this.listen(w, 'blur', () => this.keysDown.clear());
  }

  private cameraFor(aspect: number): THREE.Camera {
    const cam = this.graph.activeCamera(this.opts.doc.scene) ?? this.fallbackCamera;
    if (cam instanceof THREE.PerspectiveCamera) {
      cam.aspect = aspect;
      cam.updateProjectionMatrix();
    } else if (cam instanceof THREE.OrthographicCamera) {
      const h = (cam.top - cam.bottom) / 2 || 5;
      cam.left = -h * aspect;
      cam.right = h * aspect;
      cam.updateProjectionMatrix();
    }
    return cam;
  }

  /** One frame (exposed for tests). */
  step(delta: number): void {
    if (this.disposed) return;
    const doc = this.win.document.documentElement;
    const first = this.mounts[0]?.el.getBoundingClientRect();
    const result = this.runtime.frame(delta, {
      input: {
        pointer: { ...this.pointer, down: { ...this.down } },
        clicks: [...this.clicks],
        surface: { width: first?.width ?? this.win.innerWidth, height: first?.height ?? this.win.innerHeight, pixelRatio: this.win.devicePixelRatio || 1 },
        scroll: { top: this.win.scrollY || doc.scrollTop || 0, scrollHeight: doc.scrollHeight, clientHeight: this.win.innerHeight || doc.clientHeight },
        keys: { down: [...this.keysDown], pressed: [...this.keysPressed], released: [...this.keysReleased] },
      },
      objects: { clicked: [...this.objectClicks], hovered: this.hovered, pressed: this.pressed },
    });
    this.clicks = [];
    this.objectClicks = [];
    this.keysPressed = [];
    this.keysReleased = [];
    this.graph.applyOverrides(result.overrides);
    this.graph.update(delta);
    for (const m of this.mounts) {
      const r = m.el.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width));
      const h = Math.max(1, Math.round(r.height));
      const pr = Math.min(this.win.devicePixelRatio || 1, this.opts.doc.exportSettings?.maxPixelRatio ?? 2);
      if (m.renderer.getPixelRatio() !== pr) m.renderer.setPixelRatio(pr);
      const size = m.renderer.getSize(new THREE.Vector2());
      if (size.x !== w || size.y !== h) m.renderer.setSize(w, h, false);
      // Skip offscreen mounts.
      if (r.bottom < 0 || r.top > (this.win.innerHeight || 0)) continue;
      const camera = this.cameraFor(w / h);
      if (m.glow) {
        m.glow.setSize(w, h, pr);
        m.glow.render(this.scene, camera, delta);
      } else {
        m.renderer.render(this.scene, camera);
      }
    }
  }

  start(): void {
    if (this.raf || this.disposed) return;
    const loop = (now: number) => {
      const dt = this.last ? (now - this.last) / 1000 : 0;
      this.last = now;
      this.step(dt);
      this.raf = this.win.requestAnimationFrame(loop);
    };
    this.raf = this.win.requestAnimationFrame(loop);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.raf) this.win.cancelAnimationFrame(this.raf);
    for (const c of this.cleanups) c();
    for (const m of this.mounts) {
      m.glow?.dispose();
      m.renderer.dispose();
      m.renderer.domElement.remove();
    }
    this.graph.dispose();
  }
}

/** Mount the player on every `.nw-scene` in a document. */
export function mountPlayer(opts: Omit<PlayerOptions, 'mounts'>): Player {
  const mounts = Array.from(opts.win.document.querySelectorAll<HTMLElement>('.nw-scene'));
  const player = new Player({ ...opts, mounts });
  player.start();
  return player;
}
