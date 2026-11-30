/**
 * Editor runtime — one SceneRuntime for the open document, driven by a
 * single animation-frame loop, shared by the 3D viewport, the timeline and
 * the node editor's debug overlay.
 *
 * Edit mode (not playing): the viewport shows document values with the
 * timeline at the playhead; the node graph is evaluated with Δt = 0 after
 * every change so debug values are visible, but node results are NOT
 * applied to the scene (gizmo editing is never fought by nodes).
 * Play mode: the timeline advances and node results are applied.
 *
 * Per-frame values live in plain mutable fields read by renderers inside
 * their frame loop — never React state (TD-021 rule 4). React panels
 * subscribe to `useRuntimeStore`, which ticks at ~10 Hz.
 */
import { create } from 'zustand';
import type { ProjectDocument } from '../core/document/types';
import { useDocumentStore } from '../core/store/documentStore';
import { useEditorStore } from '../core/store/editorStore';
import { createInput } from '../engine/lab';
import type { PointerButton } from '../engine/lab';
import { SceneRuntime } from './sceneRuntime';
import { evaluateTimeline } from './timeline';
import type { Overrides } from './properties';

interface RuntimeTick {
  /** Increments ~10×/s while anything changes (drives debug re-renders). */
  version: number;
}

export const useRuntimeStore = create<RuntimeTick>(() => ({ version: 0 }));

class EditorRuntime {
  runtime: SceneRuntime | null = null;
  /** Overrides to apply to the scene this frame. */
  overrides: Overrides = new Map();

  // Simulated page input while playing in the editor.
  pointer = { x: 0, y: 0, inside: false };
  down: Record<PointerButton, boolean> = { primary: false, secondary: false, middle: false };
  scrollProgress = 0;
  surface = { width: 0, height: 0 };
  private clicks: PointerButton[] = [];
  private objectClicks: string[] = [];
  hovered: string | null = null;
  pressed: string | null = null;
  private keysDown = new Set<string>();
  private keysPressed: string[] = [];
  private keysReleased: string[] = [];

  private raf = 0;
  private last = 0;
  private lastTick = 0;
  private dirty = true;
  private lastTime: number | null = null;

  attach(doc: ProjectDocument | null): void {
    if (!doc) {
      this.runtime = null;
      this.overrides = new Map();
      return;
    }
    if (!this.runtime) this.runtime = new SceneRuntime(doc);
    else this.runtime.setDocument(doc);
    this.dirty = true;
  }

  click(button: PointerButton = 'primary'): void {
    this.clicks.push(button);
  }

  /** Page pointer press/release while playing; a release counts as a click. */
  pointerDown(button: PointerButton): void {
    this.down = { ...this.down, [button]: true };
  }

  pointerUp(button: PointerButton): void {
    if (this.down[button]) this.clicks.push(button);
    this.down = { ...this.down, [button]: false };
  }

  /** Simulated page scroll in the editor (0..1); Preview uses real scrolling. */
  setScrollProgress(progress: number): void {
    this.scrollProgress = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
    useEditorStore.setState({ scrollProgress: this.scrollProgress });
  }

  clickObject(id: string): void {
    this.objectClicks.push(id);
  }

  keyDown(key: string): void {
    if (!this.keysDown.has(key)) this.keysPressed.push(key);
    this.keysDown.add(key);
  }

  keyUp(key: string): void {
    this.keysDown.delete(key);
    this.keysReleased.push(key);
  }

  invalidate(): void {
    this.dirty = true;
  }

  /** One frame. Exposed for tests; the loop calls it with real Δt. */
  step(delta: number): void {
    const rt = this.runtime;
    if (!rt) return;
    const editor = useEditorStore.getState();
    rt.playing = editor.playing;
    rt.runGraph = true;
    if (!editor.playing) {
      this.lastTime = null;
      // Edit mode: follow the playhead; evaluate nodes once per change for debug.
      rt.seek(editor.time);
      if (!this.dirty) return;
      rt.frame(0, this.frameInput());
      this.overrides = evaluateTimeline(rt.document().animations, rt.time());
      this.dirty = false;
      this.consumeEvents();
      return;
    }
    // The user scrubbed while playing: continue from the new playhead.
    if (this.lastTime !== null && Math.abs(editor.time - this.lastTime) > 1e-9) rt.seek(editor.time);
    const scaled = delta * editor.speed;
    const result = rt.frame(scaled, this.frameInput());
    this.overrides = result.overrides;
    this.consumeEvents();
    if (!rt.playing) editor.setPlaying(false); // non-looping timeline ended
    this.lastTime = result.time;
    editor.setTime(result.time);
  }

  private frameInput() {
    const height = 1000;
    return {
      input: createInput({
        pointer: { ...this.pointer, down: { ...this.down } },
        clicks: [...this.clicks],
        surface: { width: this.surface.width, height: this.surface.height, pixelRatio: 1 },
        scroll: { top: this.scrollProgress * height, scrollHeight: height * 2, clientHeight: height },
        keys: { down: [...this.keysDown], pressed: [...this.keysPressed], released: [...this.keysReleased] },
      }),
      objects: { clicked: [...this.objectClicks], hovered: this.hovered, pressed: this.pressed },
    };
  }

  private consumeEvents(): void {
    this.clicks = [];
    this.objectClicks = [];
    this.keysPressed = [];
    this.keysReleased = [];
  }

  start(): void {
    if (this.raf || typeof requestAnimationFrame !== 'function') return;
    const loop = (now: number) => {
      const dt = this.last ? (now - this.last) / 1000 : 0;
      this.last = now;
      this.step(dt);
      if (now - this.lastTick > 100) {
        this.lastTick = now;
        useRuntimeStore.setState((s) => ({ version: s.version + 1 }));
      }
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.last = 0;
  }

  /** Stop button: pause, rewind and reset node state. */
  resetPlayback(): void {
    useEditorStore.getState().stop();
    this.setScrollProgress(0);
    this.keysDown.clear();
    this.down = { primary: false, secondary: false, middle: false };
    this.runtime?.reset();
    this.dirty = true;
  }
}

export const editorRuntime = new EditorRuntime();

let installed = false;

/** Follow the document store and run the loop (called once from App). */
export function installEditorRuntime(): () => void {
  if (installed) return () => undefined;
  installed = true;
  editorRuntime.attach(useDocumentStore.getState().document);
  const unsubDoc = useDocumentStore.subscribe((s, prev) => {
    if (s.document !== prev.document) {
      if (s.document?.meta.id !== prev.document?.meta.id) editorRuntime.runtime = null;
      editorRuntime.attach(s.document);
    }
  });
  const unsubEditor = useEditorStore.subscribe((s, prev) => {
    if (s.time !== prev.time || s.playing !== prev.playing) editorRuntime.invalidate();
  });
  editorRuntime.start();
  return () => {
    unsubDoc();
    unsubEditor();
    editorRuntime.stop();
    installed = false;
  };
}
