# Asset System

## Import

You can import from the Assets workspace or dock (file picker, or drag files onto the browser), from material and image fields, or by attaching files in the Chat (📎 or drop; `docs/MCP_AND_CHAT.md` § Your files in the Chat).

- **Detection:** `src/core/assets/formats.ts` identifies each file by its **content** (magic bytes or JSON structure), not by its extension.

  | Format | Kind | Notes |
  |---|---|---|
  | PNG, JPEG, WebP | image | dimensions read from the headers |
  | SVG | image | parsed as XML, size from the viewBox or width/height |
  | GLB | model | self-contained only (external URIs rejected); clip names, node count and bounding box read |
  | glTF | model | embedded `data:` buffers and images only |

- **Size limit:** at most 100 MB per file (`MAX_ASSET_BYTES`).
- **Invalid files** are reported by name and not added.

## Storage

- **Metadata:** `doc.assets[]` holds metadata only: id, name, kind, mime, size, SHA-256 hash, dimensions, clip names and, for models, `bounds` (`{ min, max }` in model units, from the POSITION accessor min/max through the default scene's node transforms; `src/core/assets/modelBounds.ts`). Skinning and morph targets are not applied. Models imported before bounds existed have none until re-imported (replace the file).
- **Bytes:** stored in IndexedDB `nodeweb-assets`, keyed by SHA-256 (`src/core/assets/assetStore.ts`), so identical files are stored once. An in-memory fallback is used when IndexedDB is unavailable.
- **Replace** keeps the asset id, so every reference updates.
- **Delete** asks for confirmation and lists where the asset is used.
- **Portability:** bytes are not part of `.nodeweb.json`. Use the project package (`.nodeweb.zip`) to move a project together with its assets (`docs/PROJECT_FORMAT.md`).

## Runtime

`src/runtime/assets/assetRuntime.ts` turns asset bytes into Three.js textures and models. GLTFLoader is lazy-loaded. Object URLs and GPU resources are disposed when assets are no longer used.

The exported site copies the used assets to `assets/<hash16>.<ext>`.

## Tests

- `src/core/assets/*.test.ts`: format detection, the store, the library and model bounds (`modelBounds.test.ts`).
- `src/workspaces/scene3d.test.tsx`: picker import, metadata, add model, delete, invalid files.
- `src/export/projectPackage.test.tsx`: package round trip and hash verification.

## Limitations

- No video or audio assets. Video elements use a URL.
- No image compression or KTX2 conversion on export.
- No glTF with external `.bin` or texture files. GLB is recommended.
