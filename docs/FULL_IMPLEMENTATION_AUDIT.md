# FULL_IMPLEMENTATION_AUDIT.md — NODEWEB full-application mission

Audit date: 2026-11-30, on `main@2f91982` (branch `arena/73d2adff-webnode`).

> **Gate waiver (user decision, 2026-11-30):** the user waived gate D7 and the per-phase approval gates **for this mission**, and chose roadmap order. Implementation proceeds on this branch only; nothing is merged without approval. The native Windows / Tauri verification (D7) is still owed: this sandbox has no Windows, no Rust toolchain and cannot run `cargo test` or `pnpm tauri build`.

## 1. Current architecture (verified)

| Layer | State | Files |
|---|---|---|
| Desktop shell | Tauri 2.13. Rust commands: native open/save dialogs, read/write project file (authorized paths only), recent-projects index. Webview has no fs permission (TD-018). | `src-tauri/src/{lib,projects}.rs`, `capabilities/default.json` |
| Document model | Schema **v1**, versioned, migration v0→v1, structural validation + reference checks. | `src/core/document/*` |
| State | `documentStore` (document, snapshot undo/redo with no-op detection, dirty tracking, file ops), `sessionStore` (workspace, single selection, density, dialogs), toast/prompt stores. | `src/core/store/*`, `src/core/history/*` |
| Persistence | Backend interface; Tauri backend (Rust commands) and browser backend (IndexedDB, memory fallback in jsdom). | `src/core/persistence/*` |
| Shell UI | Top bar with 8 workspace tabs, left rail, right dock (Properties / Outline / Assets), bottom dock, status bar, dialogs, toasts, shortcuts (Ctrl+N/O/S/Shift+S/Z/Y), close guard. | `src/shell/*`, `src/ui/*` |
| Workspaces | Dashboard works (create/open/recent). **Canvas, 3D, Node Editor, Timeline, Assets, Preview and Export are honest empty states.** Properties has only a no-selection state. | `src/workspaces/*` |
| Node Lab | Isolated library: 28 nodes, typed ports, param validation, deterministic compiler + runtime, serialization, 509 tests. No sink/output or 3D nodes. | `node-lab/` |
| AI Lab | Isolated prompt → validated Node Lab graph: analyzer, planner, providers (mock / Ollama / OpenAI-compatible), validator, repair (≤ 3), 121 tests. | `ai-lab/` |
| Tests | Root Vitest 175 tests (document, persistence, history, shortcuts, shell, dialogs, dashboard). Playwright config + e2e folder exist; there is no browser in this sandbox (CDN blocked). | `src/**/*.test.*`, `e2e/` |

## 2. Completed vs missing

| Area | Completed | Partial | Missing |
|---|---|---|---|
| Project management | new, open, save, save as, recent, rename, unsaved guard | — | duplicate, delete, autosave, recovery |
| Undo/redo | snapshot history for document edits | — | gesture edits (one undo step per drag) |
| Node editor | (Node Lab engine) | — | whole editor UI, app-side 3D/output nodes, document ↔ engine bridge |
| 3D | — | v1 types for objects/cameras/lights | renderer, gizmos, materials, lights, cameras |
| Assets | — | — | import, storage, library, GLB |
| Timeline | — | v1 tracks/keyframes types | editor, playback, easing engine |
| Interactions / scroll | (Node Lab input nodes) | — | object picking, preview input, scroll runtime |
| Website builder | — | v1 sections type | elements tree, styles, responsive, canvas |
| Preview / export | — | docs only | runtime, preview, static export, validation |
| AI | (AI Lab) | — | in-app assistant, apply with approval |

## 3. Reusable systems (used, not duplicated)

- **Node Lab** is the graph engine (definitions, compile, runtime, validation). The app adds only nodes the lab lacks (scene sinks, object picking, boolean, delay) as modular files using the same `defineNode` contract, and registers them next to the lab nodes.
- **AI Lab** is used through its public API (`generateGraph`, `buildCatalog`, providers) with the app registry as catalog.
- Existing document store / history / persistence / shell / dialogs / toasts are extended, not replaced.

## 4. Technical problems found

1. Model v1 cannot represent pages, element trees, materials, assets, or unified cameras/lights (TD-016, D4) → model **v2** with a pure, idempotent v1→v2 migration and fixture tests.
2. Snapshot history clones the whole document per edit: fine for current sizes, but drags must use gesture edits (one snapshot per gesture) to avoid hundreds of entries.
3. The browser backend stores projects in IndexedDB; binary assets must not go into the project JSON (size) → separate IndexedDB asset store keyed by asset id, plus a "project package" export carrying the assets.
4. Tauri capabilities forbid fs access from the webview; new Rust commands cannot be compiled or tested here → exports are delivered as downloaded `.zip` files (works in browsers and WebView2); no unverified Rust is added.
5. Preview/export parity: one shared runtime must drive editor preview, the Preview screen and the exported site.

## 5. Implementation strategy

Roadmap order (user choice). Each step is integrated and tested before the next.

1. **Foundation** — model v2 + migration + validation, gesture edits, multi-selection, autosave/recovery, project duplicate/delete.
2. **Node editor** (@xyflow/react) on the Node Lab registry + app nodes; live engine with debug values.
3. **3D editor** (R3F + Drei) — objects, materials, lights, cameras, gizmos, hierarchy, inspector.
4. **Assets** — IndexedDB store, images + GLB/glTF import, thumbnails, duplicate detection.
5. **Timeline** — tracks, keyframes, easing, playback; shared animation evaluator.
6. **Interactions** — object click/hover nodes, pointer, keyboard, scroll in the shared runtime.
7. **Website builder** — pages/element tree, styles, responsive overrides, canvas.
8. **Preview** — the exported HTML itself in an iframe (true parity).
9. **Export** — static site zip (HTML/CSS/runtime JS/assets/project data), validation report.
10. **AI** — assistant panel: generate → validate → preview diff → approve → apply.
11. **QA** — tests, docs, progress file.

## 6. Dependency decisions

| Package | Version | Reason |
|---|---|---|
| three | 0.187.0 | Approved stack (renderer) |
| @react-three/fiber | 9.8.2 | Approved stack; peer `react <19.4` satisfied by 19.3.1 |
| @react-three/drei | 10.7.9 | Approved stack (OrbitControls, TransformControls, Grid, GizmoHelper) |
| @xyflow/react | 13.0.3 | Approved stack (node editor) |
| @types/three | 0.187.0 | Types |

No other runtime dependency: zip writing, easing, CSS generation and the export runtime are small in-repo modules. No GSAP.

## 7. Testing strategy

- **Unit (Vitest):** migration fixtures, validation, gesture history, node bridge (graph → scene overrides), app nodes, animation evaluator, CSS/HTML generation, zip writer, export validation, asset hashing/dup detection, AI apply/merge.
- **Component (Testing Library):** inspector edits write to the document, node palette adds nodes, timeline keyframe add/delete, asset list, canvas element tree.
- **Workflow tests** (the mission's 7 workflows) at store + runtime level in jsdom: e.g. add cube → move → save → reload; nodes → evaluate → object transform; keyframes → evaluate at time t; click interaction → rotation; scroll → camera.
- **E2E (Playwright):** only if a browser can be obtained in the sandbox; otherwise reported as not run.
