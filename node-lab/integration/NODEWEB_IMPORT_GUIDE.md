# NODEWEB_IMPORT_GUIDE.md — bringing Node Lab nodes into NODEWEB

> **Status: prototype only. Nothing has been imported.** NODEWEB has no node registry yet; that is Phase 6, after gate D7 and Phase 4/5. This guide and the code next to it define and test *how* the import will work. Running it against the real app has to wait for those gates.

## Files

| File | What it is |
|---|---|
| `import-contract.ts` | `HostRegistry` (what the app's registry must expose), `planImport`, `applyImport` (all-or-nothing), `signatureOf`, `portTypesUsed`, `toAppNodeGraph` (lab graph → app schema-v1 `nodeGraph`). |
| `compatibility-check.ts` | `pnpm compat`. Reads the app's `src/core/document/types.ts` (read-only) and checks the lab against it. Lists what the app still needs. |
| `../tests/integration/importContract.test.ts` | Tests every import path against a mock registry, plus the checker against the real app schema. |

## What `pnpm compat` checks today

- **Fails** on real incompatibilities:
  - the lab's category ids differ from the app's `NodeCategory`
  - duplicate type ids
  - invalid definitions
  - an example graph whose converted nodes don't have exactly the app `GraphNode` keys
- **Lists (informational) what the app still needs** before an import can run:
  - a node registry (Phase 6)
  - `typeVersion` on `GraphNode` (ND-1 / G7)
  - the port type system: `bool` is ND-2, trigger rules are ND-4
  - the host features in `REQUIRED_FEATURES`
  - gate D7

Current output (2026-11-30): **compatible**. All 6 categories match, and all 7 examples fit the schema-v1 node shape. There are 8 readiness items.

## Import algorithm (`planImport` → `applyImport`)

For each lab definition:

| Situation | Action |
|---|---|
| Type id not in the host | `add` |
| Same id, same `typeVersion`, same `signatureOf` (ports, params, kind) | `skip` (idempotent re-import) |
| Same id, same version, different signature | `conflict`: bump `typeVersion` and add `migrate()` |
| Host has a newer version | `conflict`: never downgrade |
| Lab has a newer version and `migrate()` | `upgrade` |
| Lab has a newer version without `migrate()` | `conflict` |
| Category, kind or any port type (over every value of type-choosing settings) unknown to the host | `reject` |
| Duplicate id inside the package | `reject` |

The whole import is **blocked** when the host speaks another `IMPORT_CONTRACT_VERSION` or lacks a required feature. `applyImport` registers nothing unless the whole plan is `ok`, so a host is never left half-updated.

## Future command: `pnpm nodeweb:import-nodes`

**Not added.** The root `package.json` is out of scope for the Node Lab. When Phase 6 is approved, the intended flow is:

1. In NODEWEB, implement `HostRegistry` on top of the real registry (`src/engine/graph/registry.ts` per §11.11), and add `typeVersion` to `GraphNode` with a schema migration (TD-016).
2. Copy the folders that are needed: `node-lab/src/core/` → `src/engine/graph/` + `src/engine/execution/`, and `node-lab/src/nodes/<group>/<Name>/` → `src/engine/nodes/<category>/<Name>/`. Every node imports only from `core/`. Adapt the relative import paths, or keep the lab layout.
3. Add a root script: `"nodeweb:import-nodes": "node node-lab/integration/import-nodes.ts"`. That script would:
   - build the host profile;
   - run `planImport(ALL_NODES, host)` and print the plan;
   - stop on any conflict or reject;
   - with `--apply`, call `applyImport`.
4. Run `pnpm compat` and the app's own tests. Run the lab's tests inside the app's Vitest config. Then follow Phase 7's exit test (`Time → Transform`).

## Mapping lab names to NODE_SYSTEM §11.11

| Lab | NODE_SYSTEM §11.11 |
|---|---|
| `src/core/types.ts`, `ports.ts`, `params.ts`, `registry.ts` | `src/engine/graph/` (portTypes, registry, validateGraph) |
| `src/core/compile.ts`, `runtime.ts`, `input.ts` | `src/engine/execution/` (evaluate, context) |
| `src/core/serialization.ts` | merged into `src/core/document/serialize.ts` + `migration.ts` (TD-016) |
| `src/runtime/inputCapture.ts` | Phase 13 input-capture system |
| `src/nodes/<group>/<Name>/` | `src/engine/nodes/<category>/<Name>/` |

## Known gaps to resolve during integration

- **Document model.** The app's `GraphNode` has no `typeVersion`. `toAppNodeGraph` drops it and reports nodes above v1 (`versionLoss`), so the caller can refuse instead of losing data.
- **Undo.** Blend/Switch `valueType` changes must remove incompatible edges in one undo step (§11.6). The lab provides `pruneIncompatibleEdges`, and the app's history must wrap it.
- **Editor shortcuts.** Keyboard must not capture editor shortcuts in preview (TD-020 scopes). `inputCapture.ts` ignores text fields only.
- **Provisional nodes.** Loop (LD-6) and Animation Progress (LD-7) need confirmation in Phase 12 / TD-002 before import.
