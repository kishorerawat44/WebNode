# AI Assistant (Phase J)

The assistant turns a plain-language prompt into a **node graph proposal**. Nothing changes until you review the proposal and press **Apply**. It never writes code and never invents node types: every node it proposes comes from the live app registry.

## Where

Right dock → **AI** tab (`src/workspaces/assistant/AssistantPanel.tsx`). The tab is lazy-loaded, so the AI Lab code stays out of the main bundle.

## Pipeline

| Stage | What happens | Code |
|---|---|---|
| Intent | Pulls concepts (click, scroll, rotation…) out of the prompt | AI Lab `generateGraph` |
| Plan | Matches a built-in recipe, or lets the model design from the catalog | AI Lab |
| Generate | The provider returns a JSON graph envelope | AI Lab providers |
| Repair | Up to 3 repair round-trips with validator feedback | AI Lab |
| Validate | Schema, catalog (app registry), ports, types and cycles | AI Lab validator plus `appCatalog()` |
| Preview | Re-ids the nodes, lists the object bindings and outputs, simulates 1 s for the output values | `src/ai/assistant.ts` |
| Approve / Apply | You bind objects, connect outputs and choose add or replace, then Apply | `applyProposal` |

`applyProposal` (`src/ai/assistant.ts`):
- Runs inside one `documentStore.updateDocument`, so it is **one undo step**.
- Gives every proposed node and wire a fresh id, so there are no collisions with the existing graph.
- **Object binding:** the model never chooses scene objects. Each node with an `object` parameter must be bound by the user, otherwise Apply fails.
- **Output targets (optional):** each graph output can drive a scene object. Colours (vec4) go through `output.setColor`, booleans through `output.setVisible`, and anything else through `output.setProperty` with a numeric property you choose.
- **Mode:** *Add* (the default) keeps the existing graph. *Replace* removes it and stays disabled until you tick the confirmation box.
- **Dry run:** the combined graph runs for 30 engine steps. Rejected wires or engine errors abort the apply, and the document is left untouched.

## Providers and settings

Open them with the gear icon in the panel (`src/ai/aiSettings.ts`).

| Provider | Defaults | Notes |
|---|---|---|
| Mock | — | Offline and deterministic. Knows only the built-in recipes; any other prompt gets "unsupported". Used by every test. |
| Ollama | `http://127.0.0.1:11434`, `llama3.1` | Local. In the browser dev build, start Ollama with `OLLAMA_ORIGINS` set to the dev origin. |
| OpenAI-compatible | `https://api.openai.com/v1`, `gpt-4o-mini` | Needs an API key. |

- **Test connection** checks that the server answers. For Mock it reports offline success.
- **API key:**
  - Kept in memory only, unless you tick *Remember key on this device*. It is then stored **unencrypted** in localStorage (`nodeweb.ai.settings`).
  - It is never written to project files or exports.
  - No keys are hardcoded.
- **Base URLs** must be `http(s)`.
- **Timeout:** 120 s. Generation can be cancelled.

## Desktop security policy (decision)

The Tauri CSP `connect-src` allows any local server (`http://localhost:*`, `http://127.0.0.1:*`) and the fixed origins of the cloud services in the provider catalog (`src/ai/providers.ts`; a test keeps the two in sync). See `docs/MCP_AND_CHAT.md` for the list and for CORS.

Other remote endpoints are **blocked in the desktop app** on purpose. Allowing `https:` in general would let any page script reach any host. To support them properly, route the requests through a Tauri-side command that holds the key, as recommended in `ai-lab/ARCHITECTURE.md`. That is not built yet.

In the browser build, remote endpoints work when the server allows CORS.

## Settings UI and Chat

The provider settings live in `src/workspaces/assistant/AISettingsSection.tsx` and are shared by the AI Assistant and the Chat panel.
- **AI service** picks from the catalog in `src/ai/providers.ts`: 6 local servers, 19 cloud services, a custom OpenAI-compatible endpoint, and the mock.
- Each service keeps its own key.
- *Load models from server* uses `GET /models`.
- For Anthropic and Azure, the Assistant uses an adapter over the Chat client (`createProvider` in `src/ai/aiSettings.ts`).

The **Chat** bot edits the whole project (scene, pages, timeline, node graph) through tool calling, and the same tools are exposed over **MCP**. See `docs/MCP_AND_CHAT.md`.

## Tests

All tests are offline and use the mock provider.
- `src/ai/assistant.test.ts` (7 tests) covers:
  - The catalog comes from the app registry.
  - Generate → apply → the runtime drives the bound property.
  - Repair of a faulty answer.
  - An invented node type is rejected.
  - Binding is required.
  - Add vs replace.
  - The key is not persisted unless *remember* is set.
  - Base URL validation.
  - The connection test: mock passes, an unreachable server fails.
- `src/workspaces/assistant/AssistantPanel.test.tsx` (4 tests) covers:
  - Generate, review, replace stays disabled until confirmed, apply, one undo step.
  - An unsupported prompt shows errors and applies nothing.
  - Provider settings and the connection test.
  - The lazy AI tab in the right dock.

## Limitations

- Real Ollama and OpenAI providers were not exercised here (no network in CI). Their request code is covered by AI Lab's injected-fetch tests.
- The desktop app cannot reach remote providers (see above).
- Proposals only add or replace whole graphs. They cannot edit existing nodes in place.
- The mock only knows the AI Lab example recipes.
