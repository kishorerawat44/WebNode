# Testing

| Command | What runs |
|---|---|
| `pnpm test` | Vitest: unit, component (Testing Library and jsdom) and integration tests under `src/` |
| `pnpm typecheck` | `tsc --noEmit` for `src`, `e2e`, `build-tools` and the configs |
| `pnpm lint` | ESLint over the repo (including the lab folders). Delete a stale `dist/` first |
| `pnpm build` | typecheck + production Vite build (includes the export runtime bundle) |
| `pnpm mcp:build` | Bundles the MCP server to `dist-mcp/nodeweb-mcp.mjs`. Its logic is tested in `src/agent/mcp/server.test.ts` (protocol, file store, HTTP on a real socket) |
| `pnpm test:e2e` | Playwright against `vite preview` (`e2e/`). Needs `pnpm exec playwright install chromium` |
| `node-lab/`, `ai-lab/` | Each lab has its own `pnpm test` (isolated packages) |

## Conventions

- Tests never touch the network. AI tests use the mock provider. Persistence uses `src/test/fakeBackend.ts`. Asset bytes use the in-memory blob store.
- Chat and MCP tests use the offline mock, scripted chat clients and a mocked `fetch` (`src/agent/*.test.ts`, `ChatPanel.test.tsx`). Reset the chat with `resetChatForTests()`.
  - `assetTools.test.ts`: `list_assets`, model placement (`fitSize`, `onGround`, clips) and textures.
  - `chatVision.test.ts`: image parts in the OpenAI/Anthropic formats, text-only history, the retry without images.
  - `documentText.test.ts`: real .docx (mammoth browser build) and real PDF (pdf.js legacy build) extraction from fixtures built in code (`src/test/assetFixtures.ts`: `docx`, `pdf`, `zip`).
  - `src/workspaces/chat/ChatAttachments.test.tsx`: 📎 upload, library picker, duplicates, errors, what is sent.
  - `siteTools.test.ts`, `webTools.test.ts`: website builder and web tools (mocked HTTP). `src/diagnostics/diagnostics.test.tsx`: bug reports.
- Reset shared state with `resetStores()` (`src/test/resetStores.ts`), plus `resetBlobStoreForTests()` and `resetAISettingsForTests()` where relevant.
- jsdom has no WebGL. Rendering logic is tested through `SceneGraph` and `Player` against real Three.js objects without a renderer, and the viewport's no-WebGL fallback is tested as a UI path.
- The export runtime bundle is built for real by the `nodewebRuntime()` Vite plugin and executed in jsdom (`src/export/export.test.ts`).

## Workflow coverage

| # | Workflow | Where |
|---|---|---|
| 1 | Cube → save → close → reopen | `src/test/workflows.test.ts` (stores, file actions, backend), `src/core/scene/scene.test.ts` |
| 2 | Node graph changes an object | `src/engine/*.test.ts` (engine), `src/runtime/player/player.test.tsx` |
| 3 | GLB import + material texture → save → reopen | `src/test/workflows.test.ts`, `src/workspaces/scene3d.test.tsx`, `src/core/assets/assets.test.ts` |
| 4 | Keyframe playback | `src/workspaces/timeline/Timeline.test.tsx` (UI + runtime) |
| 5 | Website export | `src/export/export.test.ts`, `src/workspaces/export/ExportWorkspace.test.tsx` |
| 6 | Click rotates | `src/engine/*.test.ts`, `src/runtime/player/player.test.tsx` (picking) |
| 7 | Scroll moves the camera | `src/engine/*.test.ts`, `src/runtime/player/player.test.tsx` |
| — | Presets (drag/drop and +) and New Project → demo | `src/presets/presets.test.ts`, `src/presets/presetsUi.test.tsx` |

## Known gaps

- **E2E:** Playwright specs exist (`e2e/`), but could not be run in the development sandbox because the browser download was blocked. They were last updated for the canvas test id and need a real run.
- **No pixel-level rendering tests:** WebGL output is verified manually.
- **AI servers and MCP clients:** real Ollama, LM Studio, OpenRouter and MCP clients were not exercised in the sandbox. Vision with a real model, and the PDF worker and image downscaling in a real browser/webview, are untested (jsdom has no canvas or workers; tests fall back to the original image bytes and the Node pdf.js build).
- **Tauri:** the native file dialogs, downloads and CSP need verification on Windows.
- **Presets:** drops are tested with synthetic drag events in jsdom. Real HTML5 drag-and-drop in a browser and in the Tauri webview, and the WebGL ground/object probe used for 3D drops, are unverified.
