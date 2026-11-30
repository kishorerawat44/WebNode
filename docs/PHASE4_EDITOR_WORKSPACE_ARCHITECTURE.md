# NODEWEB — Phase 4: Editor Workspace Architecture (Milestone 4.1, APPROVED)

**Status:** Milestone 4.1 (planning) — **approved by the user 2026-11-30**. This is the canonical Phase 4 architecture. **Implementation has NOT started.** It is blocked by gate **D7**: Milestone 3.1R must be verified natively on Windows first (§9).

**Related documents:**
- Decisions: TD-016, TD-019, TD-020, TD-021, TD-022 in `docs/TECHNICAL_DECISIONS.md`.
- UI amendment: `docs/UI_UX_DESIGN.md` §4.0.
- Milestones: `docs/ROADMAP.md` Phase 4.

## 1. Approved decisions

| ID | Decision | Status |
|---|---|---|
| **D1** | One **Editor** screen replaces the 8 top-level workspace tabs. Canvas and 3D become **viewport modes**. Node Editor, Timeline, Assets and Validation become **panels**. Home (Dashboard), Preview and Export remain full-window **screens**. | APPROVED |
| **D2** | Workspace presets: **General, Scene Design, Animation, Node Workflow, Website Design**. They replace the Phase 2 preset names (mapping in §6). | APPROVED |
| **D3** | A **custom layout engine** on Zustand with no new dependency. `dockview` is an approved-in-principle **fallback only**. Adopting it still requires a recorded reason and explicit approval. | APPROVED |
| **D4** | **Document model v2**: pages, names, section ↔ scene links, unified cameras/lights, lock on objects. **Approved in principle as a HIGH-RISK migration.** Implementation is gated by the migration-safety requirements in §8 and TD-016. | APPROVED IN PRINCIPLE (gated) |
| **D5** | Document vs UI state separation. `visible`/`locked` live in the document and are undoable. Layout, selection, expanded tree nodes, viewport camera and tools are never in the document or undo history. | APPROVED |
| **D6** | No fake controls. Panels, tools and viewport modes for unbuilt features are not shown as working controls. In menus they appear disabled with the phase that delivers them. | APPROVED |
| **D7** | **Mandatory gate:** the user must complete the Milestone 3.1R native Windows verification (`docs/PHASE3_MILESTONE_31R_REMEDIATION_REPORT.md` §3) before **any** Phase 4 implementation. | MANDATORY |

## 2. Starting point (repository at `main@0355805`)

- **Shell:**
  - Fixed flex layout: TopBar / LeftRail / WorkspaceArea / RightDock / BottomDock / StatusBar.
  - No resizing or docking; widths are hard-coded.
  - Navigation is `sessionStore.workspace` plus the `WORKSPACES` registry. No router library; none will be added.
- **State:**
  - `documentStore` is the single source of truth: snapshot history, accurate dirty flag.
  - `updateDocument` deep-clones and builds a full content key on every edit. That is fine for discrete edits and too costly for 60 Hz gestures.
  - `sessionStore` mixes workspace, single selection, dock tab, rail, density and dialogs.
- **Reusable as-is:**
  - TopBar parts: ProjectNameField, save status, FileMenu.
  - FileDialogs, close guard, toasts, Dialog, Button, IconButton, Tabs, EmptyState.
  - The FileMenu keyboard model (to be generalised into Menu / MenuBar / ContextMenu).
- **Missing UI primitives:** Tree, Splitter, Tooltip, Popover, Number / Vector3 / Toggle / Select / Color fields.
- **Not installed yet:** Three.js, R3F, Drei, @xyflow/react. Each is added in its own phase (5, 8), not in Phase 4.
- **Document model v1 cannot express the target hierarchy:** no pages, no names, no section ↔ scene link, cameras/lights duplicated (`ObjectType` plus separate collections), no `locked` on objects, untyped `section.children`.
- **Window:** minimum 1280×800. Tauri `dragDropEnabled` defaults to on, which breaks HTML5 drag-and-drop on Windows (confirmed in Tauri 2.13 `tauri-utils/src/config.rs`).

## 3. Layout

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ ⬡ NODEWEB  File Edit View Workspace │ Project ✎  Saved   [General][Scene Design]      │
│                                     │ [Animation][Node Workflow][Website Design]       │
│                                     │                    ↶ ↷   ▶ Preview  ⇪ Export  ⚙   │
├──┬──────────────┬──────────────────────────────────────────────────┬───────────────────┤
│T │ HIERARCHY    │ VIEWPORT   [Design | 3D Scene | Preview]         │ INSPECTOR         │
│O │ ▾ Website    │                                                  │ header · filter   │
│O │  ▾ Home      │              main viewport (largest)             │ ▸ Transform       │
│L │   ▾ Hero 👁🔒 │                                                  │ ▸ …only relevant  │
│S │     Camera   │                                                  │   sections        │
│  ├──────────────┴──────────────────────────────────────────────────┴───────────────────┤
│  │ [Node Editor] [Timeline] [Assets] [Validation]          bottom workspace ⌃  ⤢      │
├──┴────────────────────────────────────────────────────────────────────────────────────┤
│ STATUS BAR                                                                             │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

**Default sizes:**
- Tool strip 44 px, Hierarchy 240 px, Inspector 300 px, bottom workspace 240 px.
- At 1280×800 the viewport is about 690 × 480 px.
- Presets must fit this size. The release valves are collapse-to-strip, maximize-panel and Compact density.

**Top bar:**
- Menu bar: File, Edit, View, Workspace.
- Project name and save status.
- Preset tabs.
- Undo/Redo, Preview (Ctrl+P), Export (Ctrl+E), ⚙ Settings.
- Project settings go under File → Project Settings… (added when there are project settings to edit).

**Viewport modes:** one viewport panel per layout; the mode is per-viewport UI state.

| Mode | Purpose | Renderer | Delivered |
|---|---|---|---|
| Design | Website canvas: pages, sections, breakpoints, guides. 3D sections render their scene inline. | DOM + shared 3D renderer | Host in Phase 4; canvas in Phase 17 |
| 3D Scene | The selected 3D section's scene: editor camera, grid, gizmos, camera frustums | R3F (single canvas) | Phase 8 |
| Preview | The page running live inside the viewport, read-only | Export runtime | Phases 12 / 22 |

- Selection carries over between modes when it makes sense (a scene object selects its parent section in Design).
- Double-clicking a 3D section in Design enters 3D Scene mode for that section; Esc returns.
- A mode button appears only once that mode works (D6).

## 4. Component architecture

```
App
├─ AppServices            shortcuts · close guard · toasts · file dialogs · prompts (existing)
└─ ScreenSwitch           session.screen: home | editor | preview | export
   ├─ HomeScreen          existing Dashboard
   ├─ EditorScreen        composes only — owns no state
   │  ├─ TopBar           MenuBar · ProjectNameField · SaveStatus · PresetTabs · History · Preview · Export · Settings
   │  ├─ ToolStrip        tool registry, filtered by context
   │  ├─ LayoutRoot       renders the layout tree
   │  │  ├─ SplitView → Splitter
   │  │  └─ PanelStack → PanelFrame → PanelSlot (keep-alive portal) → ErrorBoundary + Suspense → Panel
   │  └─ StatusBar        existing
   ├─ PreviewScreen       existing host
   └─ ExportScreen        existing host
```

**Registries:** plain data, so the editor never becomes one monolithic component.

| Registry | Entry (sketch) | Used by |
|---|---|---|
| Panels | `{ id, title, icon, load, singleton, required, minSize, defaultRegion, availability }` | LayoutRoot, View menu, presets |
| Commands (TD-020) | `{ id, label, shortcut?, scope, isEnabled(ctx), disabledReason(ctx), run(ctx) }` | Menus, shortcuts, context menus, toolbar |
| Tools | `{ id, icon, label, shortcut, contexts, isAvailable(ctx) }` | ToolStrip, viewport |
| Inspector sections | `{ id, title, order, appliesTo(target), component }` | Inspector |
| Hierarchy adapters | document data → tree nodes (pages, sections, scene items) | Hierarchy |

**Boundaries:**
- Feature panels stay in `src/workspaces/<feature>` to avoid churn.
- The layout engine lives in `src/editor/layout/` and knows nothing about panel contents.
- Panels communicate only through stores and commands. An ESLint `no-restricted-imports` rule enforces this.

## 5. State architecture (TD-021)

| State | Store | Persisted | Undo | In project file |
|---|---|---|---|---|
| Website, scene, animations, effects, graph; names; `visible`; `locked` | `documentStore` | `.nodeweb.json` | Yes | **Yes** |
| Selection (multiple, primary, hover) | `selectionStore` | No | No; dead ids pruned after every document change | No |
| Layout tree, active preset, collapsed/maximized, last panel location, active panel | `layoutStore` | App default + per project (TD-019) | No | **No** |
| Viewport mode, breakpoint, zoom, editor camera, grid/guides | `viewportStore` (per instance) | Per-project UI file | No | No |
| Active tool per context | `toolStore` | App preference | No | No |
| Expanded tree nodes, rename in progress | `hierarchyUiStore` | Per-project UI file | No | No |
| Screen, dialogs, settings, density | `sessionStore` (slimmed) | Density only (existing) | No | No |
| Per-frame data (pointer, gizmo drag, camera matrices) | refs / R3F internals / transient subscriptions — **never React state** | No | No | No |

**Rules:**
1. The document never holds UI state.
2. **Gesture edits:** `beginEdit(label)` → `previewEdit(mutator)` (no clone, no history) → `commitEdit()` / `cancelEdit()`. A drag, scrub or tree reorder makes exactly one undo step.
3. Selection stores ids only. Panels never cache document objects.
4. Components subscribe to narrow slices (`useShallow`, memoized derived selectors). Resizing a panel never re-renders document views.

## 6. Workspace system (TD-019)

**Layout model** (pure TypeScript, serializable, no React):

```ts
type LayoutNode =
  | { type: 'split'; id: string; direction: 'row' | 'column'; children: LayoutNode[]; sizes: number[] } // fractions
  | { type: 'stack'; id: string; panels: PanelId[]; active: PanelId; collapsed?: boolean };
interface WorkspaceLayout { version: 1; root: LayoutNode; maximized?: PanelId; lastLocation: Record<PanelId, Path> }
```

- **Operations** (pure, unit-tested): `resize`, `movePanel(panel, target, 'left'|'right'|'top'|'bottom'|'center')`, `openPanel` (returns to its last location), `closePanel`, `collapse`, `maximize`, `normalize`.
- **Invariants:** a singleton panel appears at most once; the viewport cannot be closed; minimum sizes hold; sizes sum to 1.
- **Outside the tree:** top bar, tool strip and status bar.

**Resize:**
- A custom `Splitter`: pointer capture, with transient state committed on release.
- Arrow / Shift+arrow keys, `role="separator"` + `aria-valuenow`, double-click to reset.
- Minimum sizes in px are converted to fractions through `ResizeObserver`.

**Collapse:**
- A stack collapses to its tab strip; side panels collapse to a 24 px strip.
- Maximize/restore one panel at a time.

**Docking:**
- Drag a tab → 5-zone drop overlay on the hovered stack; Esc cancels.
- Uses **pointer events**, not HTML5 drag-and-drop (Tauri/WebView2 constraint, §2).
- Floating and pop-out windows are out of scope.

**Keep-alive:** panels render into stable DOM nodes that are moved, never unmounted. The WebGL viewport and node-editor state survive layout changes.

**Presets** (built-ins are data):

| Preset | Phase 2 equivalent | Default arrangement |
|---|---|---|
| General | Full Studio | Hierarchy · Viewport · Inspector · bottom: Validation |
| Scene Design | 3D Editing | Viewport (3D Scene) large · Hierarchy · Inspector · bottom: Assets |
| Animation | Animation | Viewport top · Timeline full-width bottom · Inspector |
| Node Workflow | Node Programming | Node Editor centre · Viewport secondary split · Inspector · bottom: Validation |
| Website Design | Website Design | Viewport (Design) · Hierarchy (pages/sections) · Inspector (Responsive) |

- Panels whose feature does not exist yet are left out of the arrangements until their phase (D6).
- Each preset keeps a "current" copy that tracks your edits. Workspace → Reset Layout restores the built-in.
- Users can save, rename and delete custom presets.
- View → Panels toggles visibility. Unbuilt panels are disabled, with a tooltip naming their phase.

**Persistence:**
- Versioned JSON, validated on load: unknown panels dropped, invariants repaired, fallback to the built-in preset.
- Debounced (~300 ms), never written mid-drag.
- App default in `localStorage` under `nodeweb.layout.v1`; per-project layouts keyed by document id.
- Desktop later moves this to the app data directory through a Rust command (beside the recent-projects index).

## 7. Panel interaction

| Trigger | Flow | Effect |
|---|---|---|
| Hierarchy click | `selection.set` | Viewport highlights; Inspector shows the relevant sections; Timeline filters tracks (Phase 11); Node editor highlights bound nodes (Phase 5+) |
| Viewport click | `selection.set` | Hierarchy expands and scrolls to the item (`reveal`) |
| Inspector field | Document command, or begin/preview/commit | All views update via selectors; one undo step |
| Validation entry | `reveal(target)` | Opens/focuses the owning panel, selects, frames/scrolls |
| Asset drag (Phase 9) | Internal drag controller, typed payload, registered drop targets | A document command creates the object |
| Context menu (Rename / Delete / Duplicate / Hide / Lock) | Command registry | Same commands as menus and shortcuts |
| Keyboard focus | `layoutStore.activePanel` from focus/pointer-down in `PanelFrame[data-panel-id]` | Resolution order: text-field guard → modal guard → active panel → active tool → global |

`reveal(target)` is the single cross-panel contract. Panels never import or reach into each other.

## 8. Document model v2 — migration safety (gate for Milestone 4.6)

D4 is approved **in principle**. Milestone 4.6 may begin only when its migration test plan, covering everything below, is written and reviewed by the user.

1. **Backward compatibility:** every valid v1 file opens in the v2 app. Migration is pure, deterministic and idempotent; v2 → v2 is a no-op.
2. **Complete migration tests:**
   - Fixture files for every v1 shape: empty project, each section type, objects with parents, duplicated camera/light representations, tracks, effects, graphs, dangling references, and maximum-size documents.
   - Real files saved by 3.1R builds (browser and desktop).
   - Each fixture asserts: no data loss (every v1 value reachable in v2), names generated deterministically, ids preserved, references remapped, and v2 round-trip losslessness.
   - Property/fuzz tests on generated v1 documents.
   - Negative tests: corrupt v1, future schema, partial files.
3. **Recovery for existing projects:**
   - The original file is never modified by opening; migration happens in memory.
   - The first save of a migrated project shows a one-time notice: *"This project will be upgraded to format v2. Older NODEWEB versions cannot open it."*
   - Before that save, an automatic backup copy of the original v1 file is written: desktop through a new, explicitly scoped Rust command (sibling `*.v1-backup.nodeweb.json`); browser as a retained copy of the v1 entry.
   - If migration fails, the file is left untouched, the user gets a readable error, and the project is not opened as a damaged document.
4. **No silent downgrade:** v1 apps already refuse newer schemas (existing `migration.ts` behaviour); this is documented.
5. **Validation** (`validate.ts`) is extended to v2 before any v2 file is written.

## 9. Milestones

Each milestone is a separate PR; existing tests must stay green.

| # | Milestone | Scope | Exit criteria |
|---|---|---|---|
| — | **Gate D7** | User runs the 3.1R Windows verification (`cargo test`, `pnpm tauri build`, the 10 manual checks) and reports the result; any failures fixed first | User confirms PASS |
| 4.1 | Planning | This document, TDs, UI/UX amendment, roadmap | **Done, approved 2026-11-30** |
| **4.2** | Foundations (no visual change) | Command registry; existing shortcuts and File menu moved onto it; Edit / View / Workspace menus with real commands only; split `sessionStore` into session / selection / layout stores; screen switch | All existing unit and E2E tests pass; command-table tests |
| 4.3 | Layout engine | Pure layout model; LayoutRoot, Splitter, PanelStack, PanelFrame; keep-alive slots; panel registry with existing panels; General preset; resize + collapse | Model unit tests; E2E resize at 1280×800 and Compact; no overflow |
| 4.4 | Presets & persistence | 5 presets + tabs; save / reset / custom; per-project + default storage; View toggles; last-location restore | Survives reload; corrupt layout falls back |
| 4.5 | Docking | Tab drag with 5-zone overlay; maximize/restore | E2E drag; invariant tests |
| 4.6 | Document model v2 (**high risk**) | §8 in full | Migration test plan approved first; all §8 tests pass |
| 4.7 | Selection & Hierarchy | Multi-select; ARIA tree with expand/collapse, keyboard, filter, visibility/lock, rename, context menu, drag reorder — all undoable commands | Unit + E2E; one undo step per action |
| 4.8 | Inspector framework | Section registry; Number / Vector3 / Text / Toggle / Select / Color fields with scrubbing; real sections for existing data | Every field writes the document, undoable; only relevant sections shown |
| 4.9 | Tool strip & viewport host | Tool registry (working tools only); viewport host with a mode switcher showing only working modes | ROADMAP Phase 4 exit criteria met |

Phases 5, 8, 9 and 11 later fill the Node Editor, 3D Scene mode and tools, Assets and Timeline into the existing panels; that is when `@xyflow/react`, `three`, R3F and Drei are added.

## 10. Risks

| Risk | Mitigation |
|---|---|
| v2 migration data loss (D4) | §8 gate, fixtures, backups, never modify on open |
| Gesture edits deep-cloning the document | Gesture API (TD-021); cheaper dirty tracking later (TD-015) |
| WebGL viewport remounting when its panel moves | Keep-alive panel slots (TD-019) |
| Multiple WebGL contexts | One shared renderer; Drei `<View>`; offscreen thumbnails |
| Tauri `dragDropEnabled` breaks HTML5 drag-and-drop on Windows | Pointer-based drag-and-drop; Tauri native file drop kept for asset import |
| R3F 9.8.2 peer range `react >=19 <19.4` | Keep React pinned at 19.3.x (TD-008 note) |
| Shortcut conflicts between panels and libraries | Command registry + scoped resolver (TD-020) |
| Accessibility of the custom tree, splitter and menus | WAI-ARIA tree / separator / menubar patterns with tests |
| Little space at 1280×800 | Presets designed for the minimum window; collapse, maximize, Compact |
| Persisted layouts drifting across versions | Versioned format, validation, fallback |
| Scope creep into Phases 5 / 8 / 9 / 11 | D6; no rendering dependencies in Phase 4 |
| E2E tests coupled to workspace tabs | Keep test ids; migrate tests in the milestone that changes the UI |
| A monolithic EditorScreen | Registries + import-boundary lint; EditorScreen owns no state |
