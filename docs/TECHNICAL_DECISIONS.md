# TECHNICAL_DECISIONS.md — NodeWeb Canonical Technical Decision Log

**Purpose:** ONE canonical location for every major technical decision. Other documentation references these decisions by ID rather than inventing different versions.
**Companion:** `RESEARCH_EVIDENCE.md` holds the evidence (claims, sources, confidence) behind each decision.
**Status values:** USER-APPROVED (explicit user approval recorded) · BASELINE (research-backed implementation direction accepted for planning; final exact versions/configuration may be pinned in its owning phase) · PROPOSED (recommendation, not approved; requires explicit approval before implementation) · REJECTED (considered and rejected — historical record) · DEFERRED (postponed to a phase). Do not treat PROPOSED or BASELINE as permission to change architecture; follow `AGENTS.md` approval gates.
**Last audit:** 2026-11-30.

## How to use this file

- Implementation or documentation work must reference the decision ID (e.g., "per TD-001").
- If a new architectural decision is needed, add it here first, then reference it from the docs.
- Rejected decisions stay here (marked REJECTED) so history is not lost.

---

## TD-001 — Animation runtime: custom engine instead of GSAP

- **Problem:** NODEWEB needs a full animation system (DOM, 3D, camera, materials, particles, shader uniforms, effects, scroll/mouse-driven, timeline/keyframes/easing/loops/sequences). GSAP was the original candidate.
- **Options investigated:** (A) GSAP as the animation engine; (B) custom animation runtime on Web Animations API + requestAnimationFrame + scroll/pointer hooks.
- **Evidence:** `RESEARCH_EVIDENCE.md` B1–B5. Official Standard "No Charge" GSAP License (gsap.com/community/standard-license/, opened and quoted) prohibits use "in tools that allow users to build visual animations without code that… competes with Webflow's visual animation building capabilities" without prior written consent — which describes NODEWEB's in-tool animation system. GSAP inside exported websites is a permitted use.
- **Pros/cons:**
  - *GSAP:* mature, deep feature set; **but** legally restricted for in-tool use without written consent; proprietary license Webflow may amend; parity would depend on a restricted library.
  - *Custom runtime:* zero license risk; full control; same runtime in editor and export preserves parity; **but** significant Phase 11/12 build effort (timeline, keyframes, easing, scroll/mouse hooks, sequencing).
- **Decision:** **Path A — custom animation runtime** (Web Animations API + rAF + scroll/pointer hooks), used identically in editor preview and exported websites. **GSAP excluded from the stack entirely.**
- **Reason:** The license restriction applies to NODEWEB's in-tool use; the custom runtime eliminates the legal risk while preserving the project's one-runtime/two-host parity principle.
- **Consequences:** Phase 11/12 effort increases; MVP animation scope is bounded (keyframe + scroll/mouse-driven animation, basic easing/loop; sequencing/delay/sequence nodes defer to the first runtime iteration). No GSAP anywhere in the product — docs updated accordingly.
- **Date:** 2026-11-30 (investigated Phase 1; **approved by user 2026-11-30**).
- **Status:** **USER-APPROVED (2026-11-30).**

## TD-002 — Animation architecture: NODEWEB Animation Core + adapters + two runtimes

- **Problem:** Define the complete animation architecture that satisfies TD-001 and animates: HTML elements, website sections, 3D objects, camera, lights, materials, particle systems, shader uniforms, effect parameters, node values, scroll-driven and mouse-driven interactions, timeline/keyframes, easing, loops, sequences, pause/play/reverse/seek.
- **Options investigated:** (A) the proposed Animation Core architecture (Timeline, Animation Clips, Keyframes, Interpolation, Easing, Playback Controller, Looping, Sequencing, Animation Binding, Animation Evaluation) with adapters (DOM, Three.js, Camera, Material/Shader, Particle/Effect, Node-value) and inputs (Scroll, Mouse, Click, Time, Timeline, Logic nodes), running in both editor preview and exported website; (B) adopting Three.js AnimationMixer as the core; (C) adopting WAAPI as the core.
- **Evidence:** `RESEARCH_EVIDENCE.md` A1–A7, D2–D3. Three.js AnimationMixer is property-based (no DOM/shaders/sequencing); WAAPI is DOM-only with no built-in timeline/sequencing; neither can be the master. Node execution research confirms data nodes (change-driven) vs event/action nodes (trigger-driven) must be distinct.
- **Pros/cons:**
  - *(A) Animation Core + adapters:* single definition + compatible evaluation logic for editor and export; each backend gets a fit-for-purpose adapter; time authority is centralized. **But** it is build work, and the adapter boundary must be kept clean.
  - *(B)/(C):* less build work; **but** neither covers the required scope (mixer lacks DOM/shaders; WAAPI lacks timeline/sequencing and 3D).
- **Decision:** **Adopt the Animation Core + adapters + inputs + two-runtime model**, with these refinements:
  1. The **Playback Controller** is the single time authority (master clock via rAF + performance.now); WAAPI animations are synchronized to it via `startTime` where needed.
  2. Add an explicit **event/action node** category: trigger-based execution (click, sequence steps) distinct from continuous value evaluation.
  3. **Adapters** share one value model: time → value per property. DOM adapter = WAAPI; Three.js adapter = rAF-driven property writes; Material/Shader adapter = uniform writes; Particle/Effect adapter = attribute/parameter writes; Node-value adapter = writes into the document model.
  4. **Three.js AnimationMixer is an adapter only** — for animations imported from GLB files.
  5. **Editor preview and exported website use the same animation definitions and compatible evaluation logic** (same document model → same IR → same runtime semantics).
- **Reason:** The proposed architecture is correct and is the only option that covers the full animation scope with parity between editor and export. The refinements close the verified gaps (WAAPI sequencing, event semantics, mixer scope).
- **Consequences:** Phase 11 (timeline UI) and Phase 12 (engine) build the Animation Core and adapters; the IR serializes animation definitions; parity tests compare editor and export animation behavior.
- **Date:** 2026-11-30.
- **Status:** **PROPOSED — NOT USER-APPROVED.** TD-001 approves the custom animation runtime direction only. This detailed Animation Core design (scope, binding/adapters, sequencing/event model) is a separate proposal; it must be explicitly approved or amended before Phase 11/12 implementation. Do not treat the “Decision” paragraph above as approval.

## TD-003 — Renderer: WebGLRenderer (WebGL2) for MVP; WebGPU as deferred opt-in

- **Problem:** Choose the rendering backend for the 3D viewport and exported sites.
- **Options investigated:** (A) WebGLRenderer (WebGL2) as the MVP renderer with WebGPU as a later opt-in; (B) WebGPURenderer as primary; (C) dual-renderer from day one.
- **Evidence:** `RESEARCH_EVIDENCE.md` C1–C4. WebGPURenderer has real-world shadow-stability reports, does not support ShaderMaterial/RawShaderMaterial/onBeforeCompile (all must be ported to TSL), removed PCFSoftShadowMap in r186, and auto-falls back to a WebGL2 backend. WebGPU *browser* support is Baseline, but browser support ≠ renderer maturity. TSL node materials are stable on WebGLRenderer since r184.
- **Pros/cons:**
  - *(A)* mature, stable, universally compatible; TSL works on it; **but** no WebGPU compute/performance upside until Phase 22.
  - *(B)* future-facing; **but** shadow artifacts, API churn (80% of recent three.js core changes target WebGPU/TSL), migration cost, and stability risk for an MVP.
  - *(C)* max coverage; **but** doubles the test matrix and effect implementation surface from day one.
- **Decision:** **WebGLRenderer (WebGL2) is the MVP renderer.** WebGPU is a deferred opt-in enhancement in Phase 22, enabled by feature detection, built behind the `effects`/`3d` abstractions so the swap is contained.
- **Reason:** WebGPURenderer is not production-proven enough for the MVP (verified shadow/stability issues); WebGL2 + TSL covers the entire MVP effect scope. The abstraction layer keeps the Phase 22 upgrade feasible.
- **Consequences:** All Phase 8–16 rendering work targets WebGLRenderer; the WebGPU opt-in (Phase 22) must re-validate shadows, post-processing (different pass system on WebGPU), and shader compilation.
- **Date:** 2026-11-30.
- **Status:** **BASELINE (Phase 1 approved; research-backed direction).**

## TD-004 — Node execution engine model

- **Problem:** Define how the node graph executes: typed ports, validation, ordering, cycles, dirty evaluation, real-time budgets, event nodes, worker offloading.
- **Options investigated:** (A) topological sort + dirty-flag propagation + memoization + cycle rejection, with data nodes (change-driven) vs event/action nodes (trigger-driven), per-frame budget for frame-based nodes, worker offload for heavy nodes; (B) full re-evaluation every frame; (C) lazy pull-only evaluation.
- **Evidence:** `RESEARCH_EVIDENCE.md` D1–D5 (established dataflow-engine patterns: deterministic topological order with tie-breaks, memo keys from parameter+input hashes, change cut-off, pure/effect node separation).
- **Pros/cons:**
  - *(A)* minimal recomputation, deterministic, scales to large graphs; matches how mature node tools work.
  - *(B)* simplest; **but** does not scale (per-frame full re-evaluation breaks the per-frame budget on large graphs).
  - *(C)* minimal work; **but** poor fit for real-time continuous outputs (effects, transforms) that need per-frame values.
- **Decision:** Adopt (A) with these rules:
  1. **Validation:** typed ports, no cycles, no dangling required inputs — enforced at connect time and on load.
  2. **Ordering:** topological; ties broken deterministically (node id) for reproducibility.
  3. **Dirty-flag + memoization:** a node re-evaluates only when its parameters or inputs changed; unchanged outputs do not propagate.
  4. **Data vs event nodes:** data/value nodes evaluate on change; **event/action nodes** execute on triggers (click, sequence step) via execution chains; frame-based nodes (Time, continuous effects, animation-driven transforms) evaluate every frame within the budget.
  5. **Per-frame budget:** frame-based work is budgeted; heavy work is deferred or offloaded to a Web Worker (transferable buffers).
  6. **Determinism:** same graph + same inputs → same outputs; Random node is seeded.
- **Reason:** Verified against established engine patterns; it is the only model that satisfies real-time performance and determinism requirements simultaneously.
- **Consequences:** Phase 7 builds the engine with these semantics; unit tests must prove dirty-flag correctness and budget behavior.
- **Date:** 2026-11-30.
- **Status:** **BASELINE (Phase 1 approved; research-backed recommendation).**

## TD-005 — Effects strategy and effect-by-effect disposition

- **Problem:** Which of the 13 effects are realistic, which need shaders, which use existing Three.js systems, which are GPU-intensive, which need fallbacks, which are deferred.
- **Options investigated:** Effect-by-effect technical mapping (E2) against TSL capabilities, post-processing, instancing, and morph targets; liquid evaluated separately (E3).
- **Evidence:** `RESEARCH_EVIDENCE.md` E1–E4, C9.
- **Pros/cons:** Implementing everything at once maximizes catalog completeness but concentrates risk in the deepest work; incremental shipping bounds risk per phase.
- **Decision:**
  - **MVP (Phase 14–15):** Particles (instanced rendering), Ripple, Dissolve, Displacement (TSL shader effects).
  - **Phase 16:** Noise, Glow, Blur (post-processing, quality-gated), Wave, Distortion, Morph (morphTargets/TSL vertex blending), Flow Field (curl-noise displacement, advanced).
  - **Deferred:** **Liquid** — not feasible for MVP or Phase 16 (SPH is GPU-bound: multiple full-particle passes, neighbor search, surface reconstruction; web/mobile performance is poor). Revisit only with a dedicated performance phase and explicit approval; a stylized approximation is never shipped as "liquid".
  - **All effects** are TSL/post-processing implementations behind the `effects` abstraction; each ships only when it renders, is node-editable, and passes performance budgets.
- **Reason:** Grounded in verified capabilities (TSL noise/displacement/Discard, post-processing cost, instancing) and verified liquid infeasibility.
- **Consequences:** Phase 14–16 scope ordered; quality presets and budgets (Phase 22) gate GPU-heavy effects; liquid removed from the Phase 16 exit criteria (moved to deferred).
- **Date:** 2026-11-30.
- **Status:** **BASELINE (Phase 1 approved; research-backed recommendation).**

## TD-006 — Export architecture: IR + vendored runtime (custom animation runtime)

- **Problem:** How the exported static website runs without NODEWEB, and what it contains.
- **Options investigated:** (A) IR single-compilation-path + self-contained static bundle (HTML/CSS/JS, vendored Three.js, custom animation runtime, IR payload, optimized assets, manifest); (B) separate hand-written export implementation.
- **Evidence:** `RESEARCH_EVIDENCE.md` F1–F5. WAAPI and CSS scroll-driven animations are browser-native (work statically); glTF-Transform is the validated asset pipeline; parity is the core product promise.
- **Pros/cons:**
  - *(A)* guarantees preview ⇄ export parity by construction; self-contained; deploys to any static host.
  - *(B)* simpler per-feature code; **but** diverges from preview, breaking the core promise.
- **Decision:** Adopt (A). The export bundle contains: HTML, CSS, JS (vendored Three.js + custom animation runtime), the IR payload (`ir.json`), optimized assets (Draco/KTX2 via glTF-Transform), and a manifest. The animation runtime is the **custom runtime from TD-001** — identical semantics in editor and export.
- **Reason:** Parity is the product's core promise; browser-native animation APIs make a self-contained static export fully achievable.
- **Consequences:** Phase 20/21 build the export compiler and parity suite; any feature not expressible through the document model + IR cannot export and must be reported by the validation report.
- **Date:** 2026-11-30.
- **Status:** **BASELINE (research-backed direction; exact dependency versions/configuration pinned in Phase 3).**

## TD-007 — GSAP adoption: REJECTED

- **Problem:** Whether GSAP may be used as NODEWEB's animation engine (in-tool, in editor, in exports, commercially).
- **Options investigated:** (A) adopt GSAP everywhere; (B) adopt GSAP with prior written consent from Webflow/GreenSock; (C) reject GSAP, build a custom runtime.
- **Evidence:** `RESEARCH_EVIDENCE.md` B1–B5. Official license text (opened and quoted): Prohibited Uses = GSAP in tools letting users build visual animations without code competing with Webflow's visual animation building capabilities; requires prior written consent. NODEWEB's in-tool animation system falls within this. Exported websites are a Permitted Use, but the adopted architecture uses the custom runtime everywhere.
- **Pros/cons:** (A) fastest to build; **but** legally restricted — not permitted without consent. (B) permissible only with consent, which is not guaranteed and the terms may change. (C) no legal risk, full control, parity preserved; costs build effort.
- **Decision:** **GSAP is REJECTED as a dependency.** Path C (custom runtime) adopted per TD-001.
- **Reason:** The license restriction applies to NODEWEB's in-tool use; no written consent has been obtained or pursued.
- **Consequences:** All documentation must describe the custom animation runtime; any residual GSAP reference in docs is a documentation bug (see audit corrections). GSAP remains documented here as a rejected option for historical clarity.
- **Date:** 2026-11-30.
- **Status:** **REJECTED (superseded by TD-001).**

## TD-008 — Version pin corrections (audit)

- **Problem:** The Phase 1 pinned stack contained two version errors discovered by audit against primary sources.
- **Options investigated:** Re-verify each pin against official registry/release pages.
- **Evidence:** `RESEARCH_EVIDENCE.md` G1–G4. npm `@xyflow/react` = **13.0.3** (not 12.x); Tauri = **2.13.0** (not 2.12.x); React 19.3, R3F 9.8.0, three.js r187, Drei 10.7.8 confirmed.
- **Pros/cons:** Pinning wrong versions would cause scaffold/build errors and stale docs; correcting keeps the baseline accurate.
- **Decision:** Corrected pins: **@xyflow/react 13.x**, **Tauri 2.13.x**. All other pins confirmed: React 19.3.x · R3F 9.x · Drei 10.x · three.js r184+ (r187 current) · Zustand 5.x · Vitest 5 · Vite 8.x · pnpm 10.x. Exact patches set at Phase 3 scaffold.
- **Reason:** Primary sources (npm, GitHub releases) opened and read during the audit.
- **Consequences:** All docs updated from v12/2.12 to v13/2.13; Phase 3 scaffold verifies the exact patches and any v12→v13 migration notes.
- **Date:** 2026-11-30.
- **Status:** **BASELINE (documentation corrected; no user-facing architecture change).**
- **Addendum (Phase 4.1, 2026-11-30):** the npm registry shows `@react-three/fiber` 9.8.2 with peer range `react >=19 <19.4`, and `@react-three/drei` 10.7.9 requires R3F `^9`. **React must stay on 19.3.x** until a compatible R3F release is verified. Do not upgrade React past 19.3 as routine maintenance.

## TD-009 — WebGPU opt-in: DEFERRED to Phase 22

- **Problem:** When to enable WebGPU rendering.
- **Options investigated:** (A) WebGL2 baseline, WebGPU opt-in in Phase 22; (B) WebGPU-first.
- **Evidence:** `RESEARCH_EVIDENCE.md` C3–C4 (renderer maturity vs browser baseline).
- **Decision:** WebGPU opt-in deferred to Phase 22, behind feature detection and the `effects`/`3d` abstractions. WebGL2 is the baseline everywhere.
- **Reason:** WebGPURenderer is not production-proven for shadows/stability; browser Baseline support does not make the renderer MVP-ready.
- **Consequences:** No WebGPU work before Phase 22; the abstraction layer must keep the upgrade contained.
- **Date:** 2026-11-30. **Status:** **DEFERRED.**

## TD-010 — Linux packaging: DEFERRED to Phase 25

- **Problem:** Which desktop platforms to ship in the MVP.
- **Options investigated:** (A) Windows + macOS MVP, Linux later; (B) all three from the start.
- **Evidence:** Tauri webview reality (WebView2/WKWebView mature; WebKitGTK weakest — `RESEARCH_EVIDENCE.md` context, Phase 1 findings).
- **Decision:** MVP targets Windows + macOS; Linux packaging decided in Phase 25.
- **Reason:** WebKitGTK is the least consistent webview; focusing the MVP test matrix on the two mature platforms reduces risk.
- **Consequences:** Linux is best-effort until Phase 25.
- **Date:** 2026-11-30. **Status:** **DEFERRED.**

## TD-011 — Preset/template storage format: DEFERRED to Phase 23

- **Problem:** How presets and templates are stored and distributed.
- **Decision:** Format, location, and distribution decided in Phase 23 (templates + preset library).
- **Reason:** No current consumer; avoids speculative design.
- **Date:** 2026-11-30. **Status:** **DEFERRED.**

## TD-012 — Export performance budget values: DEFERRED to Phase 22

- **Problem:** Exact performance budgets (page weight, load time, particle caps per quality preset).
- **Decision:** Set in Phase 22 and enforced as test criteria.
- **Reason:** Budgets depend on the final asset/effect inventory; setting them prematurely creates unactionable targets.
- **Date:** 2026-11-30. **Status:** **DEFERRED.**

## TD-013 — Animation interpolation defaults: DEFERRED to Phase 11/12

- **Problem:** Per-property default interpolation and easing.
- **Decision:** Finalized in Phase 11/12 as part of the Animation Core (TD-002) design.
- **Reason:** Depends on the runtime built under TD-001/TD-002.
- **Date:** 2026-11-30. **Status:** **DEFERRED.**

## TD-014 — Existing decisions carried forward (from ARCHITECTURE.md §10)

These decisions were made in Phase 1 and remain canonical; they are referenced here for completeness:

| ID | Decision | Status |
|---|---|---|
| TD-014a | Project file format: single versioned JSON document, migrated on load | DECIDED |
| TD-014b | IR versioning & migration: versioned IR, exports pin IR version, incompatible changes reported | DECIDED |
| TD-014c | Team collaboration / cloud / publishing: out of scope | DECIDED (out of scope) |
| TD-014d | Effect node additions beyond the catalog: governed by extension rules | DECIDED (governed) |

> `ARCHITECTURE.md` §10 remains the operational decision log for implementation-phase decisions; this file is the canonical reference for major architectural decisions. Where they overlap, this file wins for the decision identity, and `ARCHITECTURE.md` references the IDs above.

---

## Milestone 3.1R decisions (2026-11-30)

## TD-015 — Undo history: snapshot history for v1; transactional history DEFERRED

- **Problem:** 3.1 history recorded non-document operations, Save As could leave history pointing at the old identity, and dirty state drifted from the saved content.
- **Decision (v1, implemented):** history stores whole-document snapshots of **document content only**. Session/UI state (workspace, panels, density, selection) never enters history. Dirty state is computed by comparing a content key of the current document with the key of the last saved document, so undoing back to the saved state clears "Unsaved changes". Save As rebases every snapshot onto the new identity (`history.rebase`) and drops steps that became no-ops (`history.compact`), adding no entry itself.
- **Deferred:** a transactional/patch-based history (grouped edits, coalescing of drags/typing, memory-bounded diffs, selection restore) is needed once editors produce frequent fine-grained edits. Decide in **Phase 4/5**, before the first continuous-edit editor lands.
- **Consequences:** memory cost is O(history × document size); acceptable for v1 documents (no geometry data in the document).
- **Status:** **DECIDED (v1)**; redesign **DEFERRED**.

## TD-016 — Document model v2: APPROVED IN PRINCIPLE (high-risk migration, gated)

- **Problem:** schema v1 implements a subset of `ARCHITECTURE.md` §4 (no `scene.assets`, section bindings, node ports). The Phase 4 editor also needs data v1 cannot express:
  - pages;
  - a `name` on sections, objects, cameras and lights;
  - links between sections and scene content;
  - one representation for cameras/lights (`ObjectType` *and* separate collections today);
  - `locked` on scene objects;
  - typed section children.
- **3.1R decision (kept):** v1 was hardened (structural validation, safe ids, reported reference problems) instead of being replaced.
- **Phase 4.1 decision (user, 2026-11-30):** model v2 is **approved in principle** as Phase 4 Milestone 4.6 and treated as a **high-risk migration**. It is gated by `docs/PHASE4_EDITOR_WORKSPACE_ARCHITECTURE.md` §8:
  - **Backward compatibility:** every valid v1 file opens. Migration is pure, deterministic and idempotent.
  - **Complete migration tests:** fixtures for every v1 shape, real files saved by 3.1R builds, no-data-loss assertions, v2 round-trip, property/fuzz and negative tests.
  - **Recovery:** opening never modifies the file. The first save of a migrated project shows a one-time upgrade notice and writes an automatic v1 backup first (desktop: a new scoped Rust command; browser: a retained v1 copy). A failed migration leaves the file untouched and shows a readable error.
- **Entry gate for 4.6:** the migration test plan is written and approved by the user before any v2 code.
- **Later fields:** `scene.assets` (Phase 9 asset import) and node ports (Phases 5/6) are added in their phases as further versioned migrations under the same rules.
- **Status:** **APPROVED IN PRINCIPLE — implementation gated (4.6 entry gate + D7).**

## TD-017 — Project bundle format (document + assets): DEFERRED to Phase 9

- **Problem:** a single `.nodeweb.json` file cannot carry binary assets (GLB, textures, media).
- **Decision:** 3.1R keeps the single-file JSON format (TD-014a). The bundle layout (folder vs. archive, asset references, relative paths) is decided with asset import in Phase 9 (ROADMAP: "Asset importing and management"), together with browser-target export/import of bundles.
- **Status:** **DEFERRED.**

## TD-018 — Desktop filesystem security boundary: NODEWEB Rust commands, no fs plugin

- **Problem:** 3.1 used `@tauri-apps/plugin-fs` without the required capabilities (all I/O failed at runtime) and built paths by string concatenation. Granting the fs plugin a broad scope would let any script in the webview read or write user files.
- **Options investigated:** (A) fs plugin with a broad `$HOME/**` scope; (B) fs plugin with per-file scopes granted at runtime; (C) app-defined Rust commands that only operate on authorized paths.
- **Decision:** **(C).** The fs plugin was removed. All project I/O goes through the commands in `src-tauri/src/projects.rs`:
  - `pick_open_project` / `pick_save_project` show native dialogs (rfd, async, parented to the window). The chosen path is added to an in-memory authorized set.
  - `read_project_file` / `write_project_file` accept only absolute `*.json` paths that are in the authorized set or in the recent-projects index.
  - `list_recent_projects` / `record_recent_project` / `forget_recent_project` manage the index in the app data directory. It is written only by these commands and only records authorized paths.
  - Writes are atomic (temp file, fsync, rename). Reads refuse non-files and files over 64 MiB.
  - Paths use `PathBuf` (never string concatenation) and must be valid UTF-8 so they round-trip to the web layer. Windows drive and UNC paths are supported.
  - Errors cross IPC as `{kind, message}` with kinds `not_found | permission_denied | invalid_path | forbidden | too_large | io`, mapped to user-readable messages by `src/core/persistence/errors.ts`.
- **Capabilities:** `core:default` plus `core:window:allow-destroy` (needed so the close guard can close the window after the user confirms). No fs, shell, http or dialog plugin permissions.
- **CSP:** enabled (was `null`). Production policy (`src-tauri/tauri.conf.json` → `app.security.csp`):
  - `default-src`, `script-src` and `style-src` are `'self'`.
  - `img-src 'self' data: blob:` and `font-src 'self' data:`.
  - `connect-src 'self' ipc: http://ipc.localhost` (plus the AI-provider and web-tool origins documented in `docs/AI_ASSISTANT.md` / `docs/MCP_AND_CHAT.md`). `'self'` lets the app read files bundled with itself, e.g. the demo project images (`docs/PRESETS.md`).
  - `object-src`, `form-action` and `frame-src` are `'none'`; `base-uri 'self'`.
  - **No `unsafe-inline` or `unsafe-eval`.** Tauri adds nonces/hashes for its own injected scripts at build time.
  - `devCsp` additionally allows inline scripts/styles and the Vite dev server (HMR) — dev only.
  - The production bundle is E2E-tested under the production policy: zero violations, and an injected inline script is blocked.
- **Residual risk:** the recent-projects index is trusted as an authorization source. A local process that can already write the user's app data directory could add paths to it. That attacker already has the user's file access, so this is accepted.
- **Verification status:** Rust unit tests are written (`cargo test` in `src-tauri`) but **were not run in the agent sandbox** (no Rust toolchain). The Windows steps are in `docs/PHASE3_MILESTONE_31R_REMEDIATION_REPORT.md`.
- **Date:** 2026-11-30. **Status:** **DECIDED (implemented; native verification pending).**

## TD-019 — Panel docking, layout engine and layout persistence: DECIDED (Phase 4.1)

- **Problem:** `UI_UX_DESIGN.md` §4.1.1 specifies docking, presets and "saved per project", while `ARCHITECTURE.md` §4 forbids UI state in the document.
- **3.1R decision (kept):** layout is UI state. It is never serialized into the project document or its history.
- **Options investigated (npm registry, 2026-11-30):**

  | Option | Assessment |
  |---|---|
  | (A) Custom engine on Zustand | Full control of the serialized format and per-project persistence; uses NODEWEB tokens and a11y; no dependency |
  | (B) `dockview` 8.11 | Full docking, React 19 peer, light dependency chain |
  | (C) `react-resizable-panels` 4.27 | Resizing only; docking would still be custom |
  | (D) `flexlayout-react` 0.11 / `rc-dock` 4.1 | Pre-1.0, or pulls in lodash and rc-component packages |

- **Decision (user-approved D3):** **(A) custom layout engine. (B) dockview is a fallback only:** it may be adopted, behind the same layout-model interface, only with a recorded reason and explicit approval.
  - **Model:** a pure, serializable tree of `split` and `stack` nodes. Operations: resize, move, open, close, collapse, maximize, normalize. Invariants: singleton panels, the viewport is required, minimum sizes, sizes sum to 1.
  - **Interaction:** a custom Splitter (pointer + keyboard, `role="separator"`); stacks collapse to their tab strips; maximize/restore; tab drag onto a 5-zone drop overlay.
  - **Drag-and-drop uses pointer events, not HTML5:** Tauri's default `dragDropEnabled: true` replaces WebView2's drag handler, so HTML5 drag-and-drop does not work on Windows (`tauri-utils` 2.13 `config.rs`). Tauri's native file drop stays available for asset import.
  - **Keep-alive panel slots:** panels render into stable DOM nodes that are moved, never unmounted, so WebGL and node-editor state survive layout changes.
  - **Persistence:** versioned JSON (`version: 1`), validated and repaired on load, with fallback to the built-in preset. App default in `localStorage` (`nodeweb.layout.v1`); per-project layouts keyed by document id. Desktop later moves to the app data directory through a Rust command. Debounced writes, never mid-drag.
  - **Presets:** General, Scene Design, Animation, Node Workflow, Website Design (TD-022). Each keeps a "current" copy, with Reset Layout and custom save/rename/delete.
- **Consequences:** about 600–900 lines of owned layout code, with full unit tests on the pure model. No new runtime dependency in Phase 4.
- **Date:** 2026-11-30. **Status:** **DECIDED** (implemented in Milestones 4.3–4.5).

## TD-020 — Command registry and scoped shortcuts: DECIDED (Phase 4.1)

- **Problem:** menus (File, and the new Edit / View / Workspace), shortcuts, context menus and toolbar buttons would each re-implement enablement and actions. Panels need context-specific keys (Delete in Hierarchy, F in the viewport, N in the node editor) without clashing with text fields or library handlers.
- **Decision:**
  - A single **command registry** `{ id, label, shortcut?, scope, isEnabled(ctx), disabledReason(ctx), run(ctx) }` drives menus, shortcuts, context menus and toolbar buttons.
  - Key resolution order: text-entry guard → modal guard → **active panel** scope → active tool → global. The 3.1R guards (no hijacking text input, no key repeat, nothing while a modal is open) are kept and stay tested.
  - The active panel is tracked in `layoutStore` from focus/pointer-down in `PanelFrame[data-panel-id]`.
  - Disabled commands carry a reason, which is shown as a tooltip (UI/UX §8). Commands for unbuilt features are not registered as enabled (D6).
  - Third-party key handlers (xyflow, R3F controls) are attached only through adapters that defer to the registry.
- **Date:** 2026-11-30. **Status:** **DECIDED** (Milestone 4.2).

## TD-021 — Editor state architecture: store split, selection, gesture edits: DECIDED (Phase 4.1)

- **Problem:** `sessionStore` mixes unrelated UI concerns. Selection is single-item. `documentStore.updateDocument` deep-clones and keys the whole document per edit, which is unsuitable for drags and scrubbing.
- **Decision (user-approved D5):**
  - **Stores:**
    - `documentStore` (document only, undoable).
    - `selectionStore`: multiple items, primary item, hover; ids only; pruned after every document change; not undoable.
    - `layoutStore`: layout, preset, active panel; persisted per TD-019.
    - `viewportStore`: per instance.
    - `toolStore`.
    - `hierarchyUiStore`: expanded nodes, rename.
    - A slimmed `sessionStore`: screen, dialogs, settings, density.
  - **Document vs UI:** `visible` and `locked` are document data and undoable. Layout, selection, expanded nodes, viewport camera and tools are never in the document or undo history.
  - **Gesture edits:** `beginEdit(label)` → `previewEdit(mutator)` (no clone, no history entry) → `commitEdit()` / `cancelEdit()`. One undo step per gesture. This is the first step of TD-015.
  - **Hot paths:** per-frame data (pointer, gizmo drag, camera matrices) never goes into React state. Components subscribe to narrow slices (`useShallow`, memoized derived selectors).
- **Date:** 2026-11-30. **Status:** **DECIDED** (Milestones 4.2, 4.7, 4.8).

## TD-022 — Editor screen, viewport modes and workspace presets: DECIDED (Phase 4.1)

- **Problem:** Phase 2 specified 8 top-level workspace tabs. The approved Phase 4 direction is a single professional editor (Blender / Unreal / Webflow / Houdini / Spline-inspired, with NODEWEB's own identity).
- **Decision (user-approved D1, D2, D6):**
  - **Screens:** Home (Dashboard), **Editor**, Preview, Export.
  - **In the Editor:**
    - Canvas and 3D become **viewport modes** (Design, 3D Scene, Preview).
    - Node Editor, Timeline, Assets and Validation become **panels** (default: bottom workspace).
    - Hierarchy and Inspector are side panels.
    - A context-aware Tool Strip sits on the left.
  - **Preset tabs** in the top bar replace the workspace tabs: General, Scene Design, Animation, Node Workflow, Website Design. These map to Phase 2's Full Studio, 3D Editing, Animation, Node Programming and Website Design.
  - **No fake controls (D6):** panels, tools and viewport modes for unbuilt features are not offered as working controls. Menus list them disabled with the delivering phase.
- **Consequences:** `UI_UX_DESIGN.md` §4 is amended (§4.0); the 8-workspace registry becomes a screen switch plus panel registry in Milestones 4.2–4.3, and E2E tests migrate with that change.
- **Date:** 2026-11-30. **Status:** **DECIDED.**
