# Project Format

## Project file: `<name>.nodeweb.json`

A single UTF-8 JSON `ProjectDocument` (`src/core/document/types.ts`) at schema version **2** (`DOCUMENT_SCHEMA_VERSION`).

| Key | Contents |
|---|---|
| `meta` | `id`, `name`, `schemaVersion`, `createdAt`, `updatedAt`, `appVersion`, optional `migratedFrom` |
| `website` | `pages[]` (each a flat `elements[]` list plus `root` ids and `children` ids per element), `theme` |
| `scene` | `objects[]`: meshes, text, models, groups, lights and cameras, with `parentId`. Also `activeCameraId`, environment and background |
| `assets` | metadata only: `id`, `name`, `kind`, `mime`, `size`, `hash` (SHA-256), dimensions, GLB clip names |
| `animations` | `duration`, `fps`, `loop`, `autoplay`, `tracks[]` (`targetId`, `property`, `keyframes[]`, `visible`, `locked`) |
| `effects` | `instances[]`. Stored and migrated, but there is no effect UI or runtime yet |
| `nodeGraph` | `nodes[]` (type, typeVersion, params, position, collapsed), `edges[]`, `comments[]` |
| `exportSettings` | site title, description, `includeProjectFile` |

What the document does **not** contain:
- **Editor state:** selection, panels, tool, camera view, breakpoint and playback live in Zustand session and editor stores.
- **Runtime state:** this lives in `SceneRuntime`, `Player` and `SceneGraph`.
- **Asset bytes and API keys.**

## Loading

`deserializeDocument` (`src/core/document/serialize.ts`) runs these steps in order:
1. JSON parse.
2. Version check. A newer schema is refused with a clear error.
3. `migrateDocument` (`migration.ts`).
4. Structural validation (`validate.ts`).
5. Reference checks (`findReferenceIssues`).

## Migrations

- v0 (no `schemaVersion`) → v1: fills in the v1 structure and keeps every stored value.
- v1 → v2: adds pages and elements, unified scene objects (cameras and lights become objects), materials, assets, timeline settings, graph comments and export settings.
- v2 → v3: the Lighting & Glow library (`docs/LIGHTING.md`). Every new field is optional, so only `schemaVersion` changes: lightmap, emissive pattern, reflection, area light size, fog mode / height fog and glow. The bump makes older builds refuse v3 files instead of silently dropping the lighting data.

All migrations are pure, deterministic and idempotent. They never mutate their input and they preserve ids. v1 data is kept under `extra.v1`. Tests are in `src/core/document/migration.test.ts`.

## Packages (Export workspace)

| Package | File | Layout |
|---|---|---|
| Static site | `<slug>-site.zip` | `index.html`, `<slug>.html`, `styles.css`, `runtime.js` (only with 3D), `assets/<hash16>.<ext>`, `README.txt`, optional `project.nodeweb.json` |
| Project package | `<slug>.nodeweb.zip` | `project.nodeweb.json` and `assets/<sha256>` (raw bytes) |
| Asset package | `<slug>-assets.zip` | `manifest.json` (`{format:'nodeweb-assets', version:1, assets}`) and the asset files |

**Project package import** (File → Import Project Package…, `src/export/projectPackage.ts`):
- The document goes through the normal loader, including migrations.
- Each `assets/<sha256>` is accepted only if its hash matches its name.
- The project gets a new id and is opened.
- Missing or corrupt assets are reported by name.
- ZIP reading enforces limits: 512 MB per package, 20 000 entries and 1 GiB uncompressed, and every entry must match its declared size.

The exported site embeds `{format:'nodeweb-runtime', version:1, document, assets}` in `<script id="nodeweb-data" type="application/json">`.
