# NODEWEB AI Lab

An **isolated** prototype that turns a natural-language request into a **valid Node Lab graph**:

```
"Create a subtle parallax effect that follows the mouse"
        ↓
Mouse Position → Split Vector → Map Range ×2 → Smooth ×2 → Combine Vector   (validated, runnable JSON)
```

It is **not integrated into NODEWEB**. It does not touch `src/`, `src-tauri/`, the app UI/stores or the root `package.json`. It reads the Node Lab (`../node-lab`) from source and has no runtime dependencies.

## Status

| Area | State |
|---|---|
| Engine (analyzer → retrieval → planner → AI → parser → validator → repair) | working |
| Mock provider (offline, deterministic) | working, used by all tests |
| Ollama / OpenAI-compatible providers | implemented and unit-tested with a fake `fetch`; **not exercised against a live server in this sandbox** (see PROVIDER_SETUP.md) |
| Validation (24 error types) + bounded repair (≤ 3) | working |
| Examples | 14 prompts + 2 unsupported, all generated, validated and run in the Node Lab runtime |
| Demo UI (`pnpm ui`) | working (zero-dependency `node:http` + one HTML page) |
| Tests | 121 Vitest tests, offline |

## Quick start

```bash
cd ai-lab
corepack pnpm install
corepack pnpm check          # typecheck, lint, test, build (smoke), examples — offline, mock provider
corepack pnpm generate "fade in the heading while scrolling from 10% to 40%"
corepack pnpm examples
corepack pnpm ui             # http://localhost:5180
```

Live models (optional): see [PROVIDER_SETUP.md](PROVIDER_SETUP.md).

```bash
AI_PROVIDER=ollama OLLAMA_MODEL=qwen2.5:7b corepack pnpm generate "click to randomize rotation"
```

## Use from code (integration contract)

```ts
import { generateGraph } from './src/index.ts';

const { graph, validation, explanation, warnings } = await generateGraph({
  prompt: 'Animate the background colour between red and blue every 4 seconds',
  catalog,        // optional: defaults to the full Node Lab catalog
  currentGraph,   // optional: graph being edited (context)
});
// graph: { format: 'nodeweb-ai-lab/graph', version: 1, graph: <Node Lab Graph>, outputs, meta } | null
// graph is null unless validation.valid — an invalid graph is never returned.
```

## Scripts

| Script | What it does |
|---|---|
| `typecheck` | `tsc` over src, tests, tools, ui |
| `lint` | ESLint (same rules as the Node Lab) |
| `test` | Vitest, 121 tests, offline |
| `build` | Compile to `dist/`, import the JS and generate every example from it, then delete `dist/` |
| `examples` | Generate + validate + run all examples (`-- --out dir` writes the JSON) |
| `generate "<prompt>"` | Prompt → graph JSON on stdout (`-- --out f.json`, `--verbose`) |
| `ui` | Demo server on `0.0.0.0:${PORT:-5180}` |
| `check` | All gates in order |

## Layout

```
ai-lab/
  src/
    analyzer/      prompt → Intent (concepts, amounts, ranges, keys, colours, unsupported features)
    catalog/       nodeLab.ts (only Node Lab import), catalog builder, relevant-node retrieval, context rendering
    planner/       13 recipes → minimal graph plan (only real nodes)
    prompts/       system / catalog / request / repair prompt parts
    providers/     interface, mock, ollama, openai-compatible, env factory
    serialization/ response format, strict JSON extraction, envelope, draft → Node Lab graph
    layout/        deterministic layered positions, depth
    validation/    validateResponse (all checks), suggestions
    repair/        bounded validate → repair loop
    generator/     generateGraph (the contract)
    security/      limits, unsafe-content scan
    examples/      example prompts + expected shapes
    index.ts       public API
  tests/  tools/  ui/
```

## Docs

- [ARCHITECTURE.md](ARCHITECTURE.md) — pipeline, modules, data flow, how it attaches to NODEWEB later
- [GRAPH_GENERATION.md](GRAPH_GENERATION.md) — formats, prompt system, validation errors, repair
- [PROVIDER_SETUP.md](PROVIDER_SETUP.md) — mock / Ollama / OpenAI / OpenRouter, adding providers, limitations
- [SECURITY.md](SECURITY.md) — threat model and controls
- [EXAMPLES.md](EXAMPLES.md) — all examples and adaptations
- [RESEARCH.md](RESEARCH.md) — audit and decisions (AD-1…AD-11)
