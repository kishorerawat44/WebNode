# Presets and the demo project

Status: **IMPLEMENTED and TESTED (jsdom).** Not checked in a real browser or the Tauri window (no browser or Windows in the sandbox).

NODEWEB ships with four kinds of ready-made building blocks, plus a complete demo website:

| Kind | Count | Drop it on | Click + |
|---|---|---|---|
| **Sections** (website) | 14 | the Website Canvas page | adds after the selected section (or at the end) |
| **3D** | 8 | the 3D viewport: it lands on the ground under the cursor | adds at the centre of the scene |
| **Lighting** | 6 | the 3D viewport: fixtures land under the cursor; moods change the scene settings | applies at the centre |
| **Interactions** | 5 | a 3D object in the viewport, or the node graph | adds for the selected object |
| **Demo project** | 1 | New Project → *NOVA Orb demo site* | — |

Applying a preset only creates **normal project data**: page elements, scene objects, keyframe tracks and Node Lab nodes. Nothing stays linked to the preset, and you can edit or delete every part. Each drop or + is **one undo step**.

## Using the library

The **Presets** rail is on the left side of the editor. Collapse it with the button in its header.

- It opens on the presets that fit the current workspace:
  - Canvas → Sections.
  - 3D → 3D.
  - Node graph and Timeline → Interactions.
- Switch kinds with the tabs.
- **Drag** a card into a workspace, or press **+**. While you drag, the drop area is outlined.
- If you drop a preset in the wrong place, nothing changes. A message says where that kind goes.

Where things land:

- **Website Canvas:** before or after the top-level section under the cursor, depending on whether the cursor is in its upper or lower half. On an empty page, or outside any section, the preset goes at the end.
- **3D viewport:** the cursor ray is intersected with the ground plane (y = 0), and the preset is placed there. Interactions attach to the nearest valid object under the cursor. Without WebGL2, 3D presets go to the origin and interactions use the selected object.
- **Node graph:** the nodes are placed where you drop them. If a valid object is selected, the interaction is inserted for that object. Otherwise the *Insert interaction* dialog opens with the template preselected, so you can choose the target.
- **Interaction +** is disabled until a valid target is selected. Its tooltip says what is needed: a 3D object, a mesh or 3D text, or a camera.

### Sections

Navigation bar, Hero, Hero with 3D, Features, Stats, Image gallery, Image + text, Testimonials, Pricing, Team, FAQ, Call to action, Contact, Footer.

- All sections use the theme colours (`var(--nw-accent)`, `var(--nw-text)`) and have tablet and mobile styles.
- Most have scroll-triggered motion.
- Image elements start empty. Pick a picture in Properties. Export warns about images that have no picture.

### 3D

| Preset | Contents |
|---|---|
| Glowing orb device | Glass shell, glowing core, three orbit rings and a base. The rings spin and the body floats on the timeline. Hover → grow on the shell |
| Interactive cube | A cube with Click → random spin and Hover → grow |
| Floating shapes | Five shapes that float and turn |
| Product pedestal | A stand with a glowing edge and a placeholder product that pops in |
| Studio floor | A large shadow-catching disc and a rim spot light |
| Three-point lighting | Key, fill and rim lights plus a hemisphere light |
| 3D title | Glowing 3D text that rises in |
| Scroll camera | A camera that becomes the active camera. Page scroll dollies it from z = 8 to z = 3 |

Looping motions fill the current timeline length (at least 4 s), so they loop without a jump.

### Lighting

Night atrium, Morning haze, Soft glow, LED ceiling, Wet reflective floor and Neon strip. They are described in `docs/LIGHTING.md`. A mood preset clears the selection so that Properties shows the scene's lighting and glow settings.

### Interactions

These are the five Node Lab interaction templates (`src/engine/templates.ts`): Click → random smooth rotation, Scroll → camera dolly, Hover → smooth scale up, Space key → toggle visibility, Timer → colour pulse. They are offered here as presets and are still available from the node graph toolbar.

## The NOVA Orb demo project

**New Project → Start from → *NOVA Orb demo site*** creates a finished product-launch website for a fictional device. Open it to see how a NODEWEB site is put together.

**Pages (10):**

| Page | Contents |
|---|---|
| Home | 3D hero |
| Features | |
| Design | |
| Colours | Includes a second 3D section |
| In your home | |
| Specs | |
| About | |
| Pre-order | |
| Contact | |
| Behind the build | Explains which workspace holds which part of the site |

**What every page has:**
- A shared navigation bar and footer.
- Responsive grids.
- Scroll motion.
- Internal links between pages; tests check that every link points to an existing page.

**3D scene:**
- The Orb on a studio floor, with three-point lighting and fog.
- A *Hero camera* (fov 32), which is the active camera.
- A 12-second looping timeline: the rings spin and the body floats.

**Interactions:**
- Hover → grow on the glass shell.
- Scroll → camera dolly on the hero camera.

**Images:**
- Ten AI-generated JPGs bundled in `src/presets/demo/images/`: 1280×714, quality 78, progressive, metadata stripped, about 1.2 MB in total.
- They are imported as normal image assets: hashed, deduplicated and stored in the asset store.
- Replace one in Assets and every page that uses it updates.

The demo exports to a static site with no errors: 10 HTML pages, 10 images and the 3D runtime (`presets.test.ts`).

If an image cannot be loaded, the project is **not** created. The New Project dialog shows the error.

## Storage format (ARCHITECTURE §10, decision #5)

Built-in presets and the demo are **TypeScript modules in the app bundle** (`src/presets/`). They are not data files. Each preset is a function that writes normal document data:

- Sections use the same element-spec format as the AI `build_website` tool.
- 3D presets use the factory, scene and track helpers.
- Interactions use the Node Lab templates.

They go through the same validation as the AI tools (`applyValidated` in `src/agent/tools.ts`):
- full document validation;
- no new broken references;
- the input document is never mutated.

This gives presets type checking and tests, with no new file format to version or migrate.

**Still open:** user-saved presets (saving your own selection as a preset) and installing preset packs. Those would need a stored, versioned format.

## Code map

| File | Role |
|---|---|
| `src/presets/types.ts` | Preset kinds |
| `src/presets/specKit.ts`, `sceneKit.ts` | Helpers for writing element trees and 3D content |
| `src/presets/sections.ts`, `objects3d.ts`, `interactions.ts` | The presets |
| `src/presets/library.ts` | `PRESETS`, `PRESET_MIME`, and the pure apply functions (`applySectionPreset`, `applyScenePreset`, `applyInteractionPreset`, `sectionIndex`) |
| `src/presets/presetActions.ts` | Store-bound commands (undoable `replaceDocument`, selection, toasts) and drag-and-drop helpers |
| `src/presets/demo/demoProject.ts` | Demo builder (`buildDemoDocument`, `createDemoDocument`). It is loaded on demand, and images are fetched from the bundle |
| `src/shell/PresetLibrary.tsx`, `src/shell/LeftRail.tsx` | Presets rail |
| `src/workspaces/canvas/WebsiteCanvas.tsx` | Canvas drop target (`canvasDropPoint`) |
| `src/workspaces/viewport/Viewport3D.tsx`, `viewportDrop.ts`, `ViewportCanvas.tsx` | 3D drop target and the ground/object probe |
| `src/workspaces/nodeeditor/NodeEditorWorkspace.tsx`, `TemplatesDialog.tsx` | Node graph drop target and the template preselection |
| `src/workspaces/dashboard/NewProjectDialog.tsx`, `src/core/files/fileActions.ts`, `src/core/store/documentStore.ts` | *Start from* choice; `createProject(name, build?)` |

**Desktop CSP:** `connect-src` now includes `'self'`, so the app can fetch its own bundled images (`src-tauri/tauri.conf.json`).

## Tests

- **`src/presets/presets.test.ts` (13 tests):**
  - Every preset applies, validates and leaves the input untouched.
  - Section drop positions are correct.
  - 3D presets land at the drop point, and their graphs and animations run in `SceneRuntime`.
  - The orb loop is seamless.
  - Interaction targets are checked, and wrong-kind drops give a message.
  - The demo has 10 pages, 10 used images, valid links, a 3D hero, animation and graphs, and round-trips through serialization.
  - The demo exports with no errors.
  - The image budget is under 2 MB.
  - A failed image load stops creation.
  - The CSP allows `'self'`.
- **`src/presets/presetsUi.test.tsx` (9 tests):**
  - The rail: kind tab per workspace, + for each kind, disabled + with a reason, drag data, collapse.
  - Drops on the Canvas (before/after/end, wrong kind), on the 3D viewport (jsdom fallback path) and on the node graph (direct insert, or the dialog).
  - New Project → demo, including the image-load failure path.

**Not verified:**
- Real HTML5 drag-and-drop in a browser or in the Tauri webview on Windows. `dragDropEnabled` is already `false`, which HTML5 drag-and-drop needs.
- The WebGL ground and object probe (needs WebGL).
- How the demo looks when rendered. It was checked structurally only.
