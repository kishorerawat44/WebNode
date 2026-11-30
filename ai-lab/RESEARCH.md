# RESEARCH.md — AI Lab audit and decisions

Audit done before writing code, on `main@8921c80` (PR #6 Node Lab merged). Everything below was read in the repository, not assumed.

## 1. What was read

| Source | Finding that shaped the AI Lab |
|---|---|
| `AGENTS.md` | Commit format `<type>(<scope>): …`; no dist/node_modules/secrets in git; docs updated with code; stop and ask on rule conflicts. |
| `PROJECT_MASTER_PLAN.md` §12 | 25 phases. **No AI / LLM feature in any phase.** Node graph data system = Phase 6, execution engine = Phase 7, node editor = Phase 5. Phase gate D7 still blocks Phase 4+. |
| `docs/ARCHITECTURE.md` §2/§3/§9 | Document model owns graphs; editor-only data must not leak into the runtime. The AI Lab therefore produces *document data* (a graph), never code. |
| `docs/NODE_SYSTEM.md` §1–§4, §11 | Graph schema (§4): nodes `{id, type, category, params, position}` + edges `{source, sourcePort, target, targetPort}`. §11 catalog is the source of truth for node types. |
| `node-lab/README.md`, `NODE_CONTRACT.md` | Standalone library, no runtime deps, public API in `src/index.ts`. Contract §2 port rules, §7 serialization, §8 registry. |
| `node-lab/src/core/*.ts` | Exact rules used by the validator (see §2). |
| `node-lab/src/nodes/**` (via the registry at runtime) | 28 nodes; real ids/ports/params dumped from `createNodeLibrary()` — see §3. |
| `node-lab/src/examples/*` | Example graph style (`mouseParallax` uses normalized mouse −1..1 → Map Range → Smooth). |
| `node-lab/integration/NODEWEB_IMPORT_GUIDE.md` | Nothing is imported into NODEWEB; NODEWEB has no registry until Phase 6. |
| `git` / `gh pr list` | PRs #1–#6 merged; working tree clean at start. |

## 2. Node Lab API actually used (verified against source)

- `createNodeLibrary(): NodeRegistry` — `list()` (sorted), `get`, `has`.
- `NodeDefinition`: `type, typeVersion, category, kind, label, description, keywords?, inputs, outputs, params, provisional?, docs {whenToUse, example}`.
- Ports: `type` is a `PortType` (`float | bool | vec2 | vec3 | vec4 | trigger`) **or** `{param, map}` (param-typed); inputs have `required?`, `default?`, `acceptsBroadcast?`, `visibleWhen?`.
- Params: controls `number | slider | toggle | select | color | text` with `default`, `min/max/integer`, `options`, `pattern`.
- **Inline values for optional inputs are stored in `params[inputId]`** (Node Lab LD-8) — e.g. Compare `b`, Clamp `min/max`, Map Range `fromMin…`.
- `validateParams(def, raw)` never throws; it returns *warnings* (`INVALID_PARAM`, `PARAM_OUT_OF_RANGE`, `PARAM_NOT_INTEGER`, `INVALID_INLINE_VALUE`) and info `UNKNOWN_PARAM`, and substitutes defaults. **The AI Lab promotes all of these to errors** — an AI must not rely on silent correction.
- `parseGraph(input, registry)` throws `GraphFormatError` only for structural problems; requires `category ∈ CATEGORIES`, finite `position`, boolean `collapsed`. **There is no graph-level version field** → the AI Lab wraps graphs in a versioned envelope.
- `compileGraph(graph, registry)` → `rejected[] {edge, code}` with codes `DUPLICATE_EDGE_ID, DANGLING_EDGE, MISSING_TYPE_EDGE, SELF_LOOP, UNKNOWN_PORT, TYPE_MISMATCH, FAN_IN, DUPLICATE_EDGE, CYCLE`, and diagnostics incl. `MISSING_NODE_TYPE, FUTURE_NODE_VERSION, REQUIRED_INPUT`.
- `canConnect(from, to, acceptsBroadcast)`: same type; `bool→float`; `trigger→float`; `trigger→bool`; `float→vecN` only into broadcast inputs; everything else rejected with a reason ("Use Compare", "Use Split Vector or Combine Vector").
- `createRuntime(registry, graph).step({delta, input})`, `getOutput(nodeId, port)` — used by tests to *run* every generated example.

## 3. Catalog snapshot (28 nodes)

input: `mousePosition` (position vec2 −1..1 normalized, pixels, inside), `mouseClick` (clicked trigger, isDown bool), `scrollProgress` (progress), `scrollPosition`, `keyboard` (pressed, down, up; `key` = KeyboardEvent.code), `time` (seconds, delta; speed 0..10), `viewportSize` (size, aspect, pixelRatio).
logic: `number`, `vector` (vec3), `color` (vec4, **no inputs**), `math` (a, b; 15 ops), `mapRange`, `clamp`, `smooth` (frame; halfLife 0.001..10), `compare` (→ bool), `switch` (valueType), `trigger` (bool → fired trigger), `random` (resample trigger), `distance` (size 2|3), `blend` (valueType), `splitVector`/`combineVector` (size), `and`, `or`, `not`.
animation: `animationProgress` (provisional LD-7), `easing` (4 presets), `loop` (provisional LD-6).
No output/sink nodes, no effects, no 3D (BLOCKED waves 4–5).

## 4. Decisions

| # | Decision | Why |
|---|---|---|
| AD-1 | **Branch is `arena/74ac25d3-webnode`, not the requested `agent/ai-lab-generator`.** | The Arena session fixes the working branch; it cannot be renamed (same situation as Node Lab LD-1). |
| AD-2 | Isolated pnpm project in `ai-lab/`, dev dependencies only; **zero runtime dependencies** (providers use built-in `fetch`). | Isolation rule; nothing added to the root `package.json`. |
| AD-3 | The Node Lab is imported from source through **one file** (`src/catalog/nodeLab.ts`). | Swapping to the real NODEWEB registry (Phase 6) changes one import. |
| AD-4 | Catalog is built **dynamically** from the registry at runtime. | Never hard-code node lists; new nodes appear automatically; removed nodes cannot be generated. |
| AD-5 | A deterministic **planner** (13 recipes) proposes a graph which is sent to the AI as a suggestion. The mock provider returns it. | Gives small/local models a correct starting point, makes the mock meaningful, and keeps graphs minimal. Planner output is itself validated in tests. |
| AD-6 | AI response format is a compact draft (`id, type, params` only); `category`, `typeVersion`, `position`, `collapsed` are filled from the catalog / layout. | Fewer fields for the model to get wrong; category can never disagree with the catalog. |
| AD-7 | Validation = AI Lab strict checks **plus** the real `parseGraph` + `compileGraph`. | One source of truth for connection rules; the AI Lab adds what the engine tolerates (param warnings, unused nodes, outputs, limits, security). |
| AD-8 | Graph results expose `outputs[]` (nodeId, port, label). | The Node Lab has no sink nodes; a graph's result must be named to be bindable later, and it lets the validator detect dead ends. |
| AD-9 | Envelope `{format: "nodeweb-ai-lab/graph", version: 1, graph, outputs, meta}`. | `parseGraph` has no graph version; versioning is required. |
| AD-10 | Type-selecting params (`valueType`, `size`) must be explicit when their ports are connected (`MISSING_REQUIRED_PARAM`). | Node Lab params all have defaults, so "missing required param" otherwise has no meaning; omitted `valueType` is the most common cause of type errors (e.g. Blend of colours with default `float`). |
| AD-11 | Unsupported features (particles, glow, blur, 3D, audio, hover…) are detected and reported; weak matches are refused when they are present. | Never fake a graph for something the catalog cannot do. |

## 5. Adapted suggestions

- "animated color (Time → Math → Color)": `logic.color` has no inputs, so Time → Math(sin) → Map Range drives the factor of a `logic.blend` between two Color nodes.
- "hover" has no node (the catalog has Mouse Position/Inside but no hover state with element hit-testing) — reported as unsupported.
- Animation Progress and Loop are provisional in the Node Lab (LD-7, LD-6); examples using them say so.

## 6. Scope

The AI Lab is **outside the roadmap**. It is a research prototype that does not touch `src/`, `src-tauri/`, app stores/UI or root dependencies, and must not be integrated until the user approves it and the relevant phases (6/7, and a phase owning AI features) exist.
