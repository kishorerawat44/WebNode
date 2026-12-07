# ARCHITECTURE.md — NodeWeb

**Status:** Phase 1 artifact. This is the source of truth for the architecture. Changes require user approval (see `AGENTS.md` §3).

**Phase 1 validation (2026-11-30):** The architecture was researched and validated against current technology — **no changes required**. See `PHASE1_RESEARCH_REPORT.md`. The open-decisions log in §10 has been updated with Phase 1 dispositions.

## 1. Architectural Principles

1. **One document model.** A project is one serializable document. All state (website structure, 3D scene, animations, effects, node graph) lives in the document model and flows through it. No module keeps parallel, ad-hoc state.
2. **One compilation path — the IR.** The node graph is compiled to an Intermediate Representation. **Preview and export both run the IR.** There is no second, divergent implementation of the user's graph. This guarantees preview ⇄ export parity, the product's core promise.
3. **Layered modules with strict dependency rules.** No layer may bypass the document model or import across layers in the wrong direction.
4. **No speculative abstraction.** Modules and interfaces exist when they have a current consumer.
5. **No-code guarantee is architectural.** Every user-visible capability must be expressible through the document model and node graph. If it cannot be, it is an architecture gap to be designed, not a workaround.

## 2. Layer Map

```
┌─────────────────────────────────────────────────────────────┐
│ UI LAYER                                                     │
│   Workspaces: Dashboard · Website Canvas · 3D Viewport ·    │
│   Node Editor · Timeline · Asset Browser · Properties ·     │
│   Preview · Export                                          │
│   (React + Tailwind + @xyflow/react + R3F)                  │
├─────────────────────────────────────────────────────────────┤
│ WORKSPACE / FEATURE MODULES                                  │
│   graph-editor · viewport · asset-browser · timeline ·      │
│   website-builder · properties · preview · export-dialog    │
├─────────────────────────────────────────────────────────────┤
│ ENGINE LAYER                                                 │
│   graph (schema, validation, execution) · animation ·       │
│   3d (scene, objects, materials, lights, cameras) ·         │
│   effects (particle, shader/TSL, presets) · inputs ·        │
│   codegen (IR compiler, HTML/CSS/JS emitter)                │
├─────────────────────────────────────────────────────────────┤
│ DOCUMENT MODEL (single source of truth)                      │
│   project → sections → scene → objects → animations →       │
│   effects → node graph                                     │
├─────────────────────────────────────────────────────────────┤
│ IR / CODEGEN (compiler core)                                 │
│   graph → IR (typed, dependency-ordered) → preview runtime  │
│   / static export bundle                                    │
└─────────────────────────────────────────────────────────────┘
```

**Dependency rules:**

- UI → workspace modules → engine → document model. Arrows point downward only.
- The document model depends on nothing (it is plain serializable data).
- The IR compiler consumes the document model and node graph; the preview runtime and export bundle are **outputs** of the compiler, not separate hand-written implementations.
- Third-party libraries (Three.js, @xyflow/react, R3F/Drei, Zustand) are wrapped behind internal interfaces so they can be upgraded without rewriting modules. The custom animation runtime is an in-house module (not a third-party library), wrapped behind the same internal-interface discipline.

## 3. Modules & Their Responsibilities

| Module | Layer | Responsibility |
|---|---|---|
| **document-model** | Core | The serializable project document: sections, scene, objects, materials, animations, effects, node graph. The single source of truth. No dependencies on other modules. |
| **graph-editor** | UI | The node editor UI (`@xyflow/react`): node/edge rendering, drag/connect/edit interactions, palette, undo/redo, validation display. Reads and writes the graph in the document model. |
| **graph** | Engine | Graph schema (nodes, edges, groups), port type system, serialization + versioning + migrations, graph validation (types, cycles, dangling inputs). |
| **execution-engine** | Engine | Per-frame evaluation of the graph: topological order, dirty-flag incremental recomputation, per-frame budget, output binding to document state. |
| **inputs** | Engine | Input capture (mouse, scroll, click, time, keyboard, touch, viewport) exposed as input nodes feeding the execution engine. |
| **3d** | Engine | Scene construction and rendering bindings: objects, cameras, lights, environments, materials; R3F integration; viewport view of the document. |
| **animation** | Engine | Approved custom runtime direction (Path A) for shared preview/export. Detailed Animation Core data model, adapters, binding, sequencing/event semantics, and full scope are proposed under TD-002 and require approval before Phase 11/12. |
| **effects** | Engine | Effect implementations: particle system, TSL-based shader/effect nodes, effect presets. All effects are node-backed. |
| **website-builder** | UI | Website canvas, section/component model, responsive breakpoints, section tree. Reads/writes the document's website section. |
| **properties** | UI | Property editors for the current selection (object, node, section, component). Writes to the document model. |
| **asset-browser** | UI | Asset import (GLB/GLTF, textures, media), asset library, metadata, thumbnails. |
| **timeline** | UI | Timeline UI: tracks, keyframes, playhead, curve editor, playback controls. Binds to the animation module. |
| **preview** | UI | The full-site preview surface running the IR runtime (the same runtime export uses). |
| **codegen** | Compiler | IR compiler + codegen: graph → IR; IR → HTML/CSS/JS static bundle for export. Also produces the export validation report. |
| **persistence** | Core | Project file read/write (versioned JSON), Tauri filesystem commands, migrations. |
| **editor-shell** | UI | *(Phase 4, approved 4.1)* Screen switch, Editor screen composition, layout engine (split/stack tree, splitter, docking, keep-alive panel slots, presets, layout persistence), panel / tool / inspector-section registries, command registry and scoped shortcuts. Owns UI state only — never document data (TD-019 – TD-022). |
| **testing** | Cross-cutting | Unit/component/E2E/parity test suites and the asset test corpus. |

## 4. Document Model

```
Project
├── meta            (id, version, settings: quality preset, theme, paths)
├── website
│   ├── sections[]  (ordered)
│   │   ├── type    (container, text, image, video, button, navigation,
│   │   │             portfolio-grid, form, footer, 3d-section)
│   │   ├── layout  (styles, breakpoints: desktop/tablet/mobile)
│   │   ├── content (component-specific data)
│   │   └── bindings (node-graph outputs applied to this section)
├── scene
│   ├── objects[]   (id, type, transform, visibility, parent/group)
│   ├── cameras[]   (id, transform, animation, active flag)
│   ├── lights[]    (type, intensity, shadows)
│   ├── environments (HDR/preset, exposure, tone mapping)
│   └── assets[]    (glb/gltf references, textures, media)
├── animations[]    (keyframe tracks, curves, timing, loop, sequence)
├── effects[]       (preset instances + parameter nodes)
└── nodeGraph
    ├── nodes[]     (id, type, category, params, ports)
    └── edges[]     (source, target, sourcePort, targetPort)
```

Rules:

- The document is **fully serializable** (JSON) and round-trips losslessly. The serialized schema is **versioned**; loading an older version applies migrations.
- The document is the only state source. UI state (selection, panel layout, viewport camera) is **session state**, not document state — it is not serialized.
- Changes to the document are the only way features affect the project. This is the mechanism that makes "every control actually works" verifiable: every control writes to the document.

### 4.1 Document model v1 — implementation status and limitations (Milestone 3.1R)

- **Schema v1** (`src/core/document/types.ts`) implements a subset of the tree above: `meta`, `website.sections`, `scene` (objects, cameras, lights, environment), `animations.tracks`, `effects.instances`, `nodeGraph` (nodes, edges). `scene.assets`, section `bindings` and node `ports` are not modelled yet.
- **Validation on load** (`validate.ts`): structural corruption (wrong types, missing collections, non-string or duplicate ids, unknown future schema versions) is **rejected** with a user-readable message; the app never crashes on a malformed file. **Referential problems** (dangling edge endpoints, parents, animation targets) are **reported, not rejected**, in the Validation panel so a user can still open and repair a project.
- **Ids** are generated with `crypto.randomUUID` (prefixed by kind); ids are opaque strings and are validated for uniqueness per collection on load.
- **Migration:** `migration.ts` upgrades older files and refuses files from a newer schema. Any future schema change must add a migration step and fixtures. **Model v2** (pages, names, section ↔ scene links, unified cameras/lights, object lock) is approved in principle for Phase 4 Milestone 4.6 as a high-risk migration with mandatory migration tests, backward compatibility and recovery (TD-016; `PHASE4_EDITOR_WORKSPACE_ARCHITECTURE.md` §8).
- **History (v1):** whole-document snapshots of document content only; session/UI state never enters history. Snapshot history is adequate for v1 sizes; a transactional/patch history is a future decision (TD-015).

### 4.2 Persistence (Milestone 3.1R)

- **Desktop (Tauri):** each project is a single `.nodeweb.json` file at a location the user chooses. All file I/O goes through NODEWEB's own Rust commands (`src-tauri/src/projects.rs`); the webview has **no filesystem permission** and no fs plugin. Commands only touch paths the user picked in a native dialog or that are in the app-owned recent-projects index; writes are atomic; files over 64 MiB are refused. See TD-018.
- **Browser (dev/E2E target):** projects are stored in IndexedDB through one cached connection (falls back to in-memory storage when IndexedDB is unavailable, with an explicit notice); Open… imports a file via the browser file picker. A project bundle format with assets is TD-017.
- **Removal semantics:** desktop "Remove" forgets the project from the recent list (the file stays on disk); browser "Delete" deletes the stored copy. The open project cannot be removed.

### 4.3 Editor UI state (Phase 4, approved in Milestone 4.1)

UI state is split across focused stores and never enters the document or undo history (TD-021):
- `selectionStore`: multiple selection, ids only, pruned after document changes.
- `layoutStore`: layout tree, preset, active panel; persisted per project beside the project file, never inside it (TD-019).
- `viewportStore`, `toolStore`, `hierarchyUiStore`.
- A slimmed `sessionStore`.

Document edits made by gestures use `beginEdit` / `previewEdit` / `commitEdit`, giving one undo step per gesture.

## 5. The IR (Intermediate Representation)

The IR is the compiler core's output. It is a **typed, dependency-ordered instruction stream** describing everything the site must do:

- scene construction (objects, cameras, lights, environments),
- animation playback (approved custom-runtime direction; proposed Animation Core timelines/adapters, scroll/mouse hooks),
- effect computation (particles, shaders),
- interaction wiring (inputs → effects → outputs),
- website rendering structure.

**How it works:**

1. The node graph (from the document) is lowered to IR instructions.
2. **Preview** executes the IR inside the app's runtime (Three.js + custom animation runtime).
3. **Export** emits the IR as a JSON payload into a standalone static site, together with a vendored vanilla-JS runtime that executes it.

**IR rules:**

- The IR is **versioned**. Exports record the IR version they were generated with; old exports keep rendering.
- Node graphs never execute directly. If a graph behaves in preview, it behaves identically on export — by construction, not by testing alone.
- The IR is the **only** thing that may differ between preview and export (host environment differences), never the logic.

## 6. How Systems Communicate

All communication flows through the **document model** or the **IR** — never direct cross-module mutation.

**Write path (user action):**

```
UI control → action → document model (mutation) → engine modules react → view updates
```

- UI modules never mutate engine state directly. They call document-model actions; the document is the state bus.
- The execution engine, 3D bindings, and animation engine read document state (via Zustand selectors) and write results back into the document's live values.

**Graph path (per frame):**

```
inputs module → execution engine (topological, dirty-flag) → effect/animation/object
outputs → written to document → R3F/preview renders
```

**Effect path:**

```
effect nodes → TSL shader graph → material (document) → 3D module renders
```

**Export path:**

```
document model + node graph → codegen (IR compiler) → IR + static bundle → export validation report
```

**Communication rules:**

1. **No direct cross-module mutation.** A module changes project data only by writing to the document model through defined actions.
2. **Reads are reactive.** Engine modules subscribe to document state; they never hold stale copies.
3. **Serialization boundaries are explicit.** Anything that crosses the document ↔ file boundary goes through the persistence module and the versioned schema.
4. **Preview and export share the IR path.** No module implements the user's logic a second time for export.
5. **Session state stays out of the document.** Selection, panel layout, viewport camera are UI session state; they never enter the document or the export.

## 7. Execution Flow

**Per frame (preview):**

```
inputs (mouse/scroll/time/…) → execution engine evaluates node graph
  → dirty-flag incremental evaluation (topological order, per-frame budget)
  → effects / transforms / materials / animation values → written to document
  → R3F viewport renders the document's scene
```

**Export rendering:** the export bundle executes the IR with the same semantics (same evaluation order, same custom-runtime animation evaluation, same effect math).

## 8. Key Design Decisions (and their rationale)

| Decision | Rationale |
|---|---|
| Tauri desktop app | Local filesystem access for asset import/export, small installers, low RAM. |
| @xyflow/react for node editor | Proven node editor; custom-building is the largest waste of effort. |
| Custom animation runtime direction (Path A) | The custom runtime direction was approved 2026-11-30; GSAP rejected (license). The detailed Animation Core architecture (adapters, bindings, sequencing/event model, and complete scope) remains proposed—not user-approved. Canonical record: TD-001/TD-002/TD-007. |
| TSL for shader/effect nodes | Node-graph shading compiling to GLSL/WGSL maps the product's visual-node philosophy onto shaders and stays exportable. |
| IR as the single compilation path | Guarantees preview ⇄ export parity (the core promise) and lets the export target evolve independently of the editor. |
| Zustand for state | Sufficient for document/graph state without Redux-scale boilerplate. |
| No React in exported sites | Exports stay small, dependency-light, and deployable on any static host. |
| WebGL2 baseline, WebGPU opt-in | Maximum compatibility now; TSL's dual GLSL/WGSL compilation keeps the WebGPU upgrade cheap. |
| Document model as the only state source | Makes "every control actually works" verifiable: every control writes to the document. |

## 9. Extension Rules

**Adding a node type:**

1. Define it in `docs/NODE_SYSTEM.md`'s catalog (node type, category, port types, params, semantics).
2. Implement it as: graph schema entry → execution-engine handler → IR lowering → preview binding. Export works automatically through the IR.
3. Add tests at each layer. No node ships without all four pieces.

**Adding an effect:**

1. Effect preset backed by nodes; parameters editable through the graph.
2. TSL/effect implementation wrapped behind the effect abstraction.
3. Performance budget verified before it ships.

**Adding a workspace/panel:**

1. Consume the document model; write changes back through it.
2. No control that bypasses the document.

**Changing any of:** document model schema, IR format, module boundaries, layering → **architecture change: requires user approval** with a written impact analysis.

## 10. Open Technical Decisions (Decision Log)

Decisions that are deferred, pending, or to be confirmed in their owning phase. **No decision here may be resolved silently during implementation — it is resolved in its owning phase, documented, and approved.**

| # | Decision | Status | Resolution plan | Phase 1 disposition |
|---|---|---|---|---|
| 1 | **Project file format** | Decided | Single versioned JSON document (document model), migrated on load. | Confirmed in Phase 1. |
| 2 | **IR versioning & migration** | Decided | IR is versioned; exports pin the IR version; incompatible changes are reported, never silently mis-exported. | Confirmed in Phase 1. |
| 3 | **WebGPU strategy** | Decided (Phase 1) | WebGL2 baseline; WebGPU opt-in in Phase 22. **Validated:** WebGPU is baseline-stable in major browsers since early 2026, but feature detection + WebGL2 fallback remain required. | Resolved by Phase 1 recommendation (deferred opt-in confirmed). |
| 4 | **Linux packaging** | Deferred | MVP targets Windows + macOS. Linux packaging is a Phase 25 decision. | Recommendation: keep deferred (validated WebKitGTK webview risk). Needs user confirmation. |
| 5 | **Preset/template storage format** | **Partly decided (2026-11-30, preset PR; needs user confirmation)** | Built-in presets and project templates are TypeScript modules in the app bundle (`src/presets/`). They write normal document data through the validated tool layer, so they need no separate file format or migration (`docs/PRESETS.md`). Still open: a stored, versioned format for user-saved presets and preset packs. | Remains open for Phase 23. |
| 6 | **Effect-presets catalog scope (Phase 16)** | Open | Phase 16 decides which of the 13 effects land first and in what order; Liquid ships last and only if it meets the performance bar. | Recommendation recorded: Displacement/Distortion/Noise/Glow/Blur/Wave → Morph/Flow Field → Liquid last. |
| 7 | **Export performance budget values** | Open | Exact numbers (page weight, load time, particle caps per quality preset) are set in Phase 22 and become test criteria. | Remains open for Phase 22. |
| 8 | **Animation interpolation defaults** | Open | Per-property default interpolation and easing are finalized in Phase 11/12 with the timeline and animation engine. | Remains open for Phase 11/12. |
| 9 | **Team collaboration / cloud / publishing** | Out of scope | Not part of the current vision. Only reconsidered if the user explicitly adds it. | Confirmed out of scope. |
| 10 | **Effect node additions beyond the catalog** | Governed | New node types follow the extension rules (§9); catalog changes are documented in `NODE_SYSTEM.md`. | Confirmed. |
| 11 | **Animation runtime (was "GSAP usage")** | **Decided — approved by user 2026-11-30** | GSAP 3.13+ is free incl. commercial use, but the official Standard "No Charge" GSAP License (gsap.com/community/standard-license/) **prohibits use in tools that let users build visual animations without code that compete with Webflow's visual animation building capabilities, without prior written consent** — which plausibly describes NODEWEB's in-tool animation system. GSAP **inside exported websites** is a permitted use. | **Resolved: Path A — custom animation runtime** (Web Animations API + rAF + scroll/pointer hooks), used by both editor preview and exports. GSAP excluded from the stack. Phase 11/12 build the runtime from scratch; MVP animation scope bounded accordingly (`PHASE1_RESEARCH_REPORT.md` §8). |

**If an implementation task encounters an undocumented decision, it stops and asks the user** rather than inventing one (`AGENTS.md` §3, SKILL guardrails).

## 11. Implementation map (as built, 2026-11-30)

The three layers are kept separate:

| Layer | Where | Notes |
|---|---|---|
| **Project document** | `src/core/document/` | Serializable, schema v2, migrations, validation (`docs/PROJECT_FORMAT.md`) |
| **Editor state** | `src/core/store/` | `documentStore` (document, undo/redo, save state), `sessionStore` (selection, workspace, docks), `editorStore` (tool, time, playback, breakpoint, view) |
| **Runtime** | `src/runtime/`, `src/engine/` | `SceneRuntime` (timeline + node graph → overrides), `SceneGraph` (document → Three.js, overrides, dispose), `Player` (page runtime), `editorRuntime` |

| Module | Path |
|---|---|
| Shell, docks, menus, dialogs | `src/shell/`, `src/ui/` |
| Workspaces | `src/workspaces/{dashboard,canvas,viewport,nodeeditor,timeline,assets,preview,export,assistant,chat,outline,properties}` |
| Scene ops | `src/core/scene/` |
| Animation | `src/core/animation/` |
| Assets | `src/core/assets/`, `src/runtime/assets/` |
| Website | `src/website/` |
| Node engine | `src/engine/` (on Node Lab, `docs/NODE_SYSTEM.md` §12) |
| Export | `src/export/`, `build-tools/runtimeBundle.ts` |
| AI | `src/ai/` (on AI Lab, `docs/AI_ASSISTANT.md`) |
| Agent tools, Chat, MCP server | `src/agent/` (store-free tools over the document; `src/agent/mcp/` is the Node-only MCP server bundled by `vite.mcp.config.ts`; `docs/MCP_AND_CHAT.md`) |
| Persistence | `src/core/persistence/` (Tauri `src-tauri/src/projects.rs` / IndexedDB) |
| Diagnostics (bug reports) | `src/diagnostics/` (session error log with redaction, global capture, error boundaries, report dialog; `docs/BUG_REPORTS.md`) |

**Deviation from §2 and §5 (recorded, not hidden).** There is no IR compiler or codegen yet. Export embeds the document as JSON and ships a runtime bundle that interprets it with the same code the editor uses. Parity therefore comes from shared code. A compiled IR remains a future option (`docs/EXPORT_SYSTEM.md` §10).

**Undo.** Every document change goes through `documentStore.updateDocument` (one step), or `beginEdit`/`previewEdit`/`commitEdit` for gestures (one step per drag). This covers templates and AI apply as well. A Chat reply is applied with `replaceDocument` (one step).
