# PROJECT_MASTER_PLAN.md — NODEWEB

**NodeWeb** — professional visual software for creating interactive, cinematic, 3D websites without writing code.

**Status (2026-11-30):** Phase 1 research/architecture is **approved and closed**. Phase 2 UI/UX design is **approved and closed**, and amended by the Phase 4.1 decisions. **Phase 3:** Milestone 3.1 (Application Foundation & Shell) was delivered. The 2026-11-30 audit found functional defects and verification claims that were not true (e.g. a Tauri `cargo build` that was never run). **Milestone 3.1R (Foundation Remediation)** fixed those defects and was merged (PR #3); its Rust/Tauri side still requires native Windows verification. **Phase 4:** Milestone 4.1 (Editor Workspace Architecture & UI Planning) is **approved**; implementation has **not started** and is blocked until the 3.1R Windows verification passes (gate D7). There is no "Phase 3.2".

**Document map:**

| File | Role |
|---|---|
| `AGENTS.md` | Binding global rules for the AI developer. |
| `skills/nodeweb-development/SKILL.md` | The operational development skill — read before every NODEWEB task. |
| `skills/INSTALLED_SKILLS.md` + `skills/SKILL_ROUTING.md` | Supplementary skills inventory, safety notes, and task-based loading guide (runtime auto-loading unverified). |
| `docs/ARCHITECTURE.md` | Complete technical architecture: modules, responsibilities, communication, IR, open decisions. |
| `docs/UI_UX_DESIGN.md` | Phase 2: complete interface design — design system, workspaces, panels, node editor, timeline, workflows, components. |
| `docs/ROADMAP.md` | 25-phase roadmap: subphases, dependencies, MVP scope, completion criteria. |
| `docs/NODE_SYSTEM.md` | Node architecture, categories, graph execution, validation, groups, presets. |
| `docs/EXPORT_SYSTEM.md` | Website export architecture and static deployment requirements. |
| `docs/RESEARCH_EVIDENCE.md` | Research evidence matrix: every major claim with source, evidence, confidence, limitation, decision (audit 2026-11-30). |
| `docs/TECHNICAL_DECISIONS.md` | Canonical technical decision log (TD-001…TD-014): problem, options, evidence, decision, status. Other docs reference it by decision ID. |

---

## 1. Project Vision

NodeWeb is a desktop application that lets 3D artists, motion designers, visual designers, animators, and creative professionals build fully interactive, cinematic, 3D-driven websites **without writing any code**. The entire experience is visual and node-based: users connect nodes with wires, and the software generates all HTML, CSS, JavaScript, shaders, and 3D logic in the background.

**Core promise:** what users see in the live preview is exactly what the exported website does when deployed.

**Non-negotiable principle:** users never write code. If a user needs to write code to achieve something, that is a NodeWeb gap — a bug in the product, not an acceptable workaround.

## 2. Product Goals

1. **Fully visual, fully node-based.** Users connect nodes with wires; no code is ever written by the user.
2. **One unified workflow for 3D websites.** Blender-style 3D, blueprint-style logic, geometry-node-style proceduralism, and Webflow/Framer-style website building combined into a single purpose-built workflow — not a copy of any existing tool.
3. **Real-time preview.** The complete website (3D + animation + interactions + effects) previews live in the app.
4. **Deployable export.** Export a complete, production-ready, static website that works on standard hosting (Hostinger, Netlify, Vercel, GitHub Pages).
5. **Performance by design.** The app and the exported site must respect GPU/CPU budgets, mobile devices, and asset optimization — performance is a requirement, not a phase-22 afterthought.
6. **Incremental, gated development.** Every phase ships a working result with tests and documentation. No placeholders, no fake UI, no phase skipping.

## 3. Core Features & Capabilities

### 3.1 3D Engine
- Import **GLB and GLTF** files (Blender exports), including Draco/KTX2-compressed assets.
- Create and arrange 3D scenes; place and transform objects.
- Create and control cameras; add and control lights.
- Control materials (PBR: base color, roughness, metalness, texture maps).
- Use **HDR environments** with tone mapping and exposure control.
- Preview animations and control the 3D scene visually.

### 3.2 Website Builder
Visual website construction from components:
- **Sections** and **containers** as the layout model.
- **Text, Images, Videos, Buttons, Navigation, Portfolio grids, Forms, Footer** components.
- **Responsive layouts** for desktop, tablet, and mobile with per-breakpoint editing.
- A website canvas where sections are arranged visually, with a section tree/outline.

### 3.3 Animation System
- **Full vision:** timeline with keyframes, per-property curves, easing, duration, delay, looping, sequencing, scroll/mouse-driven and click-triggered animation.
- **MVP animation scope (approved runtime direction, bounded scope):** keyframes, basic interpolation/easing presets, loop, timeline playback, scroll/mouse input; node support for Timeline, Keyframe, Loop, Easing, Animation Progress and relevant input/event nodes.
- **Deferred beyond MVP unless separately approved:** Delay/Sequence node authoring, advanced custom curves, advanced clip sequencing.
- Animation uses the approved custom runtime direction (WAAPI adapter + rAF scheduler + scroll/pointer hooks) shared by preview and export. The detailed Animation Core architecture remains PROPOSED under TD-002 and requires approval before Phase 11/12 implementation.

### 3.4 Effect System
- Ready-to-use **effect presets** that are also **editable through nodes**.
- Effects: **Particles, Ripple, Dissolve, Distortion, Displacement, Noise, Glow, Blur, Liquid, Wave, Trail, Morph, Flow Field**.
- Effects connect to inputs (mouse, scroll, click, time) and chain together (e.g. `Mouse Position → Distance → Ripple → Displacement → Particle Output`).
- Effects are implemented as TSL-based shader/effect node graphs, so they are real and exportable — never cosmetic.

### 3.5 Node System
- Visual node editor with typed connections; node categories: **Input, 3D, Animation, Effects, Logic, Output** (full catalog in `docs/NODE_SYSTEM.md`).
- A **node execution engine** with incremental (dirty-flag) per-frame evaluation.
- A **node graph data system** that is fully serializable, versioned, and validated (typed ports, no cycles, no dangling required inputs).
- Node groups for organization; presets for effects and graphs.

### 3.6 Website Export
- Export a complete **static website**: HTML, CSS, JavaScript, 3D assets, textures, animations, and interaction logic.
- Optimized assets (Draco geometry compression, KTX2 textures), lazy loading, loading screen, quality presets.
- Export generated from the **same IR the preview runs** — guaranteeing preview ⇄ export parity.
- Exported output deploys to standard static hosting with no build step (details in `docs/EXPORT_SYSTEM.md`).

### 3.7 Performance
- GPU/CPU budgets per frame in the execution engine; particle budgets.
- Asset optimization pipeline in export (compression, texture formats, lazy loading).
- Quality presets (low/medium/high) in the app and the export.
- WebGL2 baseline with feature detection; WebGPU as an opt-in enhancement later.

## 4. Workspaces

| # | Workspace | Purpose |
|---|---|---|
| 1 | **Project Dashboard** | Create, open, manage projects; templates; project list. |
| 2 | **Website Canvas** | Arrange website sections and components visually. |
| 3 | **3D Viewport** | Scene, objects, transforms, cameras, lights, materials, environment. |
| 4 | **Node Editor** | Build node graphs: connections, parameters, validation. |
| 5 | **Animation Timeline** | Keyframes, curves, playback, sequencing. |
| 6 | **Asset Browser** | Import and manage GLB/GLTF, textures, media. |
| 7 | **Properties Panel** | Edit the selected object/node/section/component. |
| 8 | **Preview Mode** | Real-time full-site preview (the IR runtime). |
| 9 | **Website Export System** | Export configuration, validation report, output. |

> **Phase 4.1 (approved 2026-11-30):** these nine workspaces remain the product's functional areas, but in the UI they are arranged as one **Editor** screen (Canvas and 3D as viewport modes; Node Editor, Timeline, Assets and Validation as panels; Properties as the Inspector; Hierarchy panel added), plus the Home (Dashboard), Preview and Export screens. Five workspace presets arrange the panels. See `docs/PHASE4_EDITOR_WORKSPACE_ARCHITECTURE.md` and `docs/UI_UX_DESIGN.md` §4.0.

## 5. Target Users

3D artists, motion designers, visual designers, animators, and creative professionals who want advanced interactive websites without becoming developers.

## 6. Core Workflow (must all be supported)

1. Create a website project.
2. Design website sections visually.
3. Import 3D assets from Blender.
4. Create and arrange 3D scenes.
5. Animate objects and cameras.
6. Connect nodes to create interactions.
7. Create effects using visual nodes.
8. Connect effects to mouse, scroll, click, time and other inputs.
9. Preview the complete website in real time.
10. Export a complete, deployable website.

## 7. Inspiration & Differentiation

Blender (3D workspace, animation, nodes), Unreal Engine Blueprints (visual logic), Blender Geometry Nodes (procedural workflows), Spline (interactive web 3D), Framer (visual website building), Webflow (layout/responsive), Houdini (procedural VFX).

**We do not copy their interfaces.** NodeWeb is a unified workflow specifically for website creation.

## 8. Technology Stack (confirmed)

| Area | Technology | Why it is necessary |
|---|---|---|
| Language | **TypeScript** | The product is a code-generation tool; graph, document model, and generated code must be strongly typed. |
| UI | **React + Tailwind CSS** | Declarative UI for the workspace/panel/node system; Tailwind keeps a large dark-themed tool UI consistent. |
| Desktop shell | **Tauri 2.13.x** (Rust core) | Desktop-first distribution, small installers, low RAM, filesystem access for asset import/export via capability-based permissions. |
| Build / packages | **Vite + pnpm** | Fast builds for a large React SPA; strict dependency isolation. |
| 3D engine | **Three.js (r184+, TSL stable)** | Standard web 3D engine; GLB/GLTF, PBR, HDR; TSL is a node-graph shading language compiling to GLSL (WebGL) and WGSL (WebGPU) — the basis of the effect-node system. |
| 3D in React | **React Three Fiber + Drei** | Declarative 3D bound to React state; essentials (controls, environment, loaders) from Drei. |
| Node editor | **@xyflow/react (v13)** | Proven node editor: custom nodes, typed ports, edges, panels, history. |
| Animation | **Custom animation runtime** (Web Animations API + rAF + scroll/pointer hooks) | **Approved 2026-11-30 (Decision 1, Path A).** One runtime for preview and export preserves parity. GSAP excluded from the stack (license restriction verified in `docs/PHASE1_RESEARCH_REPORT.md` §2). |
| State | **Zustand** | Lightweight document/graph state without boilerplate. |
| Compiler core | **Custom IR + codegen engine (TypeScript)** | Node graphs compile to an Intermediate Representation (IR); the IR drives both preview and static export. Built in-project, not a library. |
| Testing | **Vitest + Testing Library + Playwright** | Unit tests for graph/codegen, component tests, E2E for the full workflow. |
| Asset optimization | **Draco, KTX2, glTF-Transform** | Geometry/texture compression for export. |

**Deliberately excluded:** React in exported output (exports are vanilla JS + Three.js + the project animation runtime only), server frameworks for the app (it is a desktop SPA), WebGPU-first (deferred — WebGL2 baseline, WebGPU opt-in later via TSL), cloud/proprietary dependencies (offline-capable, self-contained exports).

**Version pins validated in Phase 1 and re-verified in the 2026-11-30 audit** (see `docs/PHASE1_RESEARCH_REPORT.md` §2–3 and `docs/RESEARCH_EVIDENCE.md` G1–G4): React 19.3.x · R3F 9.x · Drei 10.x · Tauri 2.13.x · @xyflow/react 13.x · three.js r184+ (r187 current) · Zustand 5.x · Vitest 5 · Vite 8.x · pnpm 10.x. **GSAP is excluded** (Decision 1, approved 2026-11-30 — Path A: custom animation runtime). Its license restricts in-tool use in no-code visual animation tools competing with Webflow; the canonical decision record is `docs/TECHNICAL_DECISIONS.md` TD-001/TD-007.

## 9. Architecture Summary

Full detail: `docs/ARCHITECTURE.md`.

- **Document model** — the single source of truth: project → website sections → 3D scene → objects → materials → animations → effects → node graph. All state flows through it.
- **IR (Intermediate Representation)** — node graphs are compiled into a typed, dependency-ordered IR. **Preview and export run the same IR** — this is the guarantee that preview ⇄ export never diverge.
- **Layered modules** — UI layer → workspace modules → engine layer (graph/execution/animation/3D/effects) → document model → IR/codegen. No layer bypasses the document model.
- **Open technical decisions** are logged in `docs/ARCHITECTURE.md` §10 and resolved in their owning phases.

## 10. Node System Summary

Full detail: `docs/NODE_SYSTEM.md`.

Categories: **Input** (Mouse Position, Mouse Hover, Mouse Click, Scroll Position, Scroll Progress, Time, Keyboard, Touch, Viewport Size) · **3D** (Model, Object, Camera, Light, Transform, Material, Environment, Group) · **Animation** (MVP: Timeline, Keyframe, Loop, Easing, Animation Progress; deferred: Delay, Sequence) · **Effects** (Particles, Ripple, Dissolve, Distortion, Displacement, Noise, Glow, Blur, Liquid, Wave, Trail, Morph, Flow Field) · **Logic** (Switch, Compare, AND, OR, NOT, Blend, Random, Clamp, Trigger) · **Output** (3D Object, Material, Camera, Particle System, Animation, Website Section, Visual Effect).

Reference flows:
- `Mouse Position → Distance → Ripple → Displacement → Particle Output`
- `Scroll Progress → Timeline → Camera Movement + Object Rotation + Particle Dissolve`

## 11. Export System Summary

Full detail: `docs/EXPORT_SYSTEM.md`.

First export target: a **static website** (HTML + CSS + JavaScript + 3D assets + textures + animations + interaction logic, optimized). Export compiles the IR into a standalone vanilla-JS runtime bundle; assets are compressed (Draco/KTX2); 3D and media are lazy-loaded; a loading screen covers initial load. Exported output must deploy to Hostinger, Netlify, Vercel, and GitHub Pages with no build step.

## 12. Development Roadmap (25 Phases)

Full detail (subphases, dependencies, completion criteria): `docs/ROADMAP.md`.

| Phase | Name | Gate deliverable |
|---|---|---|
| 1 | Project research and architecture | Architecture doc, IR spec, document model schema |
| 2 | Complete UI/UX design | Wireframes, flows, design system |
| 3 | Application foundation | Runnable Tauri app, document model, project persistence — Milestone 3.1 delivered; **Milestone 3.1R merged (PR #3) — native Windows verification pending** |
| 4 | Workspace and panel system | Single Editor workspace: docking panels, presets, layout persistence, hierarchy, inspector, shared selection, document model v2 — **Milestone 4.1 architecture APPROVED (2026-11-30); implementation blocked by gate D7** |
| 5 | Node editor | Working visual node editor on @xyflow/react |
| 6 | Node graph data system | Typed serializable graph model + validation |
| 7 | Node execution engine | Per-frame incremental graph evaluation + tests |
| 8 | 3D viewport | R3F viewport, transforms, selection binding |
| 9 | Asset importing and management | GLB/GLTF import pipeline, asset browser |
| 10 | Object and camera controls | Scene authoring: objects, cameras, lights, materials, HDR |
| 11 | Animation timeline | Timeline UI, keyframes, curves |
| 12 | Animation engine | Custom animation runtime (WAAPI + rAF) + animation nodes (scroll/mouse-driven) |
| 13 | Interaction input system | All input nodes working in preview |
| 14 | Basic effect nodes | Particles, Ripple, Dissolve framework + nodes |
| 15 | Particle engine | GPU instanced particle system + nodes |
| 16 | Shader and distortion system | TSL shader nodes; full 13-effect library |
| 17 | Website builder | Sections + all listed components, visual |
| 18 | Responsive design system | Desktop/tablet/mobile breakpoints |
| 19 | Integration of website, nodes, animation and 3D | Unified document; example flows end-to-end |
| 20 | Live website preview | IR-runtime preview matching export |
| 21 | Website export engine | Static export verified deployable |
| 22 | Performance optimization | Budgets met; quality presets; WebGPU opt-in |
| 23 | Presets and templates | Template + preset library |
| 24 | Testing and debugging | Full E2E + parity suites green |
| 25 | Final production release | Released installers, verified RC |

## 13. MVP Definition

The MVP is a **working vertical slice**: one user can go from a blank project to a deployed interactive 3D website without writing code, using the core node categories.

**MVP acceptance test:** create a project → place a Blender GLB → connect Mouse Position and Scroll Progress to nodes → drive camera movement, object rotation, and a particle dissolve → build a multi-section page around the 3D scene → preview in real time → export → deploy to a static host → the deployed site works.

**MVP scope:** Phases 1–21 trimmed to essentials (core node editor, execution engine, 3D viewport, GLB/GLTF import, timeline + custom animation runtime, 5 core inputs, Particles/Ripple/Dissolve/Displacement effects, website builder with the listed components, desktop+mobile responsive, live preview, static export).

**Deferred from MVP:** Liquid/Morph/Flow Field and the full distortion set; WebGPU primary target; Keyboard/Touch/Mouse Hover inputs; tablet breakpoint system; templates/presets library; collaboration/cloud; Linux packaging.

## 14. Phase-Gate Process (Binding)

A phase is complete only when **all six** are true:

1. **Goal met** — the phase's exit criteria are demonstrably satisfied.
2. **Working result** — the feature functions in the running app (no mockups presented as features).
3. **Tests** — the phase's tests pass and are committed.
4. **Documentation** — architecture/usage notes are written and current.
5. **No placeholders** — every UI control is bound to the document model and actually works.
6. **Approval** — the user approves completion before the next phase starts.

No phase is started or skipped without this gate. **Never move to a new phase without the user's approval.**

> **Waiver (user decision, 2026-11-30):** for the *NODEWEB Full Application Implementation* mission the user waived gate D7 and the per-phase approval in item 6 above, and authorised implementation in roadmap order on branch `arena/73d2adff-webnode`. Items 1–5 still apply to every feature, nothing is merged to `main` without approval, and native Windows/Tauri verification remains outstanding. See `AGENTS.md` §10 and `docs/IMPLEMENTATION_PROGRESS.md`.

## 15. Testing Strategy

- **Unit (Vitest):** graph engine (evaluation, dirty-flagging, type rules), serialization round-trips, document model, IR/codegen lowering. The compiler core is the highest-value test target in the project.
- **Component (Testing Library):** panel, node editor, timeline, properties interactions.
- **E2E (Playwright):** the full 10-step core workflow against the running app.
- **Export parity suite:** exported sites opened in real browsers, compared against preview behavior for canonical graphs (guards the project's core promise).
- **Asset test corpus:** fixed Blender-exported GLB/GLTF files (simple → complex) for import and export verification.
- **Performance harness:** per-phase budgets (execution, particles, export size).

**Rule:** no feature is claimed to work unless it has been tested in the running software.

## 16. Approval Process

Before implementation begins, the user approves the technology stack, MVP scope, phase-gate process, and desktop-first (Tauri) direction. **Phase 1 is approved and closed; Phase 2 design is approved and closed; Phase 3 is authorized. Milestones 3.1 and 3.1R are implemented (3.1R merged); Phase 4.1 planning is approved; Phase 4 implementation begins only after the 3.1R Windows native verification passes and the user authorizes Milestone 4.2.**

**Update 2026-11-30:** the user authorised the *NODEWEB Full Application Implementation* mission with D7 and per-phase gates waived (see §14 note). The 3.1R native verification is still owed and must be done before any release.
