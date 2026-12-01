# UI_UX_DESIGN.md — NodeWeb Interface Design

**Phase:** Phase 2 — Complete UI/UX Design
**Status:** Delivered 2026-11-30 — awaiting user approval. **No application code written.**
**Audience:** AI development agent implementing Phase 3–4 (workspace shell, panels) and all UI phases. This document is a design specification, not permission to begin implementation; phase gates in `AGENTS.md` remain authoritative.

> **Rule from `AGENTS.md`:** every control defined here must later be bound to the document model and actually work. This document specifies purpose and interaction for every major control — no fake buttons, no placeholder UI.

---

## 1. Design Principles

1. **One unified workspace, not mode chaos.** Users stay in a single persistent shell; workspaces are regions of the same canvas, not separate applications. The node graph is always reachable and always part of the picture.
2. **Visual-first, code-free.** Every action is discoverable through icons, labels, and direct manipulation. A designer with zero coding knowledge must never need a manual for core tasks.
3. **Calm precision.** Studio-dark, low-noise, high-contrast where it matters (selection, connections, playback). Precision tools (viewport, timeline, node editor) get dense, professional layouts; browser-like surfaces (website canvas, preview) stay lighter.
4. **Node-first identity.** The node graph is the product's signature surface — it must be the most polished, satisfying interaction in the app.
5. **Consistent, not copied.** One design system, one interaction language across all workspaces.
6. **Live feedback.** Preview is one click away from any state; every change has a visible, immediate response.

## 2. Interface Inspiration Study

Study of the reference products — **what to take, what to leave, and why** (NODEWEB must have its own identity; nothing is copied directly):

| Reference | What we learn | What we take | What we deliberately do NOT copy |
|---|---|---|---|
| **Blender** | Dense, professional dark tooling; modal tool system; gizmo-based transforms; top bar + sidebars. | Dark studio aesthetic; gizmo interaction model; persistent toolbars; frame-selected behavior. | Modal tool-switching ("T/G/R" modes) — too disruptive for a mixed 2D/3D/node workflow; the top bar layout. |
| **Unreal Engine Blueprint** | Node graph semantics; execution flow visualization; clear category coloring. | Node category coloring; the "wire = data flow" mental model; execution feedback on edges. | The graph's heavy, engine-tool chrome and its game-oriented palette. |
| **Houdini** | Procedural node philosophy; parameter panels per node; sub-network grouping. | Node groups as containers; parameter-panel pattern for node editing; procedural mindset. | The raw, technical parameter density; we wrap it in a calmer, designer-friendly layer. |
| **Spline** | Friendly 3D-for-web UX; inline 3D in a web context; approachable camera controls. | Approachable viewport controls; the idea that 3D sits inside the website, not beside it. | The toy-like playful styling; we go professional-studio instead. |
| **Framer** | Website canvas as a design surface; component-based sections; direct visual editing. | Website canvas metaphor; section/component model; responsive breakpoint switcher. | The code-panel hybrid; we keep all code hidden. |
| **Webflow** | Layout/breakpoint UX; clean design-surface interaction; export-to-host mental model. | Breakpoint switching; clean selection/inspection; the "design surface + properties" split. | Webflow's specific canvas conventions and its design entirely. |

**NODEWEB identity statement:** *A studio-dark, node-centric workspace where 3D, website, animation and effects are built on one unified canvas — precise like a 3D tool, approachable like a website builder, and always driven by visible, connectable nodes.*

## 3. Design System

### 3.1 Colors (dark studio theme)

| Token | Value | Usage |
|---|---|---|
| `bg-canvas` | `#0D0E12` | App background (deepest) |
| `bg-panel` | `#15171E` | Panels, docks, top bar |
| `bg-elevated` | `#1C1F28` | Cards, nodes, inputs, toolbars |
| `bg-hover` | `#262A35` | Hover surfaces |
| `bg-active` | `#2F3441` | Active/selected surfaces |
| `border` | `#2A2E3A` | Panel/input borders |
| `border-strong` | `#3A4152` | Selected borders, dividers |
| `text-primary` | `#E8EAF0` | Primary text |
| `text-secondary` | `#A7ADBA` | Secondary text, labels |
| `text-muted` | `#6E7585` | Muted text, placeholders, disabled |
| `accent` (primary) | `#22D3EE` (cyan) | Primary actions, selection, focus, brand |
| `accent-press` | `#0EA5B7` | Pressed accent |
| `accent-soft` | `rgba(34,211,238,0.14)` | Accent tints, selected node outlines |
| `success` | `#34D399` | Success states, valid connections |
| `warning` | `#FBBF24` | Warnings, pending states |
| `danger` | `#F87171` | Errors, delete, invalid connections |
| **Node category colors** | | |
| Input | `#22D3EE` cyan | Input nodes |
| 3D | `#8B9CFF` violet | 3D nodes |
| Animation | `#FBBF24` amber | Animation nodes |
| Effects | `#F472B6` pink | Effect nodes |
| Logic | `#34D399` green | Logic nodes |
| Output | `#FB923C` orange | Output nodes |

Rules: accent is never used for decoration; category colors appear only on node headers, palette entries, and port dots. Text always meets contrast standards on the dark surfaces.

### 3.2 Typography

| Token | Font | Size / Weight | Usage |
|---|---|---|---|
| `display` | Inter | 16 / 600 | Workspace titles, panel headers |
| `body` | Inter | 14 / 400 | Default UI text |
| `small` | Inter | 12 / 400 | Labels, captions, timeline ticks |
| `numeric` | JetBrains Mono | 13 / 500 | Numeric values, timecodes, coordinates, generated-code views |
| `node-name` | Inter | 13 / 600 | Node headers |

### 3.3 Spacing, radius, elevation

- **Spacing scale (4 pt grid):** 4 / 8 / 12 / 16 / 24 / 32 / 48 / 64.
- **Radius:** 4px (inputs, buttons), 6px (cards, panels), 8px (dialogs, nodes).
- **Elevation:** 1px borders + subtle shadow on floating elements (palette, menus, dialogs); panels are border-separated, not shadowed.
- **Density (implemented 3.1R):** Settings → Density offers **Comfortable** (default, 4 px spacing unit) and **Compact** (3.5 px unit — tighter padding, gaps and panel widths; text size unchanged). It is applied app-wide through `html[data-density]` scaling the spacing token, persisted in local storage, and never changes dialog/container widths (those use container tokens, not spacing).

### 3.4 Icons

- Stroke-style line icons (Lucide-family), 16px default, 20px for toolbars, 24px for empty states.
- 1.5px stroke, `text-secondary` by default; `accent` for active; `danger` for destructive.
- Every icon in the component inventory has a tooltip with its full name on hover.

### 3.5 Component states (universal)

All interactive components implement: **default · hover · active · focus (accent ring) · selected · disabled · error**. Disabled elements are visually muted and show a tooltip explaining why. Errors show inline text plus the danger color.

## 4. Navigation Structure

### 4.0 Phase 4 amendment — single Editor workspace (APPROVED 2026-11-30)

> **This amendment supersedes the 8-tab workspace navigation in §4.1–§4.2 and the preset names in §4.1.1** once Phase 4 implements it. Approved by the user in Milestone 4.1 (decisions D1, D2, D3, D5, D6; TD-019 – TD-022). Full specification: `docs/PHASE4_EDITOR_WORKSPACE_ARCHITECTURE.md`. Until the Phase 4 milestones land, the running app still shows the 3.1R shell described in §4.1.

- **Screens:** Home (Project Dashboard, §5.1), **Editor**, Preview (§5.8), Export (§5.9). Home, Preview and Export stay full-window.
- **Editor layout:**
  - **Top application bar:** logo; File / Edit / View / Workspace menus; project name + save status; preset tabs; Undo/Redo; Preview; Export; Settings.
  - **Left Tool Strip:** compact and context-aware. Select / Move / Rotate / Scale / Pan / Section / Add Object / Add Camera / Add Light appear only when they work (phases 8, 10, 17).
  - **Hierarchy panel (left):** website and scene tree (Website → pages → sections → scene items) with expand/collapse, selection, visibility, lock, rename, drag reorder and context menu.
  - **Main viewport (centre, largest):** modes **Design** (website canvas, §5.2), **3D Scene** (§5.3) and **Preview** (live page, read-only). A mode button appears only when that mode is implemented.
  - **Inspector (right):** the Properties panel (§5.7), built from sections that apply to the selection. Only relevant sections are shown.
  - **Bottom workspace:** resizable, collapsible tabs for **Node Editor** (§6), **Timeline** (§7), **Assets** (§5.6) and **Validation**.
- **Workspace system:** resizable, collapsible and dockable panels (tab drag onto a 5-zone overlay); panel visibility controls (View menu); presets; save layout; restore default.
- **Presets:** **General, Scene Design, Animation, Node Workflow, Website Design.** They replace §4.1.1's Full Studio, 3D Editing, Animation, Node Programming and Website Design respectively.
- **State rule:** layout, selection, viewport camera, tools and expanded tree nodes are UI state, never stored in the project document or undo history. `visible` and `locked` are document data (undoable).
- **No fake controls (D6):** panels, tools and modes for unbuilt features are not offered as working controls. Menus list them disabled, with the phase that delivers them.

### 4.1 App shell (persistent across all workspaces)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ TOP BAR                                                                      │
│ [NodeWeb logo]  [Project name ▼]   [Dashboard][Canvas][3D][Nodes][Timeline]  │
│                                          [Assets][Preview][Export]  [Save ●]   │
│                                              [Undo][Redo]  [⚙ Settings]      │
├──────────┬─────────────────────────────────────────────────────────────────┤
│ LEFT     │  MAIN WORKSPACE AREA                                              │
│ RAIL     │  (current workspace)                                              │
│ (context │                                                                   │
│  tools)  │                                                                   │
│          ├─────────────────────────────────────────────────────────────────┤
│          │  BOTTOM DOCK: [Timeline] [Node Editor] [Validation / Output]     │
├──────────┴─────────────────────────────────────────────────────────────────┤
│ RIGHT DOCK: [Properties] [Outline] [Assets]                                 │
│ STATUS BAR: selection · stats · validation · save status                     │
└─────────────────────────────────────────────────────────────────────────────┘
```

- **Top bar:** brand, project selector, workspace tabs (always visible — one click to switch), undo/redo, save status, settings.
- **Left rail:** context-sensitive tool buttons for the active workspace (e.g., in 3D: Move/Rotate/Scale/Frame; in Timeline: play controls; in Nodes: add-node, group, fit). Collapses to icon-only; expands to icon + label. *As built (2026-11-30):* the workspace tools live in each workspace's toolbar. The left rail holds the **Presets** library, opened on the presets that fit the active workspace (`docs/PRESETS.md`).
- **Bottom dock:** contextual panels (timeline, node editor, validation output). Tabbed, dockable.
- **Right dock:** Properties (always present when something is selected), Outline (scene/section tree), Assets (when useful). Tabbed, dockable, collapsible.
- **Status bar:** current selection type, viewport stats (Phase 8+), validation summary, unsaved indicator.

> **Implementation status (Milestone 3.1R):** the bottom dock currently hosts a single real panel — **Validation** (document reference checks). The Timeline and Node Editor tabs shown above were removed from the dock in 3.1R because they only switched the main workspace (misleading); they return as real dock panels with the Phase 4 panel system. *Update (2026-11-30):* the **Timeline** is back as a real docked panel under the Canvas, 3D, Node Graph and Assets workspaces. It is the same component as the Timeline workspace, so Play and scrubbing drive the scene you are looking at. It shares a tab strip with Validation, collapses to its header and can be resized by its top edge (keyboard: ↑/↓). The Timeline, Dashboard, Preview and Export workspaces keep Validation only. Dock state is session UI state, not document data. The project name in the top bar supports inline rename (Enter commits, Esc cancels; one undo step).

### 4.1.1 Docking, split views, and workspace presets

The workspace is a configurable panel layout. Panel layout is UI preference state, separate from the website/scene document content.

- Dock any panel to the left, right, top, bottom, or tab-stack it with another panel; drag tab headers to rearrange.
- Split a dock region horizontally or vertically. Drag dividers to resize; show a minimum size and prevent panels from collapsing accidentally below it.
- Each panel supports tabbing, collapse, maximize/restore, close (where optional), and reset-to-workspace-default.
- **Preset layouts** *(renamed by §4.0: Scene Design ← 3D Editing, Node Workflow ← Node Programming, General ← Full Studio; Animation and Website Design unchanged)*:
  - **3D Editing:** viewport center; Outline + Properties right; Assets left/bottom.
  - **Animation:** viewport center/top; Timeline full-width bottom; Properties right.
  - **Node Programming:** Node Editor center; viewport secondary split; Properties right; Validation bottom.
  - **Website Design:** Canvas center; Outline/Assets left; Properties right.
  - **Full Studio:** viewport + Node Editor split center; Timeline bottom; Outline/Assets/Properties docks.
- User can save, rename, delete, and restore custom layout presets. The app ships with the five presets above.
- Layout preset changes must preserve project selection and editing state when possible. If a panel cannot be restored, show a non-blocking recovery notice.
- **Multi-view:** supported panels may be opened in more than one view only if the view is read-only or shares a single underlying selection/document state; duplicate editable hosts are not allowed to create conflicting state.
- The active preset is saved per project and optionally as an application default. Reset Layout restores the selected workspace preset.

> **Clarification (3.1R):** "saved per project" does **not** mean stored in the project document. Per the document rules (`ARCHITECTURE.md` §4), panel layout is UI state and is never serialized into the `.nodeweb.json` document or its undo history. Per-project layout persistence uses a separate store keyed by project id — designed in Phase 4 (TD-019). The docking engine itself is Phase 4 scope; 3.1R ships fixed dock regions only.

### 4.2 Workspace entry points

> *Superseded by §4.0 when Phase 4 lands:* Dashboard → Home screen; Canvas / 3D → viewport modes; Nodes / Timeline / Assets → panels; Properties → Inspector; Preview / Export → screens (Ctrl+P / Ctrl+E unchanged).

| Workspace | Entry | Default main area |
|---|---|---|
| **Project Dashboard** | Top bar "Dashboard" | Full-area project list |
| **Website Canvas** | Top bar "Canvas" | Website surface |
| **3D Viewport** | Top bar "3D" | 3D scene |
| **Node Editor** | Top bar "Nodes" / Ctrl+Shift+G | Node graph |
| **Animation Timeline** | Top bar "Timeline" / Tab | Timeline |
| **Asset Browser** | Top bar "Assets" | Asset grid |
| **Properties** | Right dock (auto) | Context panel |
| **Preview** | Top bar "Preview" / Ctrl+P | Full-area preview |
| **Export** | Top bar "Export" | Export wizard |

## 5. Workspace Layouts

### 5.1 Project Dashboard

**Purpose:** create, open, manage projects; see project state.

```
┌─ Project Dashboard ──────────────────────────────────────────────────────────┐
│  [+ New Project]   Search projects…                           [Templates]  │
│  ┌───────────────┐  ┌───────────────┐  ┌───────────────┐                   │
│  │ Project card  │  │ Project card  │  │ Project card  │                   │
│  │ cover preview │  │ cover preview │  │ cover preview │                   │
│  │ name · date  │  │ name · date  │  │ name · date  │                   │
│  │ 3 scenes · 12│  │ 1 scene · 4  │  │ 0 scenes · 0 │                   │
│  └───────────────┘  └───────────────┘  └───────────────┘                   │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **New Project button:** opens a dialog (name, location, blank / template start).
- **Project card:** thumbnail (last-saved preview), name, modified date, scene/section counts; click opens; hover shows "Open" and "Open in folder".
- **Empty state:** "No projects yet — create your first project." with the New Project button.
- **States:** loading skeleton while scanning the project folder; error state if the folder is unreadable (with "Retry" and "Choose different folder").

### 5.2 Website Canvas

**Purpose:** build the website visually — sections, components, responsive layout.

```
┌─ Website Canvas ─────────────────────────────────────────────────────────────┐
│ [ Desktop 🖥 | Tablet 📱 | Mobile 📲 ]    Zoom −  ⊕ 100%   [+ Add Section]    │
│ ┌─ Navigation ────────────────────────────────────────────────────────────┐ │
│ │ [Logo]  [Home] [Work] [About] [Contact]                                │ │
│ └────────────────────────────────────────────────────────────────────────┘ │
│ ┌─ Hero (selected) ──────────────────────────────────────────────────────┐ │
│ │ [Headline text]         [3D scene placeholder]  [CTA button]           │ │
│ └────────────────────────────────────────────────────────────────────────┘ │
│      (+)  ← drop-zone between sections to insert a new section              │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Breakpoint switcher:** Desktop / Tablet / Mobile — switches the canvas width to the breakpoint's layout; per-breakpoint overrides are edited via Properties.
- **Section selection:** click selects the section (accent outline + name in Properties); hover highlights the section.
- **Section controls (on selection):** reorder (drag handle), duplicate, delete, move up/down; **+ Add Section** inserts between sections with a section-type chooser (container, text, image, video, button, navigation, portfolio grid, form, footer, 3D-section).
- **Component editing:** click a component inside a section to edit its content in Properties; drag to reorder components within a section.
- **Empty states:** empty page shows a "Start building" panel with a section-type chooser; empty section shows "Add a component".
- **Zoom:** zoom out to see the full page outline; zoom controls + fit-to-width.

### 5.2.1 Website Layout & Responsive Controls (required specification)

The canvas uses a visual layout model; users do not write CSS. The selected container exposes the following controls in Properties:

- **Layout mode:** Flow (vertical/horizontal), Flex, or Grid. Flow is the beginner-friendly default; Flex/Grid expose their relevant controls.
- **Direction:** row / column; wrap on/off (Flex); grid columns and rows (Grid), with repeatable column sizing and gap.
- **Spacing:** padding per side (with link/unlink), margin per side, row/column gap. Values support pixels and percent where meaningful.
- **Alignment:** align-items, justify-content, align-self, text alignment, and child alignment; controls use plain-language labels with advanced terms in tooltips.
- **Sizing:** width/height, auto, min/max width and height, aspect ratio, fit-content where supported.
- **Positioning:** normal flow, relative, absolute within a positioned parent, and fixed/sticky only when supported by the page model; position offsets and stacking order.
- **Responsive overrides:** breakpoint-specific values for layout, sizing, spacing, visibility, typography, and positioning. A value inherited from a larger breakpoint is shown as inherited; editing at a breakpoint creates an override. Reset removes that override.
- **Canvas tools:** selection, multi-selection, drag reorder, resize handles, alignment guides, configurable snap-to-guides/grid, zoom, fit-to-width, and a toggle for rulers/guides. Snapping can be temporarily bypassed with a modifier key.
- **Hierarchy:** Outline reflects page → section → container → component nesting; reorder via drag, expand/collapse, rename, hide/show, lock/unlock, and select. Canvas and Outline selection stay synchronized.
- **Undo:** all layout, responsive, reorder, resize, and style edits participate in global undo/redo.

**Layout presets:** provide accessible starter presets for Stack, Two Columns, Three Columns, Split Hero, Grid Gallery, and Free Layout. Presets create editable native containers, not locked templates.

### 5.3 3D Viewport

**Purpose:** place, transform, and inspect 3D content; the 3D scene is edited here.

```
┌─ 3D Viewport ────────────────────────────────────────────────────────────────┐
│  [Move] [Rotate] [Scale] [Frame] [Duplicate] [Delete]     [GIZM] [Grid]     │
│                                     [Env] [Stats] [Views ▼]                   │
│                                                                             │
│                                   3D SCENE                                     │
│                    (objects · gizmos · selection · ground grid)               │
│                                                                             │
│  ┌─ viewport HUD (bottom-left) ───────────────────────────────────────────┐ │
│  │ Selected: Object A    Tris: 12,480   Draw: 42    FPS: 60                │ │
│  └────────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Tools (left rail):** Move, Rotate, Scale (gizmo tools); Frame (fit selected/all to view); Duplicate; Delete.
- **Viewport controls (default, user-configurable):** left-drag = orbit; middle-drag = pan; wheel = zoom; **F** = frame selected.
- **Gizmo:** XYZ arrows color-coded (X red, Y green, Z blue); appears on the selected object; draggable handles for the active tool.
- **Toggles:** Gizmos, Grid, Environment (HDR), Stats (tris/draw calls/FPS — real values from the renderer).
- **Views menu:** preset camera angles (Front, Side, Top, Perspective, Active Camera).
- **Selection:** click object to select; **+click** multi-select; **click empty space** to deselect; selected objects show in Properties.
- **Empty state:** "Scene is empty — add a primitive or import a model" with Add Primitive / Import actions.

### 5.4 Node Editor

**Purpose:** build the node graph — the product's signature surface. Full spec in §6.

### 5.5 Animation Timeline

**Purpose:** keyframe, sequence, and preview animation. Full spec in §7.

### 5.6 Asset Browser

**Purpose:** import and manage 3D models, images, videos, textures, materials, audio, fonts, and reusable node/animation/effect presets.

```
┌─ Asset Browser ──────────────────────────────────────────────────────────────┐
│ [+ Import]   Search assets…   Filter: [GLB/GLTF] [Textures] [Media] [All]    │
│ ┌─ Project files ────────────────────┐   ┌─ Asset grid ──────────────────┐  │
│ │ 📁 Scenes                        │   │ ┌──────┐ ┌──────┐ ┌──────┐     │  │
│ │ 📁 Textures                      │   │ │ GLB  │ │ GLB  │ │ PNG  │     │  │
│ │ 📁 Media                         │   │ └──────┘ └──────┘ └──────┘     │  │
│ │ 📄 model.glb        12 MB        │   │ ┌──────┐ ┌──────┐             │  │
│ └──────────────────────────────────┘   │ └──────┘ └──────┘             │  │
│                                          └───────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Import:** “+ Import” opens the file picker (Tauri); drag-and-drop import is supported. Imported assets are categorized and added to project files. Supported types are surfaced by the importer, not implied by the UI. Initial target categories: GLB/GLTF, images, video, textures, audio, fonts. Material, node, animation, and effect presets are managed as reusable project assets when their owning phase implements them.
- **Asset card:** thumbnail/preview (GLB renders a small 3D preview; media has a preview when supported), name, type, file size, and status; click selects → Properties; drag compatible assets into the 3D viewport or website canvas. Font/audio assets are assigned through compatible pickers rather than arbitrary canvas drops.
- **Search/filter:** by name, category/type, and tags; sort by name, type, size, and modified date.
- **Metadata:** dimensions, duration, format, file size, optimization/compression status, and relevant 3D metadata (mesh count, materials, animation clips) when available.
- **Asset actions:** rename, reveal in project folder, replace while preserving references, remove (with reference-impact warning), and preview.
- **States:** import progress per file; failed imports show reason and Retry. Missing/referenced assets show a broken-link state and a relink action. Optimization warnings are informational and actionable; never silently modify originals.

### 5.7 Properties Panel (right dock)

**Purpose:** edit the current selection — object, node, section, component, track, keyframe, or asset. Context-aware, searchable, and consistent.

- **Common structure:** Header (type, name, quick actions), search properties, collapsible context sections, reset-to-default controls, and advanced settings where appropriate.
- **3D object:** Transform (position/rotation/scale), hierarchy/parent, geometry, material/appearance, visibility, imported animation, effects, and metadata. Show only applicable sections; non-destructive controls are preferred.
- **Camera:** type, transform, focal/field-of-view, near/far clipping, aspect settings, active camera, and animation bindings (only fields supported by the scene model).
- **Light:** type, transform, color, intensity, range, shadow options, and supported type-specific parameters.
- **Website element:** content, layout mode, size/min/max, spacing, alignment, position, background/border, typography, visibility, responsive overrides, interactions, and accessibility fields (alt text/label/role where relevant).
- **Node:** parameters, input/output type information, connection list (click to focus the graph connection), diagnostics, and node-specific controls.
- **Animation track/keyframe:** target/property binding, timing, value, interpolation/easing, curve handles, track visibility/lock, and loop settings as supported by the approved animation scope.
- **Asset:** file/type/size, preview, metadata, relink/replace, and optimization status.
- **Field types:** number/unit inputs, text, color, dropdown, slider, toggle, asset picker, segmented control, and vector fields. Numeric fields support scrubbing when appropriate; all edits are undoable.
  > *Implementation (2026-11-30):* number fields scrub by click-and-drag left/right on the label **or** the field (cursor ↔). The drag starts after 3 px; a click without movement focuses the field for typing, and a focused field behaves as a normal text box. Shift = 10× faster, Alt = 10× finer, and each drag is one undo step. Website style fields scrub when the value is a single number with a unit (`24px`, `50%`, `1.2em`, `0.8`); padding and margin show Top / Right / Bottom / Left boxes that write the shorthand at the active breakpoint. 3D Scale has a lock button (an editor preference, not saved in the project): with it on, changing one axis scales all three proportionally.
- **No selection:** helpful context and shortcuts. Every field writes to the document model; no local-only UI state may masquerade as document data.

### 5.8 Preview Mode

**Purpose:** full-site real-time preview — exactly what the export will be.

```
┌─ Preview ────────────────────────────────────────────────────────────────────┐
│  [▶ Play]  [Device: Desktop ▼]  [Quality: High ▼]  [Refresh]  [Open in browser]│
│ ┌────────────────────────────────────────────────────────────────────────┐  │
│ │          Full website preview (IR runtime)                               │  │
│ │   (website + 3D + animation + interactions, synchronized)                │  │
│ └────────────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Play/pause:** starts/stops the preview runtime (animations, input wiring).
- **Device:** Desktop / Tablet / Mobile — resizes the preview surface.
- **Quality:** Low / Medium / High — mirrors the export quality presets.
- **Refresh:** reloads the preview from the current document.
- **Open in browser:** launches the exported preview bundle in the system browser (real-browser verification).
- **Loading state:** loading screen equivalent while the runtime initializes; errors show inline with a Retry.

### 5.9 Website Export System

**Purpose:** export the complete static website with validation.

```
┌─ Export ────────────────────────────────────────────────────────────────────┐
│  Step 1  Destination        Step 2  Options              Step 3  Summary     │
│  ┌───────────────────────┐  ┌───────────────────────┐  ┌────────────────┐  │
│  │ Choose folder: [Browse]│  │ Quality: [High ▼]    │  │ Files: 14      │  │
│  │ [folder/path]          │  │ Compress assets  ☑   │  │ Total size: 24MB│  │
│  │                        │  │ Lazy load 3D      ☑   │  │ Parity: ✓      │  │
│  └───────────────────────┘  └───────────────────────┘  └────────────────┘  │
│              [ Export ]        → progress → [ Validation report ] [Open folder]│
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Wizard:** Destination → Options (quality, compression, lazy loading) → Summary (file count, total size, parity check) → Export.
- **Progress:** per-stage progress (compile, assets, bundle, validate).
- **Validation report (modal):** IR version, asset inventory with sizes, budget summary, parity status, deployment checklist.
- **States:** export errors (permissions, disk space, invalid project) with clear messages; a failed export never leaves a partial output folder without reporting it.

## 6. Node Editor Experience (Detailed)

### 6.1 Appearance

- **Node card:** 8px radius, `bg-elevated` fill, 1px `border`; **header** with a category color bar (left edge, 3px), node name, category tag, and collapse/expand chevron; **body** with input ports (top edge), parameters (center), output ports (bottom edge).
- **Collapsed nodes:** show only header + a summary icon of outputs.
- **Ports:** 10px circles, colored by port type; hover enlarges and highlights the connected edge; drag from output → input to connect.
- **Edges:** smooth bezier curves; hover = accent tint + visible flow direction; selected edge = accent; clicking an edge selects it; Delete removes it. **Illegal drops (type mismatch) are rejected** with a danger flash on the target port.
- **Groups:** rounded dashed containers with a label bar; purely organizational (no semantics); drag a selection to group; groups can be collapsed.

### 6.2 Interaction rules

- **Add node:** palette (left rail or **N** when the graph is focused) — searchable, category-tabbed, filters by node name, category, description, and compatible port type. It includes **Favorites** and **Recently Used** sections; favorites are user preference state, recent list is capped and clearable.
- **Connect:** drag from output port to input port. One output → many inputs; one input ← one connection (use a Logic node to combine). Show a live wire preview, compatible-port highlight, and rejection reason on invalid drops.
- **Wire editing:** drag an edge to reroute it; insert a node into an existing wire from the edge context menu or by dropping a compatible node onto it; split/reroute using explicit reroute points where useful. Reroute points do not change graph semantics.
- **Edit parameters:** select a node → Properties panel; or double-click a node to open its inline parameter popover.
- **Select:** click a node/edge; **+click** or marquee for multi-select; **Delete** removes selection.
- **Move:** drag nodes; **duplicate** via Ctrl+D or context menu; align/distribute multi-selection; grid and magnetic alignment are configurable. Copy/paste nodes and groups (Ctrl+C/Ctrl+V) preserves internal connections and remaps IDs safely; cross-graph paste validates compatibility.
- **Comments:** create resizable comment/annotation panels with text, color, and optional node containment; comments are non-executable and export-neutral.
- **Favorites/recent:** node palette exposes pinned favorites and recently used nodes; users can pin/unpin and clear recents.
- **Graph tools:** minimap with viewport navigation, zoom-to-selection, zoom-to-fit, optional graph overview, and search that highlights matching nodes.
- **Navigation:** pan (middle-drag / space-drag), zoom (wheel), **Fit** to fit the whole graph.
- **Undo/redo:** Ctrl+Z / Ctrl+Y — works across add/delete/move/connect/parameter changes.
- **Context menu (right-click on node/edge/canvas):** add node, duplicate, copy/paste, delete, group/ungroup, collapse, rename, disconnect, reroute/insert node, comment, align/distribute, fit, and graph diagnostics as applicable.
- **Validation and execution feedback:** invalid connections are prevented at drag time with a reason; invalid/stale graphs show per-node and per-edge diagnostics, a Validation panel summary, and severity. During preview, nodes/edges may show activity/value feedback only when supported by the execution engine; do not imply live evaluation where none exists. Diagnostics can be clicked to focus the offending graph location.

### 6.3 States

- **Empty graph:** "Your graph is empty. Add an input node to start — e.g. Mouse Position or Scroll Progress." with palette prominent.
- **Selected node:** accent outline; its Properties panel is focused.
- **Error state:** invalid graph shows per-node error icons + Validation panel summary.
- **Large graph:** minimap + zoom-to-fit always available; graph search, groups, comments, and navigation remain accessible.

## 7. Animation Timeline (Detailed)

```
┌─ Animation Timeline ─────────────────────────────────────────────────────────┐
│  [▶ Play] [⏸] [↻ Loop] [↺ Skip to start]    00:00:00.00   ──────────── time │
├──────────────────────────────────────────────────────────────────────────────┤
│ Camera position   ●────────────●──────────────────────────────────────────  │
│ Object rotation   │    ●──────────●────────────────────────────────────────│
│ Particle dissolve │           │       ●────────────────────────────────────│
│                   ▼           ▼           ▼                                  │
│  Keyframe diamonds (colored per property); click-drag to move in time         │
├──────────────────────────────────────────────────────────────────────────────┤
│ Curve editor (for the selected keyframe run): position vs. time, easing preset │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Toolbar:** play/pause (**Space** only while Timeline has focus), stop/skip-to-start, loop toggle, current time, loop range, and timeline settings. Timeline settings expose frame rate (preset choices plus custom where supported), total duration, display units (frames or seconds/timecode), and snapping.
- **Ruler and navigation:** ruler shows frame/time ticks based on zoom; zoom in/out, fit duration, horizontal scroll, and vertical track scroll. Scrubbing updates the playhead; click ruler to move it. Optional snapping to frames, keyframes, playhead, and clip boundaries can be toggled.
- **Tracks:** grouped by target (scene/object/camera/website element/effect) then property. Group headers can collapse; tracks support visibility/mute and lock, color, rename, and selection. Track order and grouping are presentation state.
- **Animation clips:** clips represent bounded animation ranges where the approved data model supports them; clip move/trim/duplicate and clip-level loop are not assumed until their owning implementation phase. For MVP, track/keyframe timing is the primary model; clip UI must not imply unsupported editing.
- **Keyframes:** diamond markers; select, move, multi-select/marquee, copy/paste, delete; click an empty track to add a keyframe at the playhead only when the target property can be keyed. Properties displays value, time, interpolation, and easing.
- **Curve editor:** selected property curves with interpolation/easing presets (linear, ease-in, ease-out, ease-in-out); custom curve handles are a later capability unless explicitly implemented and approved. Display per-property units and value scale where applicable.
- **Binding:** tracks visibly identify their target/property and support binding to supported document properties: 3D object transform, camera, light, material parameters, effect parameters, node values, and website element properties. Binding UI must show a picker/search and clear target; unsupported targets are unavailable rather than fake.
- **Playback:** playhead scrubs; playback updates editor viewport and preview using the same animation definitions/evaluation semantics. Show playback range, current frame/time, and FPS. Timeline editing and preview remain synchronized.
- **Selection:** click track/keyframe; multi-select keyframes; Properties shows selected animation data. Track-level lock prevents edits; visibility/mute controls affect preview only when defined by the runtime.
- **Empty state:** "No animations yet — select a supported property and add a keyframe." Provide a clear Add Keyframe action and brief guidance.
- **Scope guard:** this UI may describe planned capabilities, but Phase 11/12 implementation must follow the approved MVP scope. Delay/Sequence/advanced clip authoring/custom curves remain deferred unless separately approved.

## 8. Interaction Patterns (Universal)

1. **Selection is explicit and shared.** One selection model across viewport, canvas, nodes, timeline, properties. Selection outlines use accent.
2. **Direct manipulation first.** Drag, grab, drop, scrub — visible, immediate, undoable.
3. **Right-click context menus** everywhere for common actions; never the only path.
4. **Drag-and-drop:** assets into viewport/canvas; nodes from palette into graph; sections between sections.
5. **Undo/redo everywhere** (Ctrl+Z / Ctrl+Y) — all edits, all workspaces, one history.
6. **Modals only for destructive or multi-step flows** (new project, export, delete project) with confirmation and clear consequences.
7. **Toasts** for transient feedback (saved, imported, exported); **inline errors** for contextual problems; **validation panel** for graph-level issues.
8. **Tooltips** on every icon and abbreviated control.
9. **No control without a purpose.** If a control appears, it performs its function in the current state; disabled controls explain why via tooltip.

## 9. Keyboard Shortcuts & Menus

### 9.1 Shortcuts (core)

| Shortcut | Action |
|---|---|
| Ctrl+S | Save project |
| Ctrl+Z / Ctrl+Y | Undo / Redo |
| Ctrl+D | Duplicate selection |
| Delete / Backspace | Delete selection |
| N | Open node palette (add node) |
| F | Frame selection (viewport / graph) |
| G / R / S | Move / Rotate / Scale tool (viewport) |
| Space | Play / pause (Timeline focus only) |
| Tab | Focus timeline |
| Ctrl+P | Preview |
| Ctrl+E | Export |
| Ctrl+N | New project |
| Ctrl+Shift+G | Focus Node Editor |
| Ctrl+I | Import assets |
| Ctrl+C / Ctrl+V | Copy / paste selection (context-aware) |
| Ctrl+Shift+F | Fit selection/content (context-aware) |
| Esc | Deselect / close palette/menu |

**Implementation status (Milestone 3.1R).** Bound today — every binding has a real consumer:

| Shortcut | Action | Fires while typing in a field? |
|---|---|---|
| Ctrl+S | Save project | Yes (save is safe from anywhere) |
| Ctrl+Shift+S | Save As | Yes |
| Ctrl+O | Open project | No |
| Ctrl+N | New project (guarded by the unsaved-changes prompt) | No |
| Ctrl+Z | Undo (document) | No — the field's own text undo runs |
| Ctrl+Y / Ctrl+Shift+Z | Redo (document) | No — the field's own redo runs |
| Ctrl+Shift+G | Focus Node Editor workspace | No |
| Ctrl+P | Preview workspace | No |
| Ctrl+E | Export workspace | No |
| Esc | Deselect (dialogs/menus handle their own Esc first) | No |

Rules enforced in `src/core/shortcuts/useShortcuts.ts` (unit- and E2E-tested): no shortcut fires while a modal dialog is open; held-key auto-repeat never re-triggers an action (Ctrl+N cannot stack dialogs); text inputs, textareas, selects and contenteditable elements keep their native editing keys; a single window listener is installed and removed on unmount. **Not bound yet** (no consumer exists — they arrive with their features): Ctrl+D, Delete/Backspace, N, F, G/R/S, Space, Tab, Ctrl+I, Ctrl+C/V, Ctrl+Shift+F. Shortcut configuration in Settings is not implemented yet.

Shortcuts are configurable in Settings; the table defines defaults. Conflicts are resolved by focus context: workspace-specific shortcuts only fire when that workspace/panel has focus. **Ctrl+N** is reserved for New Project; **Ctrl+Shift+G** focuses Node Editor; **N** opens the node palette only when the graph is focused; **Space** plays/pauses only when Timeline is focused; **Tab** focuses Timeline. Otherwise Space is reserved for the focused tool's documented navigation behavior and never hijacks text input.

### 9.2 Menus

- **File:** New Project (Ctrl+N), Open, Save (Ctrl+S), Save As, Import Assets (Ctrl+I), Export (Ctrl+E), Settings, Exit.
  - *Implemented in 3.1R:* New Project…, Open…, Save, Save As…, Close Project, Settings…. Save/Save As/Close are disabled with an explanatory tooltip when no project is open. Import Assets and Export are omitted until their phases (no purposeless controls, §8); Exit is provided by the window's close button, which runs the same unsaved-changes guard.
- **Edit:** Undo, Redo, Duplicate, Delete, Find (assets/nodes).
- **View:** Zoom in/out/fit, toggle panels, toggle grid/gizmos/stats, breakpoint switch (canvas), device (preview).
- **Insert:** Add section, Add primitive, Add node (palette), Add light/camera.
- **Animation:** Play/pause, loop, add keyframe, delete keyframe, easing presets.
- **Export:** Export wizard, validation report, open output folder.
- **Help:** Quick start, shortcuts reference, documentation, about.

## 10. User Workflows (Core Workflow Mapped to UI)

| Step | Workflow | UI path |
|---|---|---|
| 1 | Create a website project | Dashboard → **+ New Project** → dialog (name, location) |
| 2 | Design website sections visually | Canvas → **+ Add Section** → choose type → edit in Properties |
| 3 | Import 3D assets from Blender | Assets → **+ Import** → select GLB/GLTF → asset cards |
| 4 | Create and arrange 3D scenes | 3D → add primitives / drag GLB into viewport → Move/Rotate/Scale tools |
| 5 | Animate objects and cameras | Timeline → animate property (track appears) → keyframes + curves |
| 6 | Connect nodes to create interactions | Nodes → palette (N) → drag Mouse Position → Distance → … |
| 7 | Create effects using visual nodes | Nodes → add Ripple/Dissolve/Particles → set parameters in Properties |
| 8 | Connect effects to inputs | Nodes → wire Scroll Progress / Mouse Click → Timeline → effects |
| 9 | Preview the complete website in real time | Preview (Ctrl+P) → Play → device/quality controls |
| 10 | Export a complete, deployable website | Export (Ctrl+E) → wizard → validation report → open folder |

## 11. UI States (Documented)

| State class | Definition | Examples |
|---|---|---|
| **Empty** | No data yet; shows a helpful call-to-action, never a blank void. | Empty project, empty graph, empty asset library, empty timeline, empty scene. |
| **Selected** | Accent outline + focused Properties. One selection model everywhere. | Selected object, node, edge, section, keyframe. |
| **Hover** | Subtle surface highlight; ports enlarge; tooltips appear. | Node hover, button hover, edge hover. |
| **Loading** | Skeleton/progress; never blocks with a frozen UI. | Project scan, asset import, preview init, export stages. |
| **Error** | Inline danger text + actionable remedy. | Import failure (reason + Retry), invalid graph (inline markers + validation panel), export failure (what failed + Retry), file unreadable. |
| **Disabled** | Muted + tooltip explaining why. | Actions unavailable in the current selection/state. |
| **Success/confirmation** | Toast + state change. | Saved, imported, exported, connected (valid edge). |

## 12. UI Component Inventory

| Component | Purpose | Key states |
|---|---|---|
| **Workspace tab** | Switch between the 9 workspaces *(§4.0: becomes **Preset tab** — switch workspace preset)* | default, active |
| **Toolbar button** | Context tools (left rail) | default, hover, active, disabled |
| **Primary/secondary button** | Main actions / supporting actions | default, hover, active, disabled, error |
| **Icon button** | Compact actions with tooltips | default, hover, active, disabled |
| **Text input / search** | Text entry, search | default, focus, error, disabled |
| **Numeric input** | Precise values (with unit) | default, focus, error |
| **Slider** | Range values (strength, speed) | default, hover, active |
| **Color picker** | Color values | default, open |
| **Dropdown / menu** | Choices (breakpoints, quality, views) | default, open, selected |
| **Toggle / switch** | Boolean options (loop, grid, gizmos) | on, off |
| **Checkbox** | Multi-select options (options, filters) | checked, unchecked |
| **Tabs (dock)** | Panel switching (Properties/Outline/Assets; Timeline/Nodes/Validation) | default, active |
| **Dock panel** | Resizable, dockable region | normal, collapsed |
| **Node card** | Graph unit | default, selected, collapsed, error |
| **Port** | Typed connection point | default, hover, connecting, invalid |
| **Edge** | Data connection | default, hover, selected |
| **Group container** | Visual organization | normal, collapsed |
| **Track / keyframe** | Timeline animation | default, selected, locked |
| **Section / component** | Website building surface | default, hover, selected, dragging |
| **Asset card** | Asset display/selection | default, hover, selected, error |
| **Dialog / modal** | Focused flows (new project, export, report) | open, confirm, error |
| **Toast** | Transient feedback | appear, dismiss |
| **Tooltip** | Label for icons/abbreviations | appear on hover/focus |
| **Context menu** | Right-click actions | open, disabled items |
| **Status bar** | Selection, stats, validation, save state | normal, unsaved, error |
| **Empty state** | Helpful call-to-action | — |
| **Loading skeleton / progress** | Async operations | — |

## 13. Responsive Behavior & Minimum Window

- **Desktop-first:** the shell is designed for ≥ **1440×900** as the comfortable target.
- **Minimum supported:** **1280×800** — at this width, the right dock collapses to icon rail; panels auto-stack.
- **Below 1280 (fallback):** bottom dock takes priority; the right dock is hidden and summoned on demand; viewport/canvas remain usable. The app targets desktop; narrow windows degrade gracefully but are not the primary surface.
- **Panel docking:** panels dock/undock, resize via drag handles, collapse to icon-only, and remember layout per workspace.

## 14. Accessibility & Usability Notes

- Keyboard navigation for all controls (no mouse-only flows); focus rings on every focusable element.
- Tooltips and labels for every icon; no icon-only actions without a text equivalent in a tooltip or menu.
- Color is never the sole information carrier (ports also differ by position/shape; errors also carry text/icons).
- Density is opt-adjustable in Settings (comfortable / compact) for the viewport, graph, and timeline.

## 15. Phase 2 Deliverables & Open Questions

**Deliverables created:** design system · navigation structure · shell and docking rules · workspace presets and split-view specification · workspace wireframes · node editor spec · viewport spec · timeline spec · website layout/responsive spec · asset browser · typed properties specification · preview · export wizard · interaction patterns · keyboard shortcuts & menus · user workflows · UI states · component inventory.

**Open questions for approval:**

1. Confirm the **accent color (cyan `#22D3EE`)** and the **node category color scheme** as the brand identity.
2. Confirm the **default viewport controls** (left-drag orbit / middle-drag pan / wheel zoom).
3. Confirm the **shortcut set** (§9.1) as the default.
4. Confirm **minimum window 1280×800** and the graceful-degradation rule.

**STOP.** Phase 2 deliverables are complete and await your approval. No application code was written, Phase 3 was not started, and no architecture changes were made.
