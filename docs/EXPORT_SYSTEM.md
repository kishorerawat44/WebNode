# EXPORT_SYSTEM.md — NodeWeb Export System

**Core promise:** what the user sees in the live preview is exactly what the exported website does when deployed. This document defines the export architecture and how that promise is kept.

## 1. The Parity Rule

- The exported site is **generated from the same IR the preview runs** (`ARCHITECTURE.md` §5). There is no second, hand-written implementation of the user's graph.
- **Preview and export differ only in the host** (desktop app runtime vs. standalone static runtime), never in the logic.
- Parity is verified by the **export parity test suite**: canonical node graphs are previewed and exported, and the exported site is opened in real browsers to confirm identical behavior. A parity failure is a Critical bug and blocks the phase gate.
- **A feature is only export-ready when it exports and runs correctly.** Preview-only functionality is not complete.

## 2. What the Export Contains

A complete, deployable static website — **all** of the following:

| Output | Contents |
|---|---|
| **HTML** | Page structure for all website sections, responsive layout, loading screen markup. |
| **CSS** | Styles for sections/components, responsive breakpoints, loading screen, theme. |
| **JavaScript** | The runtime bundle (vanilla JS, vendored Three.js + custom animation runtime) that executes the IR payload: 3D scene rendering, animations, interaction logic, effects. |
| **3D scenes** | The 3D scene data: GLB/GLTF models, object transforms, cameras, lights, environment (HDR/preset), optimized with Draco/meshopt. |
| **Node graphs** | The user's node graph, **compiled to the IR** (`ir.json`). The exported site runs the graph's compiled IR — the graph itself is not re-interpreted on the web. |
| **Assets** | Textures (KTX2/basis compressed), media (images, videos), all referenced by the manifest. |
| **Animations** | The compiled animation data from the document: the custom Animation Core's timeline/keyframe definitions (serialized through the IR), executed by the bundled custom animation runtime. |
| **Interaction logic** | Input capture and the compiled input → effect → output wiring from the graph (mouse, scroll, click, time, etc.). |
| **Loading experience** | The loading screen covering initial load, per the quality preset. |
| **Manifest** | Asset inventory with compression applied, lazy-load map, IR version, quality preset, and deployment checklist. |

## 3. Export Architecture

```
Project document (document model + node graph)
        │
        ▼
IR compiler: graph → typed, dependency-ordered IR
        │
        ▼
Codegen: IR → static bundle
   ├── index.html
   ├── styles (CSS, responsive)
   ├── runtime bundle (vanilla JS + vendored Three.js + custom animation runtime)
   ├── ir.json (the compiled node graph / IR payload)
   ├── assets/  (GLB/GLTF, textures, media — optimized)
   └── manifest (asset list, lazy-load map, quality preset)
        │
        ▼
Validation report → user's destination folder
```

**Stages:**

1. **Compile** — lower the node graph and document into IR (the same compilation the preview uses).
2. **Codegen** — emit HTML/CSS/JS from IR templates. Codegen is treated as a **tested compiler**: unit tests per generator, snapshot tests of generated output, browser validation of generated sites.
3. **Asset pipeline** — copy and optimize assets (see §5).
4. **Bundle** — assemble the static output directory with the manifest.
5. **Validate** — run the export through automated checks (parity suite + validation report).

## 4. Exported Site Runtime

- **No React.** Exported sites are plain static HTML/CSS/JS — no framework, no build step, no server.
- Runtime = vendored **Three.js** (GLB/GLTF loading, PBR, HDR) + the **project's animation runtime**, executing the `ir.json` payload.
- **Animation runtime note (Decision 1 — resolved, approved 2026-11-30):** the exported runtime uses the **custom animation runtime** (Web Animations API + rAF + scroll/pointer hooks) — the same runtime as the editor preview, keeping the one-runtime/two-host parity principle. GSAP is not used anywhere in the product (license restriction verified in `PHASE1_RESEARCH_REPORT.md` §2).
- The runtime is **self-contained**: no CDN dependencies, no environment requirements, works from any static file host or even `file://` for local testing.

## 5. Asset Optimization

- **Geometry:** Draco / meshopt compression for GLB/GLTF geometry.
- **Textures:** KTX2/basis compression; appropriate max resolutions by device class.
- **Media:** images/videos optimized to web-safe formats with size budgets.
- **Manifest:** every asset is listed with its load strategy (eager / lazy).
- Optimization is part of the export spec, not a post-hoc manual step. Budgets are enforced by the validation report (exact budget values set in Phase 22 — see `ARCHITECTURE.md` §10, decision #7).

## 6. Loading & Performance

- **Lazy loading:** 3D scenes and heavy media load on demand based on the section entering the viewport.
- **Loading screen:** an explicit loading experience covers initial load; it is generated as part of the export.
- **Quality presets:** low / medium / high presets (particle counts, texture resolution, effects enabled) apply in both the app and the export.
- **Compatibility:** WebGL2 baseline with feature detection and graceful degradation; **WebGPU as an opt-in enhancement** where available (Phase 22) — never a hard requirement.
- **Performance budgets** (Phase 22): page weight, initial load, per-frame cost, particle counts. Budgets are test criteria, not aspirations.

## 7. Static Website Deployment Requirements

The first export target is a **static website**. Requirements:

1. **Plain static output.** The export is a directory of files — no server runtime, no build step on the host, no environment variables, no backend.
2. **Hosting targets:** Hostinger, Netlify, Vercel, GitHub Pages — and any other standard static host.
3. **No external dependencies at runtime.** Everything (runtime JS, assets) is bundled locally; no CDN calls are required.
4. **Relative paths.** All internal references use relative paths so the site works regardless of the deployment domain or sub-path.
5. **Verification requirement:** at the Phase 21 gate, the export must be **deployed to at least one real host** and confirmed working (`ROADMAP.md` Phase 21 exit criteria).

## 8. Export Validation Report

Every export produces a report covering:

- IR version and compilation status (warnings/errors from validation).
- Asset inventory with compression applied and resulting sizes.
- Performance budget summary vs. targets.
- Parity check status (preview-vs-export comparison for the graph in the project).
- Deployment readiness checklist (static directory, no missing references, manifest valid, relative paths, no external runtime dependencies).

The report is shown to the user at export time and is part of the phase acceptance evidence.

## 9. Versioning

- The IR has a **version**; exports record the IR version they were generated with.
- Old exports keep rendering: the exported runtime understands the IR versions it was built for, and the compiler refuses to downgrade silently — incompatible version changes are reported, never silently mis-exported.
- Project documents carry the document-schema version; loading applies migrations (see `ARCHITECTURE.md` §4).

## 10. Implementation status (Phases H and I, implemented)

**Pipeline as built.** This differs from §3: there is no IR compiler yet.

- **Pages:** `buildPageHtml` and `buildStylesheet` (`src/export/siteHtml.ts`) produce semantic HTML from the document. The stylesheet has the theme, per-element rules and real media queries (tablet ≤ 834 px, mobile ≤ 390 px). Text is escaped and links and media are sanitized.
- **Runtime:** a bundled runtime `runtime.js` (`src/export/runtime/main.ts`, an IIFE including Three.js, built by `build-tools/runtimeBundle.ts`) reads the embedded document JSON. It then runs the **same** `SceneRuntime`, `SceneGraph` and `Player` code as the editor and Preview. This is parity by shared code rather than by compiled IR.
- **Preview** (`src/workspaces/preview/`) renders the same HTML in an iframe in desktop, tablet, mobile and full-screen modes.
- **Packages:** static site, project package (also importable) and asset package. Layouts are in `docs/PROJECT_FORMAT.md`.

**Validation** (`validateForExport`):
- **Errors block the static export:** reference issues, missing asset bytes, all pages empty, duplicate slugs.
- **Warnings:** empty page, missing alt text, video without a source, empty scene, no lights, assets over 10 MB.
- The report lists every file with its size.

**Not implemented yet** (§5–6):
- Asset optimization (image re-encoding, KTX2, Draco) and minification beyond the Vite build of the runtime.
- Code splitting of the exported runtime (≈730 kB minified, ≈188 kB gzip, included only when a page has a 3D section).
- Performance budgets.

**Tests:**
- `src/export/export.test.ts`: ZIP, HTML/CSS, escaping, validation, packages, and the real runtime bundle executing in jsdom.
- `src/workspaces/export/ExportWorkspace.test.tsx`: workflow 5 through the UI.
- `src/export/projectPackage.test.tsx`.
- `src/runtime/player/player.test.tsx`.
