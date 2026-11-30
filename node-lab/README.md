# NODEWEB Node Lab

An **isolated** library of NODEWEB nodes: typed definitions, a deterministic evaluator, and tests. It turns the researched catalog in `docs/NODE_SYSTEM.md` §11 into working, copyable code **without touching the NODEWEB app**. The app UI, stores, runtime and root `package.json` are all untouched, and nothing is integrated. Phase gates (D7 → Phase 4 → … → Phase 6/7) still apply before any of this enters the app. See `integration/NODEWEB_IMPORT_GUIDE.md`.

## Status

28 of the catalog's 57 entries are implemented and **COMPLETE** (code, node tests, conformance tests and README). 26 are **BLOCKED** by renderer, animation-runtime or website-builder prerequisites, and 3 are **NOT STARTED** (deferred in the catalog). The live numbers are in `NODE_MANIFEST.json` and `NODE_INVENTORY.md`, both generated from a real test run.

| Group | Nodes |
|---|---|
| values | Number, Vector, Color |
| math | Math, Clamp, Map Range, Blend, Smooth, Random |
| logic | Compare, AND, OR, NOT, Switch, Trigger |
| vector | Split Vector, Combine Vector, Distance |
| inputs | Time, Mouse Position, Mouse Click, Scroll Progress, Scroll Position, Viewport Size, Keyboard |
| animation | Easing, Loop (provisional), Animation Progress (provisional) |

## Quick start

```bash
cd node-lab
corepack pnpm install --frozen-lockfile
corepack pnpm check        # typecheck, lint, tests, build smoke, README/manifest/inventory checks, compat
```

| Script | Does |
|---|---|
| `pnpm test` | Vitest: core, every node, conformance (all nodes), examples, integration |
| `pnpm typecheck` / `pnpm lint` | `tsc` (strict) / ESLint (mirrors the root rules, so the root `eslint .` passes too) |
| `pnpm build` | Compiles `src/` to `dist/`, imports the plain JS and runs every example from it, then deletes `dist/` (`node tools/smoke-build.ts --keep` to keep it) |
| `pnpm nodes:list [--json] [--search=x]` | Lists nodes with ports and settings |
| `pnpm readmes` / `readmes:check` | Generates node READMEs from definitions / fails on drift |
| `pnpm manifest` | Runs the tests with the JSON reporter, then writes `NODE_MANIFEST.json` and `NODE_INVENTORY.md` |
| `pnpm manifest:validate` / `inventory:check` | Fails on duplicate ids, missing files, stale data, or a status not backed by passing tests |
| `pnpm compat` | Checks the lab against the app's schema (`src/core/document/types.ts`, read-only) |

Requires Node ≥ 22.18, which runs the `.ts` tools directly, and pnpm 10 via corepack.

## Use

```ts
import { createNodeLibrary, createNode, connect, createRuntime, createInput } from './src/index.ts';

const library = createNodeLibrary();
const graph = {
  nodes: [
    createNode(library, 'input.mousePosition', 'mouse'),
    createNode(library, 'logic.splitVector', 'split', { size: 2 }),
    createNode(library, 'logic.smooth', 'smooth', { halfLife: 0.2 }),
  ],
  edges: [connect('e1', 'mouse', 'position', 'split', 'vector'), connect('e2', 'split', 'x', 'smooth', 'target')],
};
const runtime = createRuntime(library, graph);
runtime.step({ delta: 1 / 60, input: createInput({ pointer: { x: 400, y: 300, inside: true }, surface: { width: 800, height: 600 } }) });
runtime.getOutput('smooth', 'value'); // 0
```

In a browser, `createInputCapture({ surface })` (`src/runtime/inputCapture.ts`) turns DOM events into the per-frame `input` snapshot.

## Layout

```
node-lab/
  src/core/          contract & engine: types, values, ports, params, registry, serialization, compile, runtime, input
  src/runtime/       inputCapture.ts — DOM → InputSnapshot adapter
  src/nodes/<group>/<Name>/{Name.node.ts, Name.test.ts, README.md}
  src/nodes/index.ts explicit registration list (NODE_ENTRIES)
  src/examples/      7 real example graphs + Mermaid diagrams
  src/index.ts       public API
  tests/             core tests, conformance suite, examples, integration (jsdom)
  tools/             list-nodes, export-manifest, validate-manifest, generate-readmes, generate-inventory, smoke-build
  integration/       import contract, compatibility check, NODEWEB_IMPORT_GUIDE.md
  NODE_CONTRACT.md   the definition contract
  NODE_INVENTORY.md  catalog inventory (generated)
  NODE_MANIFEST.json machine-readable manifest (generated)
  NODE_FACTORY_PROGRESS.md  sprint log, decisions (LD-n), issues
```

Every node file is self-contained and readable on its own (in Notepad, too). It imports only from `src/core/`, so copying a node means copying its folder plus `src/core/`.

## Dependencies

**No runtime dependencies.** All node logic is native TypeScript. The dev dependencies are TypeScript, Vitest, ESLint, typescript-eslint, globals, @types/node and jsdom (for the input-capture test). They are pinned in this folder's `package.json` only. For licences and rejected libraries, see `NODE_FACTORY_PROGRESS.md` §5.
