# NODEWEB

A visual, node-based desktop editor for interactive, animated 3D websites. You build pages, a 3D scene, keyframe animations and node-graph interactions, preview them, and export a static site. No code is needed.

Stack: Tauri 2, React 19, TypeScript, Vite, Three.js / React Three Fiber, @xyflow/react, Zustand and Tailwind. The animation engine is custom (no GSAP).

> Status: active development. See `docs/IMPLEMENTATION_PROGRESS.md` for the status of each feature and its known limitations. Native Windows/Tauri verification is still pending.

## What works today

| Area | Highlights |
|---|---|
| Projects | New, open, save, save as, recent projects, rename, duplicate, delete, crash recovery, unsaved-changes guard, central undo/redo, project-package (.nodeweb.zip) export and import |
| Website builder | Pages, sections, containers, headings, text, images, buttons, links, navigation, cards, 3D sections, video, spacers. Flex/grid layout, spacing, typography, desktop/tablet/mobile overrides, site theme |
| 3D editor | Primitives, text, GLB/glTF models, materials (colour, metalness, roughness, opacity, emissive, texture, normal map, UV), lights with shadows, cameras, gizmos, hierarchy |
| Assets | PNG, JPG, WebP, SVG, GLB, glTF import (picker or drag and drop), thumbnails, metadata, deduplication by SHA-256, replace, delete |
| Timeline | Keyframes for transforms, camera, material, light, visibility and opacity. Easing, loop, speed, scrubbing. Docked under the Canvas, 3D, Node Graph and Assets workspaces, so you can scrub and play while you watch the scene |
| Node editor | 37 typed nodes (inputs, logic, animation, outputs), validated wires, live values, comments, minimap, templates |
| Presets and demo | Presets rail: drag 14 website sections onto the Canvas, 8 3D presets (orb device, interactive cube, floating shapes, lighting, …) into the 3D view, and 5 interaction graphs onto objects or the node graph. New Project → *NOVA Orb demo site*: a finished 10-page 3D product launch with images, to learn from (`docs/PRESETS.md`) |
| Interactions | Click, hover, pointer, drag, keyboard, scroll and timers, driving the scene in Play mode, Preview and the exported site |
| Preview | Real document data in desktop, tablet, mobile and full-screen modes |
| Export | Static HTML/CSS/JS site, project package and asset package, with a validation report |
| AI assistant | Prompt → validated node-graph proposal → review → explicit apply (one undo step). Mock (offline), Ollama and OpenAI-compatible providers |
| Chat bot and MCP | Top bar → AI Chat: an AI edits scene, pages, timeline and node graph through 25 validated tools, with one undo step per reply. Attach your own **images, 3D models (GLB/glTF) and documents (.txt, .md, .docx, .pdf)** with 📎 or drag-and-drop; vision models also see the images. It can **build a complete animated website** from a prompt, pasted content or your files: pages, responsive layout, scroll animations, a 3D hero with animations and interactions, and free images from Openverse/Wikimedia. Connect local servers (Ollama, LM Studio, Jan, llama.cpp, vLLM, LocalAI), cloud services (OpenAI, Anthropic Claude, Google Gemini, OpenRouter, Groq, Mistral, DeepSeek, xAI Grok, Together, Fireworks, Cerebras, DeepInfra, Hugging Face, GitHub Models, NVIDIA, Moonshot, Qwen, SambaNova, Azure OpenAI) or any OpenAI-compatible endpoint. The same tools are available to external AI clients over MCP: `pnpm mcp:build`, then `node dist-mcp/nodeweb-mcp.mjs --project <file>` |

## Quick start (Windows PowerShell)

```powershell
# Requirements: Node.js 22+, Git. For the desktop app also Rust (stable) and the Tauri 2 Windows prerequisites (WebView2, MSVC build tools).
git clone https://github.com/kishorerawat44/WebNode.git
cd WebNode
corepack enable
pnpm install
pnpm dev            # browser build at http://localhost:5173
pnpm tauri:dev      # desktop app (needs Rust)
```

Tests and checks:

```powershell
pnpm test           # Vitest (unit, component, integration)
pnpm typecheck
pnpm lint
pnpm build
pnpm mcp:build       # MCP server → dist-mcp/nodeweb-mcp.mjs (see docs/MCP_AND_CHAT.md)
pnpm exec playwright install chromium; pnpm test:e2e   # browser E2E
```

More detail is in `docs/SETUP.md` and `docs/TESTING.md`.

## Documentation

| Doc | Contents |
|---|---|
| `docs/IMPLEMENTATION_PROGRESS.md` | Status of each feature, tests and limitations |
| `docs/ARCHITECTURE.md` | Layers, modules and the implementation map (§11) |
| `docs/PROJECT_FORMAT.md` | Project file, schema v2, migrations, packages |
| `docs/NODE_SYSTEM.md` | Node system, catalog, app integration (§12) |
| `docs/ANIMATION_SYSTEM.md` | Timeline and the custom animation engine |
| `docs/ASSET_SYSTEM.md` | Asset import, storage and limits |
| `docs/WEBSITE_BUILDER.md` | Elements, layout and responsive styles |
| `docs/EXPORT_SYSTEM.md` | Preview/export pipeline and validation |
| `docs/AI_ASSISTANT.md` | AI assistant pipeline, providers and security |
| `docs/MCP_AND_CHAT.md` | Chat bot, website builder, MCP server, tools, client configs (LM Studio, Claude Desktop, Cursor, VS Code, Open WebUI) |
| `docs/BUG_REPORTS.md` | Bug reports: what is captured, redaction, how to send one |
| `docs/SETUP.md`, `docs/TESTING.md` | Environment and test guide |

The isolated research labs are `node-lab/` (node engine) and `ai-lab/` (AI graph generation). The app uses them through their public APIs.
