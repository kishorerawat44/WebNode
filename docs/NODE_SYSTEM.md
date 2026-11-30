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
