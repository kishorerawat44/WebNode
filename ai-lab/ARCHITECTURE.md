# ARCHITECTURE.md — AI Lab

## Pipeline

```
prompt
  │ analyzer/analyze.ts        sanitize (control chars, 2000 chars), detect concepts, amount, speed, axes,
  │                            duration, threshold, range, key, colours, comparison, unsupported features
  ▼
Intent
  │ planner/plan.ts            score 13 recipes, build the best one with settings filled from the Intent;
  │                            skip recipes whose node types are missing from the registry
  ▼
GraphPlan | null
  │ catalog/retrieval.ts       choose ≤ 10 relevant catalog entries (planned nodes always included)
  │ prompts/build.ts           system (rules + format) | user (catalog + connection rules + analysis + plan
  │                            + current graph + fenced user request)
  ▼
ChatMessage[]
  │ providers/*                AIProvider.complete() — mock | ollama | openai-compatible | custom
  ▼
response text
  │ serialization/format.ts    strict JSON extraction (bare object or one code fence)
  │ validation/validate.ts     schema → security/limits → ids → catalog whitelist + params
  │                            → Node Lab parseGraph + compileGraph → outputs / unused / dead ends / depth
  ▼
ValidationResult ──invalid──► repair/repair.ts: errors + relevant catalog entries → provider (≤ 3 rounds)
  │ valid
  ▼
GraphEnvelope { format, version, graph (exact Node Lab schema), outputs, meta }
```

`generator/generate.ts` wires the stages and implements the contract
`generateGraph({prompt, catalog, currentGraph}) → {graph, validation, explanation, warnings, details}`.

## Module rules

- **One Node Lab import point**: `src/catalog/nodeLab.ts`. Nothing else imports `../node-lab`.
- **Provider-independent engine**: the engine only knows `AIProvider { id, label, complete(request) }`. Providers are registered by name in `providers/index.ts` (`registerProvider`).
- **No hidden fixing**: the validator never edits a graph; problems become errors and go to repair.
- **Catalog decides structure**: `category`, `typeVersion` come from the catalog; `position` from `layout/`; the AI only supplies `id`, `type`, `params`, edges and outputs.
- **Pure and deterministic** except providers: same prompt + mock provider ⇒ byte-identical graph (tested).

## Why a planner

Small local models often produce plausible but invalid graphs. The planner gives the model a validated starting point that already uses the right ports and settings; the model may change it if the request needs more. The mock provider simply returns the plan, which makes the whole pipeline testable offline. Requests no recipe covers still go to the model with the relevant catalog and no plan (live providers can design those; the mock answers "unsupported").

## Data formats

See GRAPH_GENERATION.md for the draft (AI) format, the envelope and the error list.

## How it attaches to NODEWEB later (not done; needs approval)

Pre-conditions: D7 passed, Phase 5 (node editor), Phase 6 (graph data system + registry), Phase 7 (execution engine), and an approved phase/decision that owns AI features (none exists in PROJECT_MASTER_PLAN today).

1. **Catalog**: replace the re-exports in `src/catalog/nodeLab.ts` with the NODEWEB registry (Phase 6). `buildCatalog(registry)` stays unchanged as long as definitions keep the Node Lab contract (they are planned to — see `node-lab/integration/NODEWEB_IMPORT_GUIDE.md`).
2. **Graph format**: the envelope's `graph` is already the schema-v1 `nodeGraph` shape plus `typeVersion`. Import = take `envelope.graph`, re-id nodes if they collide with the document, add as one undoable command.
3. **Outputs**: map `outputs[]` to bindings or to sink nodes once output nodes exist (wave 4).
4. **UI**: a prompt box in the node editor calls `generateGraph({prompt, catalog, currentGraph: selectedGraph})`, shows `validation` / `warnings`, and inserts only when `graph !== null`.
5. **Providers in the desktop app**: network providers must run where API keys are safe — a Tauri command (Rust side) or a user-configured local Ollama. Keys must never be stored in the project document. Tauri capabilities need an explicit HTTP allowlist.
6. **Tests**: move `tests/` into the app's Vitest config; keep the mock provider as the default for CI.
