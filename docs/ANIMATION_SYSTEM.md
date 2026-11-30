# Animation System

A custom engine with no GSAP (TECHNICAL_DECISIONS / ARCHITECTURE decision 11). The editor, Preview and the exported site all use the same code.

## Data

`doc.animations` holds `{duration, fps, loop, autoplay, tracks[]}`. Each track targets one object property by path, for example `position.x`, `rotation.y`, `material.opacity`, `visible`, `light.intensity` or `camera.fov`. The animatable property list is `NUMERIC_PROPERTIES` in `src/runtime/properties.ts`. Colours are not keyframed; they are animated through the node graph (`output.setColor` / `COLOR_PROPERTIES`). `visible` is numeric: a value of 0.5 or more means visible.

Each keyframe stores `{id, time, value, interpolation}`. The interpolation applies to the segment that *ends* at that key. The options are linear, ease-in, ease-out, ease-in-out, cubic-in, cubic-out, cubic-in-out and step. New keys default to ease-in-out.

## Evaluation

These steps run every frame in `src/runtime/sceneRuntime.ts`:
1. **Timeline:** sample every enabled track at time *t* (`src/core/animation/`), producing overrides.
2. **Node graph:** step the graph (`GraphController`). Its sinks produce more overrides, and node results win over keyframes.
3. **Apply:** `SceneGraph.applyOverrides` applies the merged overrides to Three.js objects. Objects that are no longer overridden are restored to their document values. The runtime never mutates the document.

## Timeline UI (`src/workspaces/timeline/`)

- **Transport:** play/pause (Space), stop, speed, duration, fps, loop and zoom.
- **Navigation:** the ruler scrubs time, and clicking a lane sets the time.
- **Editing keys:**
  - Double-click a lane to add a key with the sampled value.
  - Select keys, or shift/ctrl-click to multi-select.
  - Drag keys in frame steps; one drag is one undo step.
  - Change easing from the context menu. Delete with the Delete key.
- **Tracks:** enable, lock or delete them.
- **Properties panel:** keyframe buttons there add keys at the playhead.

## Tests

- `src/workspaces/timeline/Timeline.test.tsx`: track ops, transport, add/select/ease/delete, drag, scrub, lane double-click and playback through the runtime.
- `src/core/scene/scene.test.ts`: visibility and opacity overrides.
- Engine tests under `src/core/animation/`.

## Limitations

- No curve editor or bezier handles; easing comes from presets only.
- No per-track loop modes. Looping is global.
- Colour keyframes are not supported; animate colours through the node graph instead.
- GLB animation clips play per model object (the `clip` field picks one looping clip). They are not synced to the timeline playhead.
