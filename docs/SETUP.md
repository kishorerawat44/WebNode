# Setup

## Requirements

| Tool | Version | Needed for |
|---|---|---|
| Node.js | 22+ (`engines` allows ≥ 20.19) | everything |
| pnpm | 10.x through Corepack (`packageManager` pins it) | install, scripts |
| Rust | stable, plus the Tauri 2 prerequisites | desktop app only |
| Windows | WebView2 runtime, MSVC C++ build tools | desktop app on Windows |

## Windows PowerShell

```powershell
git clone https://github.com/kishorerawat44/WebNode.git
cd WebNode
corepack enable
pnpm install

pnpm dev          # browser build, http://localhost:5173
pnpm tauri:dev    # desktop app with native file dialogs
pnpm tauri:build  # installer in src-tauri/target/release/bundle
```

## Storage

| Build | Projects | Asset bytes |
|---|---|---|
| Desktop (Tauri) | `.nodeweb.json` files you pick, plus a recent-projects index | IndexedDB `nodeweb-assets` in the webview profile |
| Browser | IndexedDB | IndexedDB `nodeweb-assets` |

Asset bytes are **not** stored inside `.nodeweb.json`. To move a project with its assets to another machine, use **Export → Export project package** (`.nodeweb.zip`) and **File → Import Project Package…** on the other machine.

## AI providers (optional)

- **Mock:** works offline with no setup.
- **Ollama:** install Ollama, then run `ollama pull llama3.1`.
  - In the browser dev build, allow the dev origin first: `$env:OLLAMA_ORIGINS="http://localhost:5173"; ollama serve`.
  - The desktop app's CSP allows `http://127.0.0.1:11434` and `http://localhost:11434`.
- **OpenAI-compatible:** enter the base URL, model and API key in the AI tab settings. It works in the browser build if the endpoint allows CORS, but is **blocked in the desktop app** by the CSP. See `docs/AI_ASSISTANT.md`.

## Troubleshooting

- **`pnpm` not found:** run `corepack enable` in an elevated shell, or `npm i -g pnpm@10`.
- **3D viewport says WebGL2 is unavailable:** update the GPU drivers, or enable hardware acceleration in the browser.
- **Exported site shows no 3D when opened from disk:** serve the folder (`npx serve .`), because browsers block `fetch()` from `file://`.
