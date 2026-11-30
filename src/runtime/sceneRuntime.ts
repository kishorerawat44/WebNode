/**
 * SceneRuntime — the one runtime used by the editor viewport (Play), the
 * Preview screen and the exported site (docs/RUNTIME.md):
 *
 *   document values  →  timeline overrides (keyframes at time t)
 *                    →  node-graph overrides (sinks; win over keyframes)
 *
 * Framework-free (no React); the renderer applies the overrides to
 * three.js objects every frame. The document is never mutated.
 */
import type { ProjectDocument } from '../core/document/types';
import { GraphController } from '../engine/graphController';
import { createAppInput, type AppInput } from '../engine/appInput';
import type { InputSnapshot } from '../engine/lab';
import { evaluateTimeline, timelineTime } from './timeline';
import { mergeOverrides, readProperty, type Overrides } from './properties';

export interface FrameInput {
  /** Page / surface input (pointer, clicks, scroll, keys). */
  input?: Partial<InputSnapshot>;
  objects?: AppInput['objects'];
}

export interface FrameResult {
  time: number;
  overrides: Overrides;
}

export class SceneRuntime {
  private doc: ProjectDocument;
  readonly graph: GraphController;
  /** Running clock (s) since play started; mapped to timeline time (loop/clamp). */
  private clock = 0;
  playing = false;
  /** When false the node graph is not evaluated (timeline only). */
  runGraph = true;

  constructor(doc: ProjectDocument) {
    this.doc = doc;
    this.graph = new GraphController(doc.nodeGraph);
  }

  setDocument(doc: ProjectDocument): void {
    this.doc = doc;
    this.graph.setGraph(doc.nodeGraph);
  }

  document(): ProjectDocument {
    return this.doc;
  }

  /** Jump the timeline (scrub). */
  seek(time: number): void {
    this.clock = Math.max(0, time);
  }

  /** Stop: rewind and reset node state. */
  reset(): void {
    this.clock = 0;
    this.graph.reset();
  }

  time(): number {
    return timelineTime(this.doc.animations, this.clock);
  }

  /** Advance by `delta` seconds (the clock moves only while playing). */
  frame(delta: number, frameInput: FrameInput = {}): FrameResult {
    const dt = Number.isFinite(delta) && delta > 0 ? Math.min(delta, 0.25) : 0;
    if (this.playing) this.clock += dt;
    const anim = this.doc.animations;
    const t = timelineTime(anim, this.clock);
    // A non-looping timeline stops at its end.
    if (this.playing && !anim.loop && this.clock >= anim.duration) this.playing = false;

    const base = evaluateTimeline(anim, t);
    if (!this.runGraph) return { time: t, overrides: base };

    const objects = new Map(this.doc.scene.objects.map((o) => [o.id, o]));
    const input: AppInput = createAppInput({
      ...frameInput.input,
      objects: frameInput.objects ?? { clicked: [], hovered: null, pressed: null },
      timeline: { time: t, duration: anim.duration, playing: this.playing },
      sample: (id, path) => {
        const v = base.get(id)?.get(path);
        if (typeof v === 'number') return v;
        const obj = objects.get(id);
        return obj ? readProperty(obj, path) : undefined;
      },
    });
    const nodeOverrides = this.graph.step(dt, input);
    return { time: t, overrides: mergeOverrides(base, nodeOverrides) };
  }
}
