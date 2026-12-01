# ROADMAP.md — NodeWeb 25-Phase Roadmap

Phases are gated: a phase is complete only when goal · working result · tests · documentation · no placeholders · **user approval** are all satisfied (`AGENTS.md` §4, `PROJECT_MASTER_PLAN.md` §14). **Never work ahead of the currently approved phase. Never move to a new phase without the user's approval.**

**Current status (2026-11-30):** Phase 1 — **APPROVED / CLOSED**. Phase 2 — **APPROVED / CLOSED** (amended in Phase 4.1 — `UI_UX_DESIGN.md` §4.0). Phase 3 — Milestone 3.1 delivered; **Milestone 3.1R merged (PR #3) — awaiting the user's native Windows verification (gate D7)**. Phase 4 — **Milestone 4.1 (architecture & UI planning) APPROVED; implementation NOT STARTED and blocked by gate D7.** (There is no "Phase 3.2"; earlier references meant Phase 4.) See `AGENTS.md` §10.

Effort estimates are single-developer planning guides (S ≈ 1–2 wk, M ≈ 2–4 wk, L ≈ 4–8 wk). The phase gate is the real schedule control.

## MVP Scope (summary)

The MVP is a working vertical slice: Phases 1–21 trimmed to essentials. Full definition: `PROJECT_MASTER_PLAN.md` §13.

**In MVP:** app shell + document model, full node editor, typed graph system, execution engine, 3D viewport, GLB/GLTF import, camera/light/material/HDR authoring, timeline + custom animation runtime, 5 core inputs (Mouse Position, Mouse Click, Scroll Progress, Time, Viewport Size), Particles/Ripple/Dissolve/Displacement effects, website builder with the listed components, desktop+mobile responsive, live IR preview, static export verified deployable.

**MVP acceptance test:** create a project → place a Blender GLB → connect Mouse Position and Scroll Progress to nodes → drive camera movement, object rotation, and a particle dissolve → build a multi-section page → preview in real time → export → deploy to a static host → the deployed site works.

**Deferred from MVP:** Liquid/Morph/Flow Field and the full distortion set; WebGPU as a primary target; Keyboard/Touch/Mouse Hover inputs; tablet breakpoint system; templates/presets library; collaboration/cloud; Linux packaging.

## Stage A — Foundation

### Phase 1 — Project research and architecture
- **Goal:** Lock the architecture and IR design before application code.
- **Subphases:** finalize document model schema; design the IR and its versioning; define module boundaries and dependency rules; architecture review against risks; resolve open decisions from `ARCHITECTURE.md` §10 that belong to Phase 1.
- **Deliverables:** architecture document, IR specification, document model schema, module map, decision log.
- **Exit criteria:** all artifacts documented and approved. No application code.
- **Depends on:** nothing. **Effort:** S.

### Phase 2 — Complete UI/UX design
- **Goal:** Complete, reviewable UI/UX for the full workspace.
- **Subphases:** workspace layouts and docking/split-view presets; interaction specs (panels, shortcuts, focus); visual design system (dark theme, tokens, components); website layout/responsive controls; node editor interaction details; timeline specification; asset browser and typed properties; user flows for the core workflow.
- **Deliverables:** `docs/UI_UX_DESIGN.md` — design system, navigation, docking and layout presets, workspace wireframes, node editor/timeline/canvas specifications, responsive layout controls, typed properties, asset browser, interaction patterns, shortcuts, workflows, UI states, component inventory.
- **Exit criteria:** design approved; each workspace has layout + interaction specs; docking presets, responsive canvas behavior, graph interactions, timeline controls, and properties/asset details are specified; shortcut conflicts are absent.
- **Depends on:** Phase 1. **Effort:** M.

### Phase 3 — Application foundation
- **Goal:** Runnable skeleton of the whole shell.
- **Subphases:** scaffold Tauri 2.13 + React + TS + Vite + pnpm; CI build matrix (Windows/macOS); workspace shell (sidebar, toolbar, docking/tabs, navigation between the 9 workspaces — as real hosts for later content); document model + Zustand stores as single state source; project create/open/save via Tauri filesystem commands; app settings.
- **Status (Milestone 3.1, 2026-11-30):** stack scaffolded and pinned; workspace shell (top toolbar, left tool rail, workspace area, right dock, bottom dock, status bar); navigation between the 8 workspaces; document model v1 + Zustand stores; dashboard; empty-state workspaces; settings. Its completion report overstated verification (no `cargo build` was run; fs-plugin persistence could not work) — corrected by the audit and 3.1R.
- **Status (Milestone 3.1R, 2026-11-30 — merged in PR #3, pending native Windows verification):** dialog/token sizing fix; desktop persistence rewritten as NODEWEB Rust commands (no fs plugin, authorized-path set, atomic writes, recent-projects index — TD-018); real File menu (New/Open/Save/Save As/Close) with unsaved-changes protection (in-app and window close); working Density (persisted, app-wide); context-scoped shortcuts that never hijack text input; bottom dock shows the real Validation panel (fake tabs removed); history holds document state only and Save As keeps it consistent; structural document validation; cached IndexedDB connection with error handling; CSP enabled; accurate dashboard labels/counts. Verification: typecheck, lint, Vitest 175/175, build, Playwright E2E 14/14. **Not verified in the sandbox: Rust/Tauri build and tests** (Windows steps in `docs/PHASE3_MILESTONE_31R_REMEDIATION_REPORT.md`). CI build matrix and packaging remain for later milestones.
- **Exit criteria:** projects create, save, reopen with data intact — **met in the browser target (E2E)**; desktop target pending native verification. State flows through the document model only — **met**.
- **Depends on:** Phases 1, 2. **Effort:** M.

### Phase 4 — Workspace and panel system
- **Goal:** Full panel system, real and wired: one professional Editor workspace (approved Phase 4.1 architecture — `docs/PHASE4_EDITOR_WORKSPACE_ARCHITECTURE.md`; TD-019 – TD-022).
- **Entry gate D7 (mandatory):** the Milestone 3.1R native Windows verification (`docs/PHASE3_MILESTONE_31R_REMEDIATION_REPORT.md` §3) is completed by the user and passes, before any Phase 4 implementation.
- **Milestones:**
  - **4.1 — Architecture & UI planning:** **APPROVED 2026-11-30** (D1 – D7).
  - **4.2 — Foundations (no visual change):** command registry; shortcuts and File menu moved onto it; Edit / View / Workspace menus (real commands only); `sessionStore` split into session / selection / layout stores; screen switch (Home / Editor / Preview / Export).
  - **4.3 — Layout engine:** pure layout model; Splitter, PanelStack, PanelFrame; keep-alive panel slots; panel registry; General preset; resize and collapse.
  - **4.4 — Presets & persistence:** the 5 presets (General, Scene Design, Animation, Node Workflow, Website Design); save / reset / custom presets; per-project and default layout storage; View-menu visibility.
  - **4.5 — Docking:** tab drag onto a 5-zone overlay; maximize/restore.
  - **4.6 — Document model v2 (HIGH RISK, TD-016):** pages, names, section ↔ scene links, unified cameras/lights, object lock. **Separate entry gate:** the migration test plan is approved first. Requires full migration tests, backward compatibility and recovery (backups, never modify on open).
  - **4.7 — Selection & Hierarchy:** multi-select; ARIA tree with expand/collapse, visibility, lock, rename, context menu and drag reorder (undoable).
  - **4.8 — Inspector framework:** section registry and field components; real sections for existing data.
  - **4.9 — Tool strip & viewport host:** working tools only; mode switcher showing implemented modes only.
- **Exit criteria:** panels dock/undock/resize; layouts persist and reset; selection is shared consistently; v1 projects migrate with no data loss; **no controls that do nothing**.
- **Depends on:** Phase 3 (incl. gate D7). **Effort:** M–L.

## Stage B — Engine Core

### Phase 5 — Node editor
- **Goal:** Working visual node editor.
- **Subphases:** custom node types with typed ports and category colors; typed edges with validation; interactions (add/delete/move/duplicate, pan/zoom, minimap, selection, context menu); node palette by the 6 categories; undo/redo; node groups (visual containers).
- **Exit criteria:** nodes/edges create, connect with type checking, edit, undo; groups work; editor usable for building graphs.
- **Depends on:** Phases 3, 4. **Effort:** M.

### Phase 6 — Node graph data system
- **Goal:** Serializable, typed graph data model.
- **Subphases:** graph schema (nodes, edges, groups); port type system with conversion rules; serialization + versioned schema + migrations; persistence inside the project document; validation (dangling edges, cycles, type mismatches with user-visible errors).
- **Exit criteria:** graphs round-trip losslessly through save/reopen; invalid graphs rejected with clear errors.
- **Depends on:** Phase 5. **Effort:** M.

### Phase 7 — Node execution engine
- **Goal:** Real per-frame graph evaluation.
- **Subphases:** topological evaluation with dirty-flag incremental recomputation; per-frame budget and deferred evaluation; execution context (frame time, viewport, inputs); outputs bound through the IR path; execution engine unit tests.
- **Exit criteria:** a graph like `Time → Transform` drives an object each frame; tests prove correctness and dirty-flagging; 50–100 node graphs stay responsive.
- **Depends on:** Phase 6. **Effort:** L.

### Phase 8 — 3D viewport
- **Goal:** Real 3D viewport bound to the document.
- **Subphases:** R3F scene (renderer, camera rig, environment, grid/helpers); scene model bound to document; viewport selection ↔ document ↔ properties; orbit/pan/zoom, frame-selected, gizmo transforms writing to the document; persistent camera views.
- **Exit criteria:** objects add, select, transform in viewport; changes persist in the project file.
- **Depends on:** Phases 3, 4, 6. **Effort:** L.

## Stage C — Node System & Creation Tools

### Phase 9 — Asset importing and management
- **Goal:** Import GLB/GLTF from Blender.
- **Subphases:** asset browser (import dialog, file picker, library, thumbnails, metadata); GLTFLoader + Draco + KTX2 pipeline; drag-into-viewport placement; test corpus of Blender-exported files (simple → complex).
- **Exit criteria:** a range of Blender exports imports and renders; failure modes produce clear messages.
- **Depends on:** Phase 8. **Effort:** M.

### Phase 10 — Object and camera controls
- **Goal:** Full 3D scene authoring.
- **Subphases:** object tools (primitives, duplicate, parent/group, visibility); camera tools (add/edit, animation setup, active switch, framing); lights (types, intensity, shadows); PBR materials; HDR environments (presets/import, tone mapping, exposure).
- **Exit criteria:** a scene with objects, cameras, lights, materials, HDR renders correctly in preview.
- **Depends on:** Phases 8, 9. **Effort:** L.

### Phase 11 — Animation timeline
- **Goal:** Real timeline UI.
- **Subphases:** target/property tracks, track grouping, keyframes, playhead, ruler, FPS/time display, duration, snapping and zoom; keyframe editing and interpolation; easing presets; playback (scrub, play/pause, loop) driving preview; supported target binding. Advanced custom curves and clip authoring are deferred unless separately approved.
- **Decision 1 note (resolved 2026-11-30):** the timeline UI is runtime-agnostic; the animation runtime is the **approved custom animation runtime (Path A)** — GSAP excluded. The Animation Core architecture (TD-002) is proposed in `docs/TECHNICAL_DECISIONS.md` and should be confirmed before Phase 11/12 implementation.
- **Exit criteria:** keyframe → scrub → playback works in the viewport.
- **Depends on:** Phase 10, **Decision 1**. **Effort:** M.

### Phase 12 — Animation engine
- **Goal:** Custom animation runtime (Decision 1, Path A, approved 2026-11-30) shared by preview and export.
- **Subphases:** approved MVP animation data model (keyframes, property values, timing, basic easing, loop); custom runtime implementation (WAAPI adapter + rAF scheduler + scroll/pointer hooks); supported Timeline/Keyframe/Loop/Easing/Animation Progress nodes; scroll-driven + mouse-driven hooks into the input system. Delay nodes, sequence authoring, advanced custom curves, and clip editing are deferred; see TD-001/TD-002 and the scope notes in `PROJECT_MASTER_PLAN.md`.
- **Exit criteria:** `Scroll Progress → Timeline → Camera Movement + Object Rotation + Particle Dissolve` works in preview.
- **Depends on:** Phases 7, 11, 13. **Effort:** L (custom runtime — see `PHASE1_RESEARCH_REPORT.md` §6, Risk 11).

### Phase 13 — Interaction input system
- **Goal:** Real input nodes.
- **Subphases:** input-capture infrastructure on the preview surface; implement the input nodes with correct value types (core 5 first: Mouse Position, Mouse Click, Scroll Progress, Time, Viewport Size; then Mouse Hover, Keyboard, Touch); input → graph → effect/animation wiring tests.
- **Exit criteria:** `Mouse Position → Transform` visibly moves objects; scroll/click/time nodes demonstrably work.
- **Depends on:** Phase 7. **Effort:** M.

### Phase 14 — Basic effect nodes
- **Goal:** First real effects as node-backed presets.
- **Subphases:** effect framework (presets with node-editable parameters); implement **Particles, Ripple, Dissolve** fully; chained-effect connection tests.
- **Exit criteria:** `Mouse Position → Distance → Ripple → Displacement → Particle Output` runs correctly in preview.
- **Depends on:** Phases 7, 13. **Effort:** M.

### Phase 15 — Particle engine
- **Goal:** Real particle system behind the Particles effect and Particle System output.
- **Subphases:** particle data model (emission, lifetime, velocity, size, texture, budgets); GPU instanced rendering; Particle Output + parameter nodes; performance budget tests.
- **Exit criteria:** particles respond to graph parameters; frame budget maintained at target counts.
- **Depends on:** Phase 14. **Effort:** L.

### Phase 16 — Shader and distortion system
- **Goal:** TSL-based shader/effect node library — the deepest technical phase.
- **Subphases:** visual shader-node framework lowering to TSL; implement Displacement, Distortion, Noise, Glow, Blur, Wave; material-output integration; Morph + Flow Field; Liquid last (only if it meets the performance bar). Resolve the preset catalog scope (`ARCHITECTURE.md` §10, decision #6).
- **Exit criteria:** **every** effect in the category list exists, is node-editable, and demonstrably renders — no preset that doesn't actually work.
- **Depends on:** Phases 14, 15. **Effort:** L.

## Stage D — Creation Tools & Integration

### Phase 17 — Website builder
- **Goal:** Visual website section creation.
- **Subphases:** website canvas + section/container model in the document; components: Text, Images, Videos, Buttons, Navigation, Portfolio grids, Forms, Footer; per-component properties; section tree + outline view.
- **Exit criteria:** a multi-section page (nav, hero, portfolio grid, form, footer) built entirely visually.
- **Depends on:** Phases 3, 4, 6. **Effort:** L.

### Phase 18 — Responsive design system
- **Goal:** Desktop/tablet/mobile responsive layouts.
- **Subphases:** breakpoint model in the document; per-breakpoint editing; responsive component behaviors; preview toggle; responsive export generation.
- **Exit criteria:** a desktop-authored page reflows correctly for tablet/mobile with user-controlled overrides.
- **Depends on:** Phase 17. **Effort:** M.

### Phase 19 — Integration of website, nodes, animation and 3D
- **Goal:** One unified system.
- **Subphases:** Website Section Output node (bind 3D/effects to a section); scroll/mouse inputs drive 3D inside sections; page scroll drives camera/scene animation; unified single-document propagation; integration tests for both brief example flows.
- **Exit criteria:** both example flows work end-to-end; integration tests pass.
- **Depends on:** Phases 12, 13, 16, 17, 18. **Effort:** L.

### Phase 20 — Live website preview
- **Goal:** Real-time full-site preview via the IR runtime.
- **Subphases:** preview runtime = the IR runtime (same code path as export); full-page synchronized preview; quality controls + device-size emulation; preview regression tests against export.
- **Exit criteria:** preview matches exported output on the parity suite; full-site real-time preview works.
- **Depends on:** Phase 19. **Effort:** M.

## Stage E — Production

### Phase 21 — Website export engine
- **Goal:** Complete static export (first export target).
- **Subphases:** export compiler (IR → HTML/CSS/JS + vendored Three.js + custom animation runtime + IR JSON payload); asset pipeline (copy, Draco/KTX2 compression, manifest); lazy loading + loading screen; export dialog with validation report.
- **Exit criteria:** exported site behaves identically to preview; **deployed successfully** on a real host (Hostinger/Netlify/Vercel/GitHub Pages).
- **Depends on:** Phases 18, 20. **Effort:** L.

### Phase 22 — Performance optimization
- **Goal:** Meet performance budgets across devices.
- **Subphases:** set and enforce export budgets (size, textures, geometry, particles) — resolves `ARCHITECTURE.md` §10 decision #7; quality presets (low/medium/high) in app and export; WebGL compatibility fallbacks; WebGPU opt-in where available (resolves decision #3); performance harness + documentation.
- **Exit criteria:** budgets met on reference hardware (including mid-range mobile); presets demonstrably change workload.
- **Depends on:** Phase 21. **Effort:** M.

### Phase 23 — Presets and templates
- **Goal:** Ready-made starting points.
- **Subphases:** project templates (landing, portfolio, product showcase); effect preset library (curated real node graphs); template/preset browser. Resolve preset storage format (`ARCHITECTURE.md` §10, decision #5).
- **Exit criteria:** templates create full working projects; presets apply as real graphs.
- **Depends on:** Phase 21. **Effort:** M.
- **Status (2026-11-30):** first slice built. It has a Presets rail with drag-and-drop: 14 website sections onto the Canvas, 8 3D presets into the viewport, and 5 interaction graphs onto objects or the node graph. It also has one project template, the 10-page *NOVA Orb* product-launch demo with bundled images. Built-in presets are stored as TypeScript modules (decision #5, see `docs/PRESETS.md`). Still open: the landing/portfolio templates, the effect preset library (it waits for the Phase 16 effects) and user-saved presets.

### Phase 24 — Testing and debugging
- **Goal:** Comprehensive quality assurance pass.
- **Subphases:** full unit/integration coverage for graph engine, codegen, document model; E2E suite (create → design → nodes → 3D → animate → preview → export); export parity regression across browsers; real-device matrix; bug-fix pass.
- **Exit criteria:** E2E and parity suites green; bugs at documented acceptable levels.
- **Depends on:** Phases 21–23. **Effort:** M.

### Phase 25 — Final production release
- **Goal:** Ship the product.
- **Subphases:** hardening (error handling, empty/invalid states, docs polish); installer builds + release notes + user documentation (resolve Linux packaging decision, `ARCHITECTURE.md` §10 #4); RC verification (install → create → export → deploy).
- **Exit criteria:** RC passes full E2E + parity suites; installers published and verified.
- **Depends on:** Phase 24. **Effort:** M.

## Dependencies Between Phases

Per-phase dependencies are listed under each phase. Summary:

```
Phase 1 (architecture)
 └─ Phase 2 (UI/UX)
     └─ Phase 3 (app foundation) ─────────────┐
         └─ Phase 4 (panels) ── Phase 5 (node editor) ── Phase 6 (graph data)
                 │                                              │
                 │                                     Phase 7 (execution engine) ──┬── Phase 13 (inputs) ── Phase 14 (basic effects) ── Phase 15 (particles) ── Phase 16 (shaders/effects)
                 │                                          │                       │
                 │                               Phase 8 (3D viewport) ── Phase 9 (asset import) ── Phase 10 (objects/camera/lights) ── Phase 11 (timeline) ── Phase 12 (animation engine)
                 │                                          │                                                                                │
     Phase 17 (website builder) ─ Phase 18 (responsive) ───┴──────────────────────────────────────────────────────────────────────────────┘
                                                            │
                                   Phase 19 (integration) ── Phase 20 (live preview) ── Phase 21 (export engine)
                                                                             │
                                      Phase 22 (performance) ── Phase 23 (presets/templates) ── Phase 24 (testing) ── Phase 25 (release)
```

**Critical path:** Phase 1 → 3 → 4 → 5 → 6 → 7 → 8 → 10 → 12 → 19 → 20 → 21 → 24 → 25. Everything else branches off this spine.
