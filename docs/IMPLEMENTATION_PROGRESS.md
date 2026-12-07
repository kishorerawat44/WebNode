# Implementation Progress — NODEWEB full application mission

Branches `arena/73d2adff-webnode` (merged in PR #8), `arena/f5393024-webnode`, `arena/12fa016b-webnode` (PR #10) and `arena/8664ed6a-webnode` (bug reports and the AI website builder). Updated 2026-11-30.

**Status meanings:**
- **TESTED:** implemented, and automated tests exercise it.
- **IMPLEMENTED:** works, but has no or partial automated coverage.
- **IN PROGRESS:** partly built.
- **NOT STARTED:** not built.
- **BLOCKED:** cannot be done or verified in this environment.

**Verification at the last run:**
- `vitest run`: 510/510 tests in 53 files pass.
- `pnpm mcp:build` passes; the built MCP server was exercised over stdio and HTTP with hand-written JSON-RPC clients.
- `tsc --noEmit`, `eslint .` and `vite build` all pass.
- **E2E (Playwright) and native Tauri/Windows were not run** (no browser and no Rust toolchain in the sandbox).

## Phase A — Foundation

| Feature | Status | Files | Tests | Limitations |
|---|---|---|---|---|
| Document model v2 + migration v0/v1→v2 | TESTED | `src/core/document/*` | `migration.test.ts` (30), `document.test.ts`, `validate.test.ts` | — |
| Editor state separate from the document | TESTED | `src/core/store/{session,editor}Store.ts` | `foundation.test.ts`, `shortcuts.test.tsx` | — |
| Central undo/redo, one step per gesture | TESTED | `src/core/store/documentStore.ts` | `documentStore.test.ts` (25), `history.test.ts`, `foundation.test.ts` | — |
| New / open / save / save as / close | TESTED | `src/core/files/fileActions.ts`, `src/shell/*` | `Shell.test.tsx`, `src/test/workflows.test.ts` | Tauri dialogs not verified natively |
| Recent, rename, duplicate, delete | TESTED | `src/workspaces/dashboard/*`, `ProjectNameField.tsx` | `Dashboard.test.tsx`, `Shell.test.tsx`, `foundation.test.ts` | — |
| Crash recovery, autosave, unsaved-changes guard | TESTED | `src/core/store/sync.ts`, `useCloseGuard` | `foundation.test.ts`, `useCloseGuard.test.tsx`, `Shell.test.tsx` | — |
| Project package import (.nodeweb.zip) | TESTED | `src/export/projectPackage.ts`, `FileMenu.tsx` | `projectPackage.test.tsx` | — |
| Toasts and context menus | TESTED | `src/core/store/toastStore.ts`, `src/ui/ContextMenu.tsx` | throughout | — |
| Resizable panels | NOT STARTED | — | — | Docks have fixed widths |
| Command palette | NOT STARTED | — | — | — |

## Phase B — Node editor

| Feature | Status | Files | Tests | Limitations |
|---|---|---|---|---|
| Node Lab engine integration (no second system) | TESTED | `src/engine/*` | `engine.test.ts` (20) | — |
| 37 nodes (28 lab + 9 app), modular files | TESTED | `node-lab/src/nodes/**`, `src/engine/nodes/**` | engine and lab tests | — |
| Palette with search and categories, drag/move, multi-select, delete, copy/paste, duplicate | TESTED | `src/workspaces/nodeeditor/*` | `NodeEditor.test.tsx` (13) | — |
| Typed connections with validation, inline params, collapse, comments | TESTED | `graphOps.ts`, `GraphNodeView.tsx`, `CommentNodeView.tsx` | `NodeEditor.test.tsx` | — |
| Zoom/pan/fit, minimap, shortcuts, context menu, persistence | TESTED | `NodeEditorWorkspace.tsx` | `NodeEditor.test.tsx` (graph save/reload) | Minimap and zoom rendering only smoke-tested in jsdom |
| Evaluation: topological order, cycles, state, triggers, time, debug values, errors, timing | TESTED | `graphController.ts`, `registry.ts` | `engine.test.ts` | — |
| Templates | TESTED | `src/engine/templates.ts` | `templates.test.ts` | — |

## Phase C — 3D editor

| Feature | Status | Files | Tests | Limitations |
|---|---|---|---|---|
| R3F viewport: persp/ortho, orbit, grid, axes, selection highlight | IMPLEMENTED | `src/workspaces/viewport/*` | `scene3d.test.tsx` (toolbar, no-WebGL fallback) | WebGL rendering is not testable in jsdom; verified manually |
| Gizmos (move/rotate/scale, snapping), duplicate, delete, group, hierarchy | TESTED | `sceneActions.ts`, `src/core/scene/sceneOps.ts` | `scene.test.ts` (15), `scene3d.test.tsx` | Gizmo dragging needs WebGL; the ops are tested |
| Primitives, text, models | TESTED | `factory.ts`, `sceneGraph.ts` | `scene.test.ts` | — |
| Materials: colour, metalness, roughness, opacity, emissive, texture, normal map, UV | TESTED | `sceneGraph.ts`, `ObjectProperties.tsx` | `scene.test.ts`, `scene3d.test.tsx`, `workflows.test.ts` | — |
| Lights (5 types) with shadows | TESTED | `sceneGraph.ts` | `scene.test.ts` | — |
| Cameras: FOV, near/far, presets, active camera, keyframes | TESTED | `sceneGraph.ts`, `viewportView.ts` | `scene.test.ts`, `Timeline.test.tsx` | — |
| Drag-to-scrub number fields (label or field; 3 px threshold, click to type, Shift ×10 / Alt ×0.1, one undo step per drag) and Scale lock (proportional X/Y/Z, editor-wide, not saved) | TESTED (jsdom) | `src/ui/scrub.ts`, `src/ui/fields.tsx`, `ObjectProperties.tsx`, `sceneActions.ts` | `scrub.test.tsx` (6) | Also on node params, keyframe value and element motion delay/duration. Timeline duration/fps, keyframe time and export settings are type-only. Not tried with a real mouse yet |

## Phase D — Assets

| Feature | Status | Files | Tests | Limitations |
|---|---|---|---|---|
| PNG, JPG, WebP, SVG, GLB, glTF import via picker and drag and drop | TESTED | `src/core/assets/*` | `assets.test.ts`, `scene3d.test.tsx` | glTF with external files is refused |
| Library: thumbnails, metadata, search, delete/replace, dedup, size | TESTED | `src/workspaces/assets/*` | `assets.test.ts`, `scene3d.test.tsx` | — |
| GLB hierarchy and animation clips | TESTED | `sceneGraph.ts`, `assetRuntime.ts` | `scene.test.ts` (clip playback) | Clips are not synced to the timeline |

## Phase E — Timeline

| Feature | Status | Files | Tests | Limitations |
|---|---|---|---|---|
| Ruler, playhead, play/pause/stop, scrub, speed, duration, fps | TESTED | `src/workspaces/timeline/*` | `Timeline.test.tsx` (6) | — |
| Tracks; keyframe add (button or lane double-click), select, move, delete | TESTED | `timelineActions.ts`, `trackOps.ts` | `Timeline.test.tsx` | — |
| Easings and loop | TESTED | `src/core/animation/*` | `Timeline.test.tsx` | No curve editor |
| Animates transform, camera, material, light, visibility, opacity | TESTED | `properties.ts`, `sceneRuntime.ts` | `Timeline.test.tsx`, `scene.test.ts` | Colours only through nodes |
| Docked Timeline (bottom panel under Canvas, 3D, Node Graph and Assets; Timeline/Validation tabs, collapse, resize) | TESTED (jsdom) | `src/shell/BottomDock.tsx`, `sessionStore.ts` | `BottomDock.test.tsx` (5), `Shell.test.tsx` | The Canvas shows 3D sections as placeholders, so the timeline animation is visible in the 3D view (and Preview), not on the Canvas. Website motion is not on the timeline. Dock size is not remembered between sessions |

## Phase F — Interactions

| Feature | Status | Files | Tests | Limitations |
|---|---|---|---|---|
| Click, hover, pointer, drag, keyboard, scroll, timer inputs | TESTED | `appInput.ts`, `editorRuntime.ts`, `player.ts` | `engine.test.ts`, `player.test.tsx` | — |
| click → trigger → random → smooth → rotation | TESTED | templates, engine | `engine.test.ts`, `templates.test.ts` | — |
| scroll → map range → camera | TESTED | templates, engine | `engine.test.ts`, `player.test.tsx` | — |
| Play mode in the viewport, simulated scroll, stop/reset | TESTED | `ViewportToolbar.tsx` | `scene3d.test.tsx` | — |

## Phase G — Website builder

| Feature | Status | Files | Tests | Limitations |
|---|---|---|---|---|
| Pages, sections, containers, text, headings, images, buttons, links, nav, cards, 3D sections, video, spacers | TESTED | `src/website/*`, `src/workspaces/canvas/*` | `website.test.tsx` (9) | Video by URL only |
| Flex/grid, spacing, typography, desktop/tablet/mobile overrides | TESTED | `styleKeys.ts`, `ElementProperties.tsx` | `website.test.tsx` | — |
| Style scrubbing: single-number values (px, %, em, rem, vh, vw, unitless) drag on label or field; padding/margin as Top/Right/Bottom/Left boxes | TESTED (jsdom) | `src/website/cssNumber.ts`, `StyleInputs.tsx` | `cssNumber.test.tsx` (6) | Sides are stored as the existing `padding`/`margin` shorthand (no new style keys). Values such as `auto`, `calc()`, gradients and shadows stay text; a shorthand that can't be split (`calc()`, `var()`) stays one text field |
| Site theme | TESTED | `SiteThemeSection.tsx`, `themeVars.ts` | `website.test.tsx`, `motion.test.ts` | Theme colours are CSS variables (`var(--nw-accent)`, `--nw-text`, `--nw-bg`) usable in element styles |
| Element motion: entrance (fade/slide/zoom/blur), loop (float/pulse/sway), on load or on scroll, delay/duration, reduced-motion aware | TESTED | `src/website/motion.ts`, `MotionSection.tsx`, `siteHtml.ts` | `motion.test.ts` (6), `website.test.tsx` | Pure CSS. Scroll trigger needs `animation-timeline` support (Chromium/WebView2, Safari 26+); otherwise it plays on load. Not shown on the editing canvas |
| Drag-and-drop reordering on canvas/outline | NOT STARTED | — | — | Reorder with buttons or Alt+↑/↓ |

## Phase H — Preview

| Feature | Status | Files | Tests | Limitations |
|---|---|---|---|---|
| Preview from real data: desktop, tablet, mobile, full screen | IMPLEMENTED | `src/workspaces/preview/*`, `siteHtml.ts`, `player.ts` | `player.test.tsx`, `PreviewWorkspace.test.tsx` (hint when the page has no 3D Scene element), export tests (same HTML) | The iframe player needs WebGL (not testable in jsdom). The iframe has no `sandbox` attribute |

## Phase I — Export

| Feature | Status | Files | Tests | Limitations |
|---|---|---|---|---|
| Static HTML/CSS/JS + assets + runtime | TESTED | `src/export/*`, `build-tools/runtimeBundle.ts` | `export.test.ts` (the real runtime runs in jsdom), `ExportWorkspace.test.tsx` | No asset optimization. Runtime ≈730 kB minified |
| Project package and asset package | TESTED | `exportSite.ts` | `export.test.ts`, `projectPackage.test.tsx` | — |
| Validation: errors, missing assets, warnings, sizes | TESTED | `validateForExport` | `export.test.ts`, `ExportWorkspace.test.tsx` | — |
| Downloads in Tauri | BLOCKED | `src/core/download.ts` | — | Not verified on Windows |

## Phase J — AI

| Feature | Status | Files | Tests | Limitations |
|---|---|---|---|---|
| Assistant panel, full pipeline from intent to apply | TESTED | `src/ai/assistant.ts`, `src/workspaces/assistant/AssistantPanel.tsx` | `assistant.test.ts` (7), `AssistantPanel.test.tsx` (4) | Add/replace only, no in-place edits |
| AI services: catalog of 27 (6 local, 19 cloud incl. OpenAI, Anthropic native, Gemini, OpenRouter, Groq, Mistral, DeepSeek, xAI, Azure; custom; mock), per-service keys, model list, connection and tool-calling tests | TESTED (mocked HTTP) | `src/ai/providers.ts`, `src/ai/aiSettings.ts`, `src/agent/chatClient.ts`, `src/workspaces/assistant/AISettingsSection.tsx`, `ai-lab/src/providers/*` | `providers.test.ts` (10), `assistant.test.ts`, `chat.test.ts`, `ChatPanel.test.tsx`, `ai-lab/tests/providers.test.ts` | No real service was called from the sandbox. Desktop: CORS of each cloud service unverified; a native HTTP path (tauri-plugin-http) is not built |
| Agent tools (25 validated read/write tools over the document, incl. `set_theme`, `build_website`, `animate_object`, `add_interaction`, `list_assets`, imported models with `fitSize`/clips, textures) | TESTED | `src/agent/tools.ts`, `src/agent/schema.ts` | `tools.test.ts` (11), `siteTools.test.ts` (9), `assetTools.test.ts` (4) | No asset import (shared/MCP), effects, colour keyframes or element reordering. `onGround` ignores rotation |
| Chat attachments and vision (📎/drop/library picker; images and GLB/glTF into the Assets library; images sent to vision models ≤1024 px; .txt/.md/.csv/.json/.html/.docx/.pdf → text; retry without images for text-only models; model bounds at import) | TESTED (jsdom, mocked HTTP, real mammoth/pdf.js on fixtures) | `src/workspaces/chat/attachments.ts`, `src/agent/documentText.ts`, `src/agent/chatClient.ts`, `src/agent/chat.ts`, `src/core/assets/modelBounds.ts`, `src-tauri/tauri.conf.json` (`dragDropEnabled: false`) | `ChatAttachments.test.tsx` (3), `chatVision.test.ts` (8), `documentText.test.ts` (6), `modelBounds.test.ts` (5) | Not run with a real vision model. Canvas downscaling and the pdf.js worker are untested in a real browser/webview. Drop in the Tauri window on Windows unverified. .docx/.pdf give text only (no embedded pictures); scanned PDFs are refused |
| AI website builder in Chat (prompt or pasted content → pages, responsive layout, motion, 3D hero, animations, interactions, images) and Chat-only web tools (`search_images` via Openverse + Wikimedia Commons, `import_image`, `search_wikipedia`) | TESTED (scripted model, mocked HTTP) | `src/agent/chat.ts`, `src/agent/webTools.ts`, `src/workspaces/chat/ChatPanel.tsx`, `src-tauri/tauri.conf.json` | `webTools.test.ts` (10), `ChatPanel.test.tsx` (8) | Live Openverse/Wikimedia/Wikipedia calls and their CORS in the webview were not verified (unreachable from the sandbox). No 3D model download; 3D comes from primitives. Build quality depends on the model |
| Bug reports (error log, global capture, error boundaries, redacted report: copy, .md, .json) | TESTED | `src/diagnostics/*`, `TopBar.tsx`, `Shell.tsx`, `main.tsx` | `diagnostics.test.tsx` (7), `ChatPanel.test.tsx` | Session-only log, nothing is sent automatically. See `docs/BUG_REPORTS.md` |
| Chat bot (tool calling, one undo step per reply, edits on/off, stop, concurrent-edit protection, top-bar AI Chat button, MCP config panel) | TESTED (mock and scripted providers) | `src/agent/chat.ts`, `src/agent/chatClient.ts`, `src/workspaces/chat/ChatPanel.tsx`, `src/workspaces/chat/McpConnectInfo.tsx` | `chat.test.ts` (12), `ChatPanel.test.tsx` (8) | No streaming. Real Ollama/LM Studio/OpenRouter not exercised in the sandbox |
| MCP server (stdio and Streamable HTTP, protocol 2024-11-05 … 2025-11-25) | TESTED | `src/agent/mcp/*`, `vite.mcp.config.ts` | `mcp/server.test.ts` (8) | Tools only (no resources/prompts). Edits the project file; the open editor does not live-reload. Real MCP clients not exercised |

## Phase L — Presets and templates (ROADMAP Phase 23, first slice)

| Feature | Status | Files | Tests | Limitations |
|---|---|---|---|---|
| Preset library: 14 sections, 8 3D presets, 5 interactions; each apply is validated and is one undo step | TESTED | `src/presets/*` | `presets.test.ts` (13) | Built-in presets only; you cannot save your own yet |
| Presets rail with drag-and-drop onto the Canvas (before/after a section), the 3D viewport (ground point under the cursor, or the object for interactions) and the node graph (at the drop point, or the target dialog), plus a + fallback | TESTED (jsdom) | `src/shell/PresetLibrary.tsx`, `src/shell/LeftRail.tsx`, `WebsiteCanvas.tsx`, `Viewport3D.tsx`, `viewportDrop.ts`, `ViewportCanvas.tsx`, `NodeEditorWorkspace.tsx` | `presetsUi.test.tsx` (9), `Shell.test.tsx` | Real HTML5 drag-and-drop (browser, Tauri on Windows) and the WebGL ground/object probe are not verified |
| NOVA Orb demo project from New Project: 10 pages, 3D hero, 12 s timeline loop, hover and scroll interactions, 10 bundled JPGs (1.2 MB) | TESTED | `src/presets/demo/*`, `NewProjectDialog.tsx`, `fileActions.ts`, `documentStore.ts` (`createProject(name, build?)`), `src-tauri/tauri.conf.json` (`connect-src 'self'`) | `presets.test.ts`, `presetsUi.test.tsx` | Visual result not checked in a browser. Images are AI-generated. The demo builder is lazy-loaded; the presets add about 63 kB (19 kB gzip) to the main chunk |

## Lighting & Glow library (approved 2026-11-30, `docs/LIGHTING.md`)

| Feature | Status | Files | Tests | Limitations |
|---|---|---|---|---|
| Baked lightmaps (uv1, intensity), LED / glow patterns, reflective planes, area lights | TESTED (jsdom) | `src/runtime/three/{lighting,sceneGraph}.ts`, `ObjectProperties.tsx` | `lighting.test.ts`, `scene3d.test.tsx` | No reflection blur (resolution only). Area lights cast no shadows. Visual result not checked in a browser |
| Glow (bloom), fog modes, height fog, exposure in the editor, Preview and export | TESTED (jsdom) | `lighting.ts`, `player.ts`, `ViewportCanvas.tsx`, `SceneEnvironmentSection.tsx`, `sceneActions.ts` | `lighting.test.ts`, `player.test.tsx`, `scene3d.test.tsx` | The WebGL output (bloom, fog shader) is unverified without a browser |
| Lighting presets (6), AI `set_scene_settings` glow/fog, area light in the toolbar and AI tools, keyframes for area size and lightmap intensity | TESTED | `src/presets/lighting.ts`, `PresetLibrary.tsx`, `Viewport3D.tsx`, `src/agent/tools.ts`, `src/runtime/properties.ts` | `lighting.test.ts`, `tools.test.ts` | — |
| Schema v3 (optional lighting fields) with the v2 → v3 migration | TESTED | `types.ts`, `migration.ts`, `validate.ts`, `documentStore.ts`, `browserBackend.ts` | `lighting.test.ts`, `foundation.test.ts` | — |
| Zip import (meshopt, texture matching) and the Atrium demo | NOT STARTED | — | — | Needs the Atrium site zip re-uploaded |

## Phase K — QA

| Item | Status | Notes |
|---|---|---|
| Unit, component and integration suites | TESTED | 510 tests in 53 files |
| Workflows 1–7 | TESTED | Coverage per workflow is in `docs/TESTING.md`. 1 and 3 run end to end through stores, file actions and the backend (`src/test/workflows.test.ts`) |
| Playwright E2E | BLOCKED | Specs in `e2e/`, updated but not run (browser download blocked) |
| Native Windows/Tauri | BLOCKED | No Rust toolchain or Windows in the sandbox |
| Performance | IMPLEMENTED | Resources are disposed (`SceneGraph.dispose`, tested). GLTFLoader, the assistant and the runtime are lazy. The main chunk is ≈1.37 MB (414 kB gzip; it was 1.31 MB / 395 kB before the presets), ViewportCanvas is 236 kB and three.js is a shared 365 kB chunk |

## Known bugs and risks

- **Asset bytes:** they live in the webview's IndexedDB. Clearing app data loses them, unless a project package was exported.
- **Exported sites** need to be served over HTTP; `file://` blocks `fetch` of models.
- **Effects** (`doc.effects`) are stored but have no UI or runtime.
