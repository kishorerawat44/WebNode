# NODE_SYSTEM.md — NodeWeb Node System

The node system is the product's core. These rules govern how nodes are defined, validated, executed, and extended. **No node ships unless all four layers exist and are tested** (see `ARCHITECTURE.md` §9).

## 1. Principles

1. **Users never write code.** Every capability the user needs must be expressible by connecting nodes. If a user must write code, it is a product gap.
2. **Nodes are data, not code.** A node is a serializable typed unit; its behavior is implemented by the execution engine, not inline in the graph.
3. **One behavior, one implementation.** A node's semantics are identical in preview and export (via the IR). No node may behave differently on export.
4. **No fake nodes.** Every node in the catalog must actually work when connected. Disabled/unimplemented nodes must not appear in the palette.
5. **Everything is connected by typed ports.** A connection is only legal when port types match (or a defined conversion exists).

## 2. Node Categories

This table describes the planned catalog. Nodes marked deferred must not appear in the active palette until their implementation phase is approved and they meet the four-layer completion requirement.

| Category | Nodes |
|---|---|
| **Input** | Mouse Position, Mouse Hover, Mouse Click, Scroll Position, Scroll Progress, Time, Keyboard, Touch, Viewport Size |
| **3D** | Model, Object, Camera, Light, Transform, Material, Environment, Group |
| **Animation** | MVP: Timeline, Keyframe, Loop, Easing, Animation Progress. Deferred: Delay, Sequence (unless separately approved). |
| **Effects** | Particles, Ripple, Dissolve, Distortion, Displacement, Noise, Glow, Blur, Liquid, Wave, Trail, Morph, Flow Field |
| **Logic** | Switch, Compare, AND, OR, NOT, Blend, Random, Clamp, Trigger |
| **Output** | 3D Object, Material, Camera, Particle System, Animation, Website Section, Visual Effect |

Reference flows:

- `Mouse Position → Distance → Ripple → Displacement → Particle Output`
- `Scroll Progress → Timeline → Camera Movement + Object Rotation + Particle Dissolve`

## 3. Node Anatomy: Inputs, Outputs & Connections

**A node has:**

- **id** — stable, unique within the graph.
- **type** — a catalog type (e.g. `effects.ripple`, `inputs.mousePosition`).
- **category** — one of the six categories above.
- **params** — node-specific, user-editable parameters.
- **input ports** — named, typed, required or optional.
- **output ports** — named, typed.

**Inputs:** the data a node consumes. Input nodes (mouse, scroll, time…) have **no inputs** — they are sources driven by the input-capture system. All other nodes consume inputs from connected sources.

**Outputs:** the data a node produces. Output nodes (3D Object, Material, Camera, Particle System, Animation, Website Section, Visual Effect) **have no outputs** — they are sinks that bind results to the document.

**Connections (edges):**

```
edge = { source, sourcePort, target, targetPort }
```

- A connection is legal **only** when the source port type matches the target port type (or a defined conversion applies — see §5).
- One output port may feed multiple inputs (fan-out). One input port accepts one connection (fan-in) — to combine multiple sources, use a Logic node (e.g. Blend, Switch).
- A connection creates a data dependency: the target re-evaluates whenever the source re-evaluates.
- Self-loops are invalid. Cycles are invalid in v1 (feedback loops are unsupported).
- The user creates connections by dragging from an output port to an input port; illegal drops are rejected with a type-error indication.

## 4. Graph Schema

```
Graph
├── nodes[]
│   ├── id            (unique, stable)
│   ├── type          (catalog type, e.g. "effects.ripple")
│   ├── category      (input | 3d | animation | effects | logic | output)
│   ├── params        (node-specific parameters)
│   ├── position      (editor layout — session/display data)
│   └── ports
│       ├── inputs[]   { name, type, required }
│       └── outputs[]  { name, type }
└── edges[]
    ├── source        (node id)
    ├── sourcePort    (port name)
    ├── target        (node id)
    └── targetPort    (port name)
```

Rules:

- Node ids are stable across edits (never reused or renumbered arbitrarily) so connections and document bindings survive changes.
- `position` is editor display data. It is part of the serialized graph for UX continuity but has no execution semantics.
- The graph is stored inside the project document and serialized with the versioned schema (see `ARCHITECTURE.md` §4).

## 5. Port Type System

Port types define what can connect to what. Core type families:

| Type family | Examples | Notes |
|---|---|---|
| `float` | numbers, progress | Base scalar type; most numeric ports |
| `vec2` / `vec3` / `vec4` | positions, sizes, colors | Colors as vec4 (rgba) |
| `texture` | image, environment maps | Asset-backed |
| `object` | 3D object reference | Passed by reference, not copied |
| `camera` / `light` | camera, light reference | Passed by reference |
| `material` | material (or shader-graph result) | The material output is the TSL/effect result |
| `animation` | timeline/keyframe values | Drives Animation Core bindings (DOM via WAAPI adapter, 3D/material/particle/node-value via core evaluation) |
| `trigger` | click, scroll-trigger events | Fires, not numeric; only connects to trigger inputs |
| `effect` | effect/shader-graph result | Chains effect nodes |
| `website` | website section binding | Section Output binding |

**Conversion rules:**

- `float → vec3` allowed (scalar broadcast) only where the target semantics accept it.
- `vec3 → float` requires an explicit Reduce/Channel node (never implicit).
- `trigger → float` produces 1 on fire, 0 otherwise (documented semantics).
- Implicit conversions are **minimal and explicit**. Undocumented magic conversions are bugs.
- Type errors must be shown to the user at connection time (prevented) and in the validation report (for files loaded from disk).

## 6. Graph Execution

- **Evaluation model:** topological evaluation of the graph each frame, in dependency order.
- **Incremental:** dirty-flagging — a node re-evaluates only when one of its inputs (or its own parameters) changed. Outputs propagate through downstream dirty nodes.
- **Per-frame budget:** the engine tracks evaluation cost per frame; heavy nodes may be deferred to the next frame within a defined policy. Budgets are documented and tested (Phase 7 exit criteria).
- **Determinism:** the same graph + same inputs produce the same outputs. No hidden randomness except explicitly via the Random node (seeded).
- **Inputs:** input nodes are driven by the input-capture system (mouse, scroll, click, time, keyboard, touch, viewport size) and feed the graph each frame.
- **Outputs:** node outputs bind to document state (transforms, materials, animations, effects, section bindings). The execution engine writes through the document model — never to a parallel scene.

## 7. Validation

The system validates graphs on every change and on load:

- **Connection validity** — port type matches; no duplicate edges; no self-loops.
- **Structural** — no dangling required inputs (nodes whose required input has no connection); no cycles (feedback loops are unsupported in v1).
- **Semantic** — referenced objects/assets exist and are still valid.
- Errors are shown in the node editor (inline on edges/nodes) and in a validation report panel.

## 8. Node Groups

- **Groups are containers** that organize nodes visually inside the node editor (drag a selection into a group, like grouping in Blender/Unreal).
- Groups have **no execution semantics** — they do not pass data, do not create a scope, and do not affect evaluation. They exist purely for organization and readability.
- A group can be collapsed/expanded and labeled.
- Groups are serialized in the graph for UX continuity but are ignored by the execution engine, the IR compiler, and validation (except that a node may not be a member of two groups).
- **Rule:** when a graph needs data transformation, add a node — never try to make a group do work.

## 9. Presets

**Presets** are pre-built, reusable node configurations. Two kinds:

1. **Effect presets** — curated, ready-to-use effect configurations (e.g. a "Gold Dissolve", a "Water Ripple", a "Spark Burst") backed by real effect nodes. A preset is **not a shortcut past the node system**: applying a preset inserts real nodes into the graph, so the user can edit every parameter.
2. **Graph presets** — reusable sub-graphs (e.g. a "scroll-to-camera" block, an "input-to-effect" block) that can be dropped into a graph and re-parameterized.

**Preset rules:**

- **Every preset must actually work.** A preset is a set of real nodes; if the effect doesn't render or the graph doesn't evaluate, the preset does not ship.
- **Presets are editable.** The user can break a preset apart and edit the underlying nodes freely.
- **Presets are not magic.** A preset never introduces behavior that the node system cannot express or the IR cannot export.
- Presets are organized in the Asset Browser / a preset browser (Phase 23), with thumbnails and categories.
- **Storage format and library mechanics are an open decision**, resolved in Phase 23 (see `ARCHITECTURE.md` §10, decision #5).

## 10. Node Authoring Rules

To add a node (also see `ARCHITECTURE.md` §9):

1. **Catalog entry** — register the node in this document's category table with its ports and semantics.
2. **Schema** — add the node type to the graph schema and validation.
3. **Execution handler** — implement evaluation in the execution engine.
4. **IR lowering** — define how the node lowers into IR (automatic for pass-through nodes; explicit for effects).
5. **Tests** — unit tests for evaluation + type rules; parity check that export behavior matches preview.

A node is **not done** if any layer is missing. Partial nodes do not appear in the palette.

---

## 11. Node Catalog v1 — Research & Design (PROPOSED, NOT APPROVED)

> **Status:** research and design only (Node Factory research sprint, 2026-11-30, user-selected "research and design only"). **Nothing in this section is approved or implemented.** It does not change §1–§10. It does not open Phases 5–7, 12–16, and it does not bypass gate D7 (`ROADMAP.md` Phase 4). Items marked **⚑ decision** need explicit user approval in their owning phase. The sprint log, library evidence and remaining tasks are in `NODE_FACTORY_PROGRESS.md` (repository root).

### 11.1 Current state (verified on main@503eb90)

- **There is no node system yet.** Schema v1 has `GraphNode { id, type, category, params, position, collapsed }` and `GraphEdge { id, source, target, sourcePort, targetPort }` (`src/core/document/types.ts`). There are no node definitions, port types, registry, palette, graph editor, evaluator, IR or preview runtime. The Node Editor panel is an empty state.
- **The validator checks shape only.** `validate.ts` requires `type` and `category` to be non-empty strings. It does not check them against a catalog, and it has no port or edge-type checks. `findReferenceIssues` reports edges whose source or target node is missing.
- **The node libraries aren't dependencies yet.** `@xyflow/react` and `three` are not installed. Per `PHASE4_EDITOR_WORKSPACE_ARCHITECTURE.md`, they are added in Phases 5 and 8.

### 11.2 Gaps and inconsistencies found in the current docs

| # | Finding | Where | Proposed resolution (⚑ = needs approval) |
|---|---|---|---|
| G1 | Category id is `'d3'` in code and `3d` in the docs. | `types.ts` vs §4 | Keep `'d3'` as the stored id (it's a valid identifier); show "3D" in the UI. Document the mapping. ⚑ Phase 6 |
| G2 | Reference flow 1 uses a **Distance** node, which is not in the catalog. | §2 | Add `logic.distance` (§11.6). ⚑ |
| G3 | §5 requires an explicit "Reduce/Channel" node for vec→float, but none exists. | §5 vs §2 | Add `logic.splitVector` and `logic.combineVector`. ⚑ |
| G4 | Compare/AND/OR/NOT/Switch are boolean logic, but there is no boolean port type. | §5 | Add a `bool` port type with explicit conversions (§11.4). ⚑ |
| G5 | There are no constant/value nodes, and no rule for unconnected inputs. | §3 | Unconnected inputs use an **inline value** stored in `params` (§11.3), plus `logic.number` / `logic.vector` / `logic.color` constants. ⚑ |
| G6 | There's no arithmetic, range-mapping or smoothing node, yet every reference flow needs scaling, and cinematic motion needs damping. | §2 | Add `logic.math`, `logic.mapRange`, `logic.smooth`. ⚑ |
| G7 | Node definitions are unversioned (`GraphNode` has no version), so param migrations are impossible. §4 shows `ports` stored per node, while ARCHITECTURE §4.1 says ports aren't modelled. | §4, `types.ts` | Store `typeVersion` per node; **derive ports from the definition** instead of storing them. This is a schema change, so it goes under the TD-016 migration rules. ⚑ Phase 6 |
| G8 | Blend semantics are undefined (which types? what formula?). | §2 | Define Blend as linear interpolation with a `valueType` param (§11.6). ⚑ |
| G9 | `trigger → float` is "1 on fire", but the pulse length is undefined. | §5 | Output 1 for **exactly the evaluation frame** in which the trigger fires, otherwise 0. ⚑ |
| G10 | Input units are undefined: Mouse Position in pixels or normalized? Scroll Progress relative to the page or a section? | §2 | Define the units in §11.7. ⚑ Phase 13 |
| G11 | The Random node's resampling behaviour is undefined. | §6 | Seed param; resample on load and on an optional trigger input only. Never re-roll every frame implicitly. ⚑ |
| G12 | The Trigger node's semantics are undefined. | §2 | Edge detector: bool → trigger, mode rising/falling/both (§11.6). ⚑ |
| G13 | The `animation` port type and the Animation output depend on TD-002, which is not user-approved. | §5, TD-002 | No animation-typed node is specified until TD-002 is approved (Phase 11/12). |
| G14 | Delay and Sequence are on the user's wish list but deferred by the master plan. | §2 | Remain deferred; listed in §11.8 only. |

### 11.3 Proposed node definition contract (design spec, not code)

Each node type is one self-contained, copyable definition file. It is pure data plus a pure evaluator: no React and no UI imports.

```ts
// Proposed — Phase 6 (graph) + Phase 7 (execution-engine).
type PortType = 'float' | 'bool' | 'vec2' | 'vec3' | 'vec4' | 'trigger'
              | 'texture' | 'object' | 'camera' | 'light' | 'material' | 'effect' | 'website';
type NodeKind = 'source' | 'value' | 'frame' | 'event' | 'sink';      // §11.5

interface PortSpec {
  id: string;                 // stable; edges reference it (sourcePort/targetPort)
  label: string;
  type: PortType | { fromParam: string };   // param-typed ports (Blend, Switch, …)
  required?: boolean;         // required inputs must be connected (validation error)
  inline?: ParamSpec;         // optional inputs: value used while unconnected
}

interface ParamSpec {
  id: string; label: string;
  control: 'number' | 'slider' | 'toggle' | 'select' | 'vector' | 'color';
  default: unknown;
  min?: number; max?: number; step?: number; softMax?: number;   // validation + UI range
  options?: { value: string; label: string }[];                   // for 'select'
  advanced?: boolean;         // collapsed under "Advanced" in the Inspector
}

interface NodeDefinition<State = void> {
  type: string;               // e.g. 'logic.mapRange' — stored in GraphNode.type
  typeVersion: number;        // bumped on breaking param/port changes; migrate() required
  category: 'input' | 'd3' | 'animation' | 'effects' | 'logic' | 'output';
  kind: NodeKind;
  label: string; description: string; icon: string;   // lucide-react icon name
  keywords?: string[];        // palette search (UI_UX §6.2)
  inputs: PortSpec[]; outputs: PortSpec[]; params: ParamSpec[];
  createState?(): State;      // per-node runtime state (Smooth, Random, Trigger)
  evaluate(ctx: EvalContext, inputs: Values, params: Values, state: State): Result;
  migrate?(fromVersion: number, params: Values): Values;
  lower?: IRLowering;         // Phase 7/21 — pass-through by default
}

interface EvalContext { time: number; delta: number; frame: number; }   // read-only
interface Result { outputs: Values; diagnostics?: Diagnostic[] }        // never throws
```

**Rules:**

1. **The registry is the only source of truth.** The palette, validation, Inspector and evaluator all read the same definition, so nothing is duplicated between UI and engine.
2. **Only registered, complete definitions appear in the palette** (§1.4, §10).
3. **An unknown `type` on load** stays in the document unchanged (no data loss). It is shown as a "Missing node type" diagnostic and never evaluated.
4. **Evaluators are pure functions** of `(ctx, inputs, params, state)`. They never touch the DOM, the document or globals, so the same file runs in editor preview and in the exported runtime (§1.3).

### 11.4 Proposed port-type additions and conversions

| From → To | Rule |
|---|---|
| `bool → float` | Implicit: true = 1, false = 0. ⚑ |
| `float → bool` | **Not implicit.** Use Compare. |
| `trigger → float` | 1 during the firing frame, else 0 (G9). |
| `trigger → bool` | true during the firing frame. ⚑ |
| `float → vec2/vec3/vec4` | Broadcast, only into ports flagged `acceptsBroadcast` (§5). |
| `vecN → float`, `vecN → vecM` | Never implicit; use Split/Combine Vector. |

**Port colours:** each new type follows the UI_UX §6.1 "colored by port type" rule, with token values chosen in Phase 5.

**Numeric safety (all nodes):** a non-finite result (NaN or ±Infinity) is never propagated. The output is replaced by `0` and the node shows a warning diagnostic naming the cause (for example "Division by zero"). Tests assert this per node.

### 11.5 Node kinds and evaluation (refines TD-004 without changing it)

| Kind | Evaluates when | Examples |
|---|---|---|
| `source` | Input-capture system changes (mouse/scroll/viewport), or once for constants | Mouse Position, Scroll Progress, Number |
| `value` | An input or param changed (memoized; unchanged output → no downstream propagation) | Math, Clamp, Map Range, Compare |
| `frame` | Every frame while active; must declare when it is settled so it can stop dirtying | Time, Smooth |
| `event` | Its trigger input fires (TD-004 rule 4) | Trigger, Random (resample) |
| `sink` | Its inputs changed; writes through the document model, never a parallel scene (§6) | 3D Object Output, Camera Output |

**Ordering:** Kahn's topological sort, with ties broken by node id (TD-004 rule 2). Cycles are rejected at connect time and on load.

### 11.6 First-wave node specifications (renderer-free; implementable in Phase 7)

These nodes need no renderer, DOM or new dependency. They are the minimum set that lets the Phase 7 exit test (`Time → Transform`) and every reference flow be built. All are `category: 'logic'` unless noted.

**Columns:**
- **I/O:** `name:type=default`; ★ = required.
- **Params:** `[min..max]`.

| Type id | Kind | Inputs | Outputs | Params | Semantics | Edge cases / diagnostics |
|---|---|---|---|---|---|---|
| `logic.number` | source | — | `value:float` | `value=0` | Constant. | Rejects non-finite param values on load (falls back to the default and warns). |
| `logic.vector` | source | — | `value:vec3` | `x,y,z=0` | Constant vector. | Same as Number. |
| `logic.color` | source | — | `color:vec4` | `color=#ffffffff` (sRGB hex) | Converted to linear RGBA (sRGB→linear, same formula as three.js `Color`). | Invalid hex: falls back to the default and warns. |
| `input.time` (category input) | frame | — | `seconds:float`, `delta:float` | `speed=1 [0..10]`, `paused=false` | `seconds` accumulates `delta·speed` from preview start; `delta` is clamped to ≤ 0.1 s. | Tab hidden or resume: the delta clamp prevents jumps. |
| `logic.math` | value | `a:float=0`, `b:float=0` | `result:float` | `op=add` ∈ add, subtract, multiply, divide, power, min, max, modulo, abs, negate, sin, cos, round, floor, ceil | `abs`/`negate`/`sin`/`cos`/`round`/`floor`/`ceil` ignore `b`. `modulo` is Euclidean (result always ≥ 0, as three.js `euclideanModulo`). | Divide/modulo by 0 → 0 + warning. A non-finite `power` result → 0 + warning. |
| `logic.clamp` | value | `value★:float`, `min:float=0`, `max:float=1` | `result:float` | — | `min(max(value, lo), hi)` with lo = min(min,max), hi = max(min,max). | Swapped min/max is handled, with an info diagnostic. |
| `logic.mapRange` | value | `value★:float`, `fromMin=0`, `fromMax=1`, `toMin=0`, `toMax=1` | `result:float` | `clamp=true`, `interpolation=linear` ∈ linear, smoothstep, smootherstep | `t = (v−fromMin)/(fromMax−fromMin)`; optionally clamped and shaped; `toMin + t·(toMax−toMin)`. | `fromMin == fromMax` → outputs `toMin` + warning. |
| `logic.blend` | value | `a`, `b` (typed by `valueType`), `factor:float=0.5` | `result` (same type) | `valueType=float` ∈ float, vec2, vec3, vec4; `clampFactor=true` | `a + (b−a)·factor`, componentwise. Colours blend in linear space. | Changing `valueType` disconnects incompatible edges in **one undo step** and lists them in a toast. |
| `logic.compare` | value | `a:float=0`, `b:float=0` | `result:bool` | `op=greater` ∈ greater, greaterEqual, less, lessEqual, equal, notEqual; `epsilon=1e-6 [0..1]` | `equal` is `|a−b| ≤ epsilon`. | — |
| `logic.and` / `logic.or` | value | `a:bool=false`, `b:bool=false` | `result:bool` | — | Boolean. | — |
| `logic.not` | value | `value:bool=false` | `result:bool` | — | Boolean. | — |
| `logic.switch` | value | `condition★:bool`, `ifTrue`, `ifFalse` (typed by `valueType`) | `result` | `valueType=float` ∈ float, bool, vec2, vec3, vec4 | Chooses `ifTrue` or `ifFalse`. Both branches are evaluated (pure, cheap). | Same disconnect rule as Blend. |
| `logic.random` | event | `resample:trigger` (optional) | `value:float` | `min=0`, `max=1`, `seed=1 [0..2³²−1]` | Per-node Mulberry32 state seeded from `seed`. Draws once on load, then once per `resample` fire. Deterministic (§6). | Seed changed → re-seeds and redraws. |
| `logic.smooth` | frame | `target★:float` | `value:float` | `halfLife=0.15 s [0.001..10]` | `y += (x−y)·(1 − 2^(−Δt/halfLife))`, so the motion is the same at any frame rate. Snaps to the target and reports **settled** when `|x−y| < 1e-5`, then stops evaluating until the target changes. | First frame: `y = x` (no fly-in). |
| `logic.splitVector` | value | `vector★` (typed by `size`) | `x,y[,z][,w]:float` | `size=3` ∈ 2, 3, 4 | Component extraction (the explicit Channel node required by §5). | — |
| `logic.combineVector` | value | `x,y[,z][,w]:float=0` | `vector` | `size=3` ∈ 2, 3, 4 | Build a vector. | — |
| `logic.distance` | value | `a★`, `b` (typed by `size`, default 0) | `distance:float` | `size=2` ∈ 2, 3 | Euclidean distance. | — |
| `logic.trigger` | event | `condition★:bool` | `fired:trigger`, `active:bool` | `edge=rising` ∈ rising, falling, both | Fires on a bool edge. First evaluation never fires. | — |

**Easing** (`animation.easing`, MVP catalog) is also a pure `float → float` function: `t★:float` → `value:float`, `preset=easeInOut` ∈ linear, easeIn, easeOut, easeInOut (cubic; the presets of UI_UX §7), input clamped to 0..1. It is **owned by Phase 12** and is listed here because it needs no runtime.

### 11.7 Second-wave specifications: core inputs (Phase 13; preview surface required)

Category `input`, kind `source`. Units are defined here to close G10. ⚑ Phase 13.

| Type id | Outputs | Params | Semantics |
|---|---|---|---|
| `input.mousePosition` | `position:vec2`, `pixels:vec2`, `inside:bool` | `space=normalized` ∈ normalized, uv | `normalized`: x,y ∈ −1..1, y up (matches three.js NDC). `uv`: 0..1, y down. Relative to the preview surface. Keeps its last value when the pointer leaves; `inside` turns false. Pointer events, so touch counts as a mouse. |
| `input.mouseClick` | `clicked:trigger`, `isDown:bool` | `button=primary` ∈ primary, secondary, middle | Page-level. Object or section targets come with raycasting (Phases 10/19). |
| `input.scrollProgress` | `progress:float` | `scope=page` (section scope arrives with Phase 17) | `scrollTop / (scrollHeight − clientHeight)`, clamped to 0..1. A non-scrollable page gives 0. |
| `input.scrollPosition` | `pixels:float`, `direction:float` (−1, 0, 1) | — | Raw scroll offset in CSS px. |
| `input.viewportSize` | `size:vec2` (CSS px), `aspect:float`, `pixelRatio:float` | — | Updates on resize, throttled to one update per frame. |
| `input.mouseHover` | `hovered:bool`, `entered:trigger`, `left:trigger` | `target` (object or section reference) | **Blocked** until there are hover targets (3D raycast in Phase 10; sections in Phase 17). Must not ship as page-only hover. |
| `input.keyboard` | `pressed:bool`, `down:trigger`, `up:trigger` | `key` (e.g. `Space`, `KeyW`; KeyboardEvent.code) | Ignored while focus is in a text field in the exported site. Never captures editor shortcuts in preview (TD-020 scopes). |

### 11.8 Later waves (phase-owned; specified in their phases, not here)

| Wave | Phase | Nodes | Prerequisite |
|---|---|---|---|
| 3 | 11/12 | Timeline, Keyframe, Loop, Animation Progress, Easing; deferred: Delay, Sequence | TD-002 approval; TD-013 interpolation defaults |
| 4 | 8–10 | Transform, Object, Camera, Light, Material, Model, Environment, Group; outputs 3D Object / Camera / Material | three + R3F (Phase 8), assets (Phase 9) |
| 5 | 14–16 | Particles, Ripple, Dissolve, Displacement → Noise, Glow, Blur, Wave, Distortion, Morph, Flow Field, Trail (Liquid deferred, TD-005) | Effect framework; **renderer constraints in `NODE_FACTORY_PROGRESS.md` §4** |
| 6 | 17–19 | Website Section Output; section-scoped Scroll Progress and Hover | Website builder |

### 11.9 Example graphs in the schema-v1 shape

Positions are omitted except in E1 for brevity. Every `type`, port id and param below refers to §11.6–§11.7.

**E1: Mouse parallax (waves 1, 2 and 4).** Mouse Position → Split → Map Range → Smooth → Combine → 3D Object Output.

```json
{ "nodes": [
  { "id": "n_mouse",  "type": "input.mousePosition", "category": "input", "params": { "space": "normalized" }, "position": { "x": 0,   "y": 0 }, "collapsed": false },
  { "id": "n_split",  "type": "logic.splitVector",   "category": "logic", "params": { "size": 2 },             "position": { "x": 220, "y": 0 }, "collapsed": false },
  { "id": "n_mapX",   "type": "logic.mapRange",      "category": "logic", "params": { "fromMin": -1, "fromMax": 1, "toMin": -0.4, "toMax": 0.4, "clamp": true, "interpolation": "linear" }, "position": { "x": 440, "y": 0 }, "collapsed": false },
  { "id": "n_smooth", "type": "logic.smooth",        "category": "logic", "params": { "halfLife": 0.2 },       "position": { "x": 660, "y": 0 }, "collapsed": false },
  { "id": "n_comb",   "type": "logic.combineVector", "category": "logic", "params": { "size": 3, "y": 0, "z": 0 }, "position": { "x": 880, "y": 0 }, "collapsed": false }
],
  "edges": [
  { "id": "e1", "source": "n_mouse",  "sourcePort": "position", "target": "n_split",  "targetPort": "vector" },
  { "id": "e2", "source": "n_split",  "sourcePort": "x",        "target": "n_mapX",   "targetPort": "value" },
  { "id": "e3", "source": "n_mapX",   "sourcePort": "result",   "target": "n_smooth", "targetPort": "target" },
  { "id": "e4", "source": "n_smooth", "sourcePort": "value",    "target": "n_comb",   "targetPort": "x" }
] }
```

`n_comb.vector` is then connected to a 3D Object Output `rotation` input once wave 4 exists. The inline values `y` and `z` are stored in `params`, per G5.

**E2: Scroll-driven camera (waves 1–4).** `input.scrollProgress.progress → animation.easing(t) → logic.blend(valueType=vec3, a=start, b=end; factor) → Camera Output.position`.

**E3: Scroll trigger (waves 1–3).** `input.scrollProgress → logic.compare(op=greaterEqual, b=0.5) → logic.trigger(edge=rising).fired →` animation play (Phase 12 / TD-002).

**E4: Hover proximity glow (waves 1, 2 and 4).** `input.mousePosition.position → logic.distance(a; b=(0,0)) → logic.mapRange(0..0.6 → 1..0, clamp) → logic.smooth → logic.blend(valueType=vec4, a=base colour, b=glow colour) → Material Output.color`.

### 11.10 Test plan (applies to every node when implemented)

1. **Definition validity**, as a registry test over all nodes:
   - unique `type`, unique port ids;
   - every port typed;
   - every default inside its `[min..max]`;
   - every `select` default is one of its options;
   - `typeVersion ≥ 1`.
2. **Defaults:** evaluating with no connections and default params gives the documented output.
3. **Connected and unconnected inputs:** a connected input overrides its inline value; disconnecting restores the inline value.
4. **Edge cases:** every row in the §11.6/§11.7 "edge cases" column has a test, including the non-finite guard (§11.4).
5. **State nodes** (Smooth, Random, Trigger, Time):
   - frame-rate independence: the same total time split into 30 vs 144 frames gives the same result within 1e-4;
   - determinism with a fixed seed;
   - the settle/stop-dirtying behaviour.
6. **Serialization:** the node round-trips through `serializeDocument` → `deserializeDocument` without loss; an unknown type is preserved; `migrate()` covers every past `typeVersion`.
7. **Validation:** illegal connections are rejected with a readable reason; required-unconnected, cycles and duplicate fan-in are all reported.
8. **Parity** (Phase 20/21): preview and exported runtime give identical outputs for recorded input traces.

### 11.11 Proposed source layout (aligns with ARCHITECTURE §3 modules)

```
src/engine/graph/            # module "graph": portTypes.ts, registry.ts, validateGraph.ts (+ tests)
src/engine/execution/        # module "execution-engine": evaluate.ts (Kahn + dirty flags), context.ts
src/engine/nodes/<category>/<NodeName>/
    <NodeName>.node.ts       # the NodeDefinition — self-contained, copyable, no UI imports
    <NodeName>.test.ts
    README.md                # generated-from-definition reference + usage notes
src/engine/nodes/index.ts    # explicit registration list (no auto-discovery magic)
```

`README.md` per node and a central node index are generated from the definitions in Phase 6, so the docs can't drift from the code.

### 11.12 Decisions this design needs (owning phase)

| # | Decision | Owner |
|---|---|---|
| ND-1 | Accept the definition contract (§11.3) and "ports derived from definitions; `typeVersion` stored" (G7) | Phase 6, via TD-016 migration rules |
| ND-2 | Add the `bool` port type and the §11.4 conversions | Phase 6 |
| ND-3 | Add the first-wave catalog additions: Number, Vector, Color, Math, Map Range, Smooth, Split/Combine Vector, Distance | Phase 6/7 |
| ND-4 | Pin the semantics of Blend, Random, Trigger and `trigger→float` (G8, G9, G11, G12) | Phase 7 |
| ND-5 | Input units (§11.7) | Phase 13 |
| ND-6 | Category id `'d3'` (G1) | Phase 6 |
| ND-7 | Effect renderer path (Glow/Blur post-processing under TD-003; particles on WebGL2). See `NODE_FACTORY_PROGRESS.md` §4. | Before Phase 14 |

## 12. App integration (implemented, Phase B/F)

The application runs **Node Lab's engine** (`node-lab/`) directly. There is no second node system.

| Piece | File | Role |
|---|---|---|
| Lab import point | `src/engine/lab.ts` | The only app import of `node-lab/src/index.ts` |
| Registry | `src/engine/registry.ts` | `NODEWEB_NODES` = Node Lab's 28 nodes + 9 app nodes (37 in total). Definitions are wrapped only to time `evaluate()` for the debug overlay |
| App nodes | `src/engine/nodes/**` | `input.objectPointer`, `input.timer`, `logic.toggle`, `animation.timelineTime`, `d3.objectTransform`, and the outputs `output.setProperty`, `setTransform`, `setVisible`, `setColor` |
| Controller | `src/engine/graphController.ts` | Converts the document graph (`toLabGraph`), steps the lab engine every frame, collects outputs, diagnostics, rejected wires and timings |
| App inputs | `src/engine/appInput.ts` | Supplies pointer, keyboard, scroll, viewport, object picks and time from the editor (Play mode), Preview or the exported site |
| Graph editing | `src/engine/graphOps.ts`, `src/workspaces/nodeeditor/` | @xyflow/react UI: palette with search and categories, typed wires through `canConnect`, inline params, collapse, comments, copy/paste, duplicate, minimap, context menu, templates |

**Execution rules:**
- The graph runs in topological order, and cycles are rejected.
- Node state persists across frames, and triggers last one frame.
- Output nodes write **overrides**, which win over timeline values. The document is never mutated by the runtime.
- In edit mode, node results are shown as debug values but not applied to the scene. Press Play, or use Preview or the export, to see them applied.

**AI:** the AI assistant builds its catalog from this same registry (`src/ai/assistant.ts`, `appCatalog()`), so it can only propose nodes that exist (`docs/AI_ASSISTANT.md`).

**Tests:**
- `src/engine/engine.test.ts`: workflows 2, 6 and 7 at engine level.
- `src/engine/templates.test.ts`.
- The node editor component tests.
- `src/runtime/player/player.test.tsx`: picking and the runtime in a page.
