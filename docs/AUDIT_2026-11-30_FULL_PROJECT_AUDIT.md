# NODEWEB — Full Project Audit (Post-Milestone 3.1)

**Date:** 2026-11-30 · **Auditor:** implementation agent (new session, no prior history) · **Code changed:** none (audit only)
**Source audited:** `kishorerawat44/WebNode` @ `9b94b43` (`main`, merged PR #1). The workspace and GitHub are identical — this repository is the authoritative source. The original upload's `screenshots/`, `playwright-report/`, `test-results/` were never committed (gitignored).

Status legend: **VERIFIED** (run/observed by me) · **IMPL-UNVERIFIED** (code exists, could not be executed here) · **PARTIAL** · **NOT IMPL** · **BROKEN**.

---

## 1. Verification runs (independent)

| Check | Result | Notes |
|---|---|---|
| `pnpm install --frozen-lockfile` | PASS | pnpm 10.34.9, Node 22.22.3 |
| `tsc --noEmit` | PASS | |
| `eslint .` | PASS (0/0) | `docs/`, `skills/` excluded |
| Vitest | **40/40 PASS** (6 files) | React `act(...)` warnings in `Dashboard.test.tsx` |
| `vite build` | PASS | JS 267.27 kB (gzip 82.78), CSS 23.30 kB |
| Playwright E2E (repo spec, unchanged) | **3/3 PASS** | Chromium 158 via temporary config overlay (Playwright CDN blocked in sandbox) |
| `cargo build` / Tauri desktop | **NOT RUN** | No Rust toolchain; crates.io unreachable from this sandbox. Prior claim cannot be confirmed. |
| Native desktop run (dialogs, fs) | **NOT RUN** | No display/toolchain. Static analysis below finds real defects. |

Additional runtime probes (temporary Playwright specs, deleted after use) were used for the findings marked *(probe)*.

## 2. Phase 3.1 feature verification

| Feature | Status | Evidence |
|---|---|---|
| Dashboard list / search / open / delete | **VERIFIED** (logic) | E2E + probe; project survives page reload (IndexedDB) |
| Project creation | **VERIFIED** (browser) | E2E |
| Project opening (browser, from list) | **VERIFIED** | E2E |
| Open *arbitrary file* (desktop picker) | **NOT IMPL (UI)** | `pickProjectFile()` exists in `tauriBackend.ts` but has **no caller** anywhere in `src/` |
| Save (Ctrl+S, top-bar button) | **VERIFIED** (browser) | E2E |
| Save As | **NOT IMPL (UI)** | `saveProjectAs` only called from `documentStore.test.ts`; no menu/button/shortcut |
| Persistence — browser fallback | **VERIFIED** | IndexedDB + memory fallback; reload probe |
| Persistence — native filesystem | **BROKEN (high confidence, static)** | (a) `capabilities/default.json` puts the scope under a top-level `"fs"` key, which is not part of the capability schema; the generated `src-tauri/gen/schemas/capabilities.json` shows **no scope** was applied, and bare `"fs:scope"` grants nothing. Only `fs:default` (read app dirs, mkdir app dirs) remains, so writing a user-chosen path such as `~/Documents/x.nodeweb.json` is outside the allowed scope. (b) `nodewebDir()` builds `${appDataDir()}nodeweb`; `appDataDir()` has no trailing separator (`@tauri-apps/api/path.d.ts`: "Resolves to `${dataDir}/${bundleIdentifier}`"), so the index lands in `…/dev.nodeweb.appnodeweb`, which is also outside scope. (c) `tauriBackend.ts` has zero tests. The previous report's "sandbox limitation, not a code gap" is incorrect. |
| Document schema v1 | **VERIFIED** | Unit tests; structure matches ARCHITECTURE §4 except `scene.assets[]` (missing) |
| Migration | **PARTIAL** | One "fill from template" v0→v1 function; no stepwise migration registry; no deep validation (`Record<string, unknown>` everywhere) |
| Undo/Redo | **PARTIAL** | Store/history correct in unit tests, but **no UI action mutates the document**, so Undo/Redo buttons are permanently disabled for a real user *(probe)* |
| Settings | **BROKEN (fake control)** | Density radio persists to `localStorage` but **nothing reads it**; layout identical after switching *(probe)*. This breaks AGENTS.md §2 ("no fake UI"). |
| Workspace navigation | **VERIFIED** | E2E |
| Keyboard shortcuts | **PARTIAL / BUGGY** | Work, but (1) global handler ignores focus: Ctrl+P while typing in the New Project name field navigates away and destroys the dialog *(probe)*; Ctrl+Z inside inputs will hit document undo. (2) Ctrl+N request is sticky: after one Ctrl+N, **every** later visit to Dashboard re-opens the New Project dialog *(probe)* (`newProjectRequest > 0` effect on mount). |
| Shell panels | **PARTIAL** | Right dock fixed 288 px, bottom dock fixed 176 px; **no toggle, resize or collapse** (0 controls found *(probe)*). Completion report's "toggleable right/bottom docks" is **false**. Bottom-dock "Timeline"/"Node Editor" tabs navigate the main area while the dock keeps showing Validation. Left-rail collapse works. |
| Design system / layout | **BROKEN (visual)** | `--spacing-xs/sm/md` tokens in `src/styles/index.css` override Tailwind 4's `max-w-xs/sm/md`. Result: **New Project / Settings dialogs render 8 px wide**, the delete dialog is 8 px, and every empty-state description is 12 px wide (one word per line). See `docs/audit-evidence/`. E2E passes because no test asserts layout. |
| Selection model | **PARTIAL** | Store exists; nothing in the UI ever sets a selection (only Esc clears it) |
| Unsaved-changes protection | **NOT IMPL** | No guard on open/new/close/window close (currently unreachable because nothing can make the doc dirty) |

## 3. Missing vs. the original vision

Everything beyond the shell is absent, as expected at this stage. No dependency or code exists for Three.js / R3F / Drei / @xyflow/react / glTF-Transform. Not implemented: docking, resizing, layout persistence, presets, asset browser, properties editors, website canvas/sections, 3D viewport, GLB import, node editor, graph data/validation/execution, timeline, animation core, inputs, effects, particles, preview, export/IR. All 7 non-dashboard workspaces are static empty states.

## 4. Architecture problems (fix before the engine phases)

1. **History is whole-document snapshots.** Every edit deep-clones the full document (`JSON.parse(JSON.stringify)`) *and* re-serializes it for `dirty`. There are no transactions or coalescing, so dragging a node or gizmo would push about 60 full snapshots per second. This must become transaction/patch-based before Phase 5 (node editor) and Phase 8 (viewport). There is also a minor bug: `saveProjectAs` pushes history, so Undo after Save As reverts the name and marks the doc dirty.
2. **Document model v1 is not editor-ready:**
   - Sections are a flat list; `children: string[]` points to nothing, so there is no element tree.
   - Cameras and lights exist twice: as `ObjectType` values *and* as separate `cameras[]`/`lights[]` arrays.
   - Keyframes hold `number` values only (no vec3/color/bool).
   - There are no animation clips.
   - There is no asset registry (ARCHITECTURE §4 lists `scene.assets[]`; the code does not have it).
   - Single node graph only: no groups, variables, functions or subgraphs.
   - There is no runtime validation.
   - Changing this now is nearly free because no real user files exist yet, but it is an ARCHITECTURE §4 change and needs approval.
3. **Single-JSON project file cannot hold binary assets** (GLB, textures, HDR). A project-folder/bundle format decision is needed before Phase 9.
4. **Layout persistence location conflicts in the docs.** ARCHITECTURE §4/§6 says panel layout is session state, never serialized. UI_UX_DESIGN §4.1.1 says "active preset is saved per project". This must be resolved before Phase 4. Proposal: an app-data sidecar keyed by document id, never inside the project file or the export.
5. **No editor/runtime boundary exists yet.** There are no `engine/` or `runtime/` modules and no lint rule preventing React/editor imports into future export runtime code. Add the folder layout and an ESLint `no-restricted-imports` boundary rule before Phase 7.
6. **Tauri security:**
   - The fs scope is broken (see §2), and the stated intent ("all:**") is over-broad.
   - `csp: null`.
   - Recommended: grant scope per file at runtime after the native dialog returns (Rust side, `FsExt` scope `allow_file`), and set a CSP.
7. **Persistence details:** the browser backend opens a new IndexedDB connection on every call (never closed). Desktop name extraction uses `split('/')`, which fails on Windows paths. The project card labels object count as "scenes".

## 5. Risks

- **Reporting integrity:** the 3.1 report marked features complete that are absent (Save As UI, open-file picker, dock toggles), broken (dialogs, native fs) or fake (Density). Every future "VERIFIED" claim needs runtime evidence, including visual assertions.
- **Desktop path never exercised:** the production persistence path has no tests and no runtime run, and it is statically broken. No CI exists (the Phase 3 subphase "CI build matrix" was not delivered).
- **Scope of the roadmap:** 25 phases; the engine (Phases 5–16) is the bulk of the risk. The animation architecture (TD-002) is still PROPOSED.
- **Docking implementation choice** (in-house vs a library such as dockview / react-resizable-panels / flexlayout-react) is a new-dependency decision that requires approval (AGENTS §3).
- **Repo noise:** `skills/` (about 664 KB of third-party agent docs and `.cjs` scripts) is about three times the size of `src/`. It is harmless but should stay lint-excluded and untouched.

## 6. Is Phase 3.1 ready for approval?

**No.** The blockers:

1. Dialogs and empty states are visibly broken (8 px dialogs).
2. Native desktop save/open is statically broken and was never run.
3. Save As and Open-file have no UI.
4. A fake Density control.
5. The shortcut focus bug and the sticky Ctrl+N bug.
6. The completion report and docs contain false claims.

The foundation code itself (document store, persistence interface, browser backend, registry, tests) is clean and worth keeping. This needs remediation, not a rewrite.

## 7. Roadmap / milestone naming — resolution

`docs/ROADMAP.md` has no "Phase 3.2". Its **Phase 3** (Application foundation) lists docking/tabs and a CI matrix as subphases. **Phase 4** is "Workspace and panel system". The 3.1 completion report, AGENTS.md §10 and PROJECT_MASTER_PLAN coined "Phase 3.2 — Workspace and Panel System", which is the roadmap's Phase 4.

**Proposed resolution:**
- Drop the label "Phase 3.2".
- Close Phase 3 with **Milestone 3.1R — Foundation Remediation**.
- Then run **Phase 4 — Workspace & Panel System** as two milestones: 4.1 layout engine, 4.2 selection + panel foundations.
- Move "docking/tabs" out of the Phase 3 subphase list.
- Keep "CI build matrix" in Phase 3 (inside 3.1R, Linux at minimum) or explicitly re-home it.

## 8. Recommended next milestone

**Milestone 3.1R — Foundation Remediation** (small, one session), then Phase 4. 3.1R scope:

1. Fix the token/Tailwind collision (rename spacing tokens or define `--container-*`) and add E2E layout assertions (dialog width, empty-state width) so this class of bug is caught.
2. Fix native persistence: per-file scope grant after the dialog, path join, Windows-safe names, CSP. Add `tauriBackend` unit tests with mocked `invoke`/fs.
3. Add a File menu (New / Open… / Save / Save As…) wired to existing store actions, plus an unsaved-changes guard.
4. Density: wire it to real spacing variables, or remove the control.
5. Shortcuts: ignore when focus is in editable fields (except Save); make the new-project request one-shot.
6. Bottom dock tab semantics: either host real panels or remove the misleading tabs.
7. Correct AGENTS.md §10, PROJECT_MASTER_PLAN, ROADMAP, and the 3.1 completion report to match reality.
8. Desktop verification on a machine with Rust and a display (user-side, or CI), recorded honestly.

**Decisions to approve alongside (documentation only, as TD entries):**
- TD-015: transactional/patch history.
- TD-016: document model v2 (normalized entity maps, element tree, unified scene objects, asset registry, typed keyframe values).
- TD-017: project folder/bundle format.
- TD-018: layout persistence location.
- TD-019: docking implementation (in-house vs library).

## 9. Prioritized action plan

1. **3.1R remediation** (above) → user approval → Phase 3 closed.
2. **Approve TD-015…TD-019** (decisions only).
3. **Phase 4.1** — layout engine: dock regions, resize, collapse, tab stacks, drag rearrange, layout persistence (per TD-018), 5 presets plus custom presets, reset layout, minimum-window behavior (UI_UX §4.1.1, §13).
4. **Phase 4.2** — typed multi-selection shared across panels, Properties/Outline/Asset-browser foundations bound to real document data, functional workspace hosts, empty states.
5. **Core model hardening** (before Phase 5): document v2 plus migration, transactional history, runtime validation, editor/runtime boundary lint rule.
6. Then Phase 5 → 6 → 7 on the critical path. TD-002 approval is required before Phase 11/12.

## Evidence files

- `docs/audit-evidence/01-new-project-dialog-8px.png` — New Project dialog at 1440×900 (8 px wide; welcome text one word per line).
- `docs/audit-evidence/02-empty-state-1280x800.png` — 3D workspace empty state at the minimum window size.
