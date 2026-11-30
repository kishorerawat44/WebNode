# NODE_FACTORY_PROGRESS.md — Node Lab coding sprint

This sprint turned the researched catalog into tested code, isolated in `node-lab/`. The root `NODE_FACTORY_PROGRESS.md` (the research sprint record) is unchanged.

## 1. Sprint log

| Item | Value |
|---|---|
| Date | 2026-11-30, one session |
| Branch | `arena/498224df-webnode` from `main@ffa9cf2`. The session branch name is fixed by the environment, so the requested `agent/node-lab-factory` could not be used (LD-1). |
| Scope | `node-lab/` only. No changes to the app UI, editor, stores, runtime, registry, palette, root `package.json`, milestones or phases. No integration and no merge. |
| Catalog source | `docs/NODE_SYSTEM.md` §11.6–§11.8 and root `NODE_FACTORY_PROGRESS.md` (read-only) |
| Toolchain | Node 22.22.3, pnpm 10.34.9 (corepack), TypeScript 5.9.3, Vitest 5.1.2, ESLint 9.39.5 |
| Root baseline before the sprint | `pnpm lint` OK, `pnpm typecheck` OK, `pnpm test` 175/175 |
| Phases run | audit → core → 28 nodes → tests → input adapter → examples → tools → integration prototype → docs → final validation |
| Time per node | Not tracked per node: nodes were written in batches inside one session. |

## 2. Result

| Metric | Value |
|---|---|
| Catalog entries | 57 |
| Implemented | 28, all COMPLETE (code + node tests + conformance tests + README) |
| Blocked | 26 (mouseHover; wave 3 Timeline/Keyframe; wave 4 3D; wave 5 effects; wave 6 website) |
| Not started | 3 (Delay, Sequence, Liquid, all deferred in the catalog) |
| Provisional | 2 (Loop LD-6, Animation Progress LD-7) |
| Tests | 509 passed, 0 failed, 0 skipped (38 files). Exact numbers are in `NODE_MANIFEST.json` → `tests`. |

## 3. Per-node status

Every node has no runtime dependencies. Its files are `src/nodes/<group>/<Name>/{<Name>.node.ts, <Name>.test.ts, README.md}`. "Tests" means the node's own test count plus 9 conformance tests (`tests/core/conformance.test.ts`), as of the last `pnpm manifest`.

| ID | Folder | Status | Tests | Issues found / notes | Remaining |
|---|---|---|---|---|---|
| `logic.number` | values/Number | COMPLETE | 3 + 9 | — | — |
| `logic.vector` | values/Vector | COMPLETE | 3 + 9 | — | — |
| `logic.color` | values/Color | COMPLETE | 5 + 9 | sRGB → linear like three.js `Color` | — |
| `logic.math` | math/Math | COMPLETE | 21 + 9 | Euclidean modulo (LD-4) | — |
| `logic.clamp` | math/Clamp | COMPLETE | 5 + 9 | — | — |
| `logic.mapRange` | math/MapRange | COMPLETE | 9 + 9 | Shaped modes always clamp (LD-5) | — |
| `logic.blend` | math/Blend | COMPLETE | 5 + 9 | — | The editor must prune edges in one undo step (app side) |
| `logic.smooth` | math/Smooth | COMPLETE | 7 + 9 | Frame-rate independence tested (30 vs 144 fps) | — |
| `logic.random` | math/Random | COMPLETE | 8 + 9 | Per-node Mulberry32 (no global seed) | — |
| `logic.compare` | logic/Compare | COMPLETE | 15 + 9 | — | — |
| `logic.and` | logic/And | COMPLETE | 6 + 9 | Bug 1 (fixed) | — |
| `logic.or` | logic/Or | COMPLETE | 5 + 9 | — | — |
| `logic.not` | logic/Not | COMPLETE | 3 + 9 | — | — |
| `logic.switch` | logic/Switch | COMPLETE | 4 + 9 | — | Same edge-pruning note as Blend |
| `logic.trigger` | logic/Trigger | COMPLETE | 5 + 9 | One-frame pulse (LD-9) | — |
| `logic.splitVector` | vector/SplitVector | COMPLETE | 3 + 9 | Bug 3 (fixed) | — |
| `logic.combineVector` | vector/CombineVector | COMPLETE | 4 + 9 | — | — |
| `logic.distance` | vector/Distance | COMPLETE | 4 + 9 | — | — |
| `input.time` | inputs/Time | COMPLETE | 6 + 9 | Delta clamp 0.1 s; frame-rate test | — |
| `input.mousePosition` | inputs/MousePosition | COMPLETE | 4 + 9 | `NO_SURFACE` info when the surface has no size | — |
| `input.mouseClick` | inputs/MouseClick | COMPLETE | 3 + 9 | Page-level only (per §11.7) | Object/section targets: Phases 10/19 |
| `input.scrollProgress` | inputs/ScrollProgress | COMPLETE | 3 + 9 | `scope` = page only | Section scope: Phase 17 |
| `input.scrollPosition` | inputs/ScrollPosition | COMPLETE | 1 + 9 | — | — |
| `input.viewportSize` | inputs/ViewportSize | COMPLETE | 2 + 9 | Aspect is 0 when the height is 0 | — |
| `input.keyboard` | inputs/Keyboard | COMPLETE | 3 + 9 | Port names follow §11.7 (LD-11) | Editor-shortcut scoping (TD-020) is app side |
| `animation.easing` | animation/Easing | COMPLETE | 5 + 9 | Cubic presets | Custom curves deferred (bezier-easing) |
| `animation.loop` | animation/Loop | COMPLETE (provisional) | 6 + 9 | Spec decided here (LD-6) | Confirm in Phase 12 / TD-002 |
| `animation.animationProgress` | animation/AnimationProgress | COMPLETE (provisional) | 5 + 9 | Spec decided here (LD-7) | Confirm in Phase 12 / TD-002 |
| `input.mouseHover` | — | BLOCKED | — | §11.7: no hover targets until Phase 10/17; must not ship page-only | — |

The other blocked and not-started entries, with their reasons, are in `NODE_INVENTORY.md`.

## 4. Decisions (LD = Lab Decision; smallest sensible choice where the catalog is silent or contradictory)

| # | Decision | Why |
|---|---|---|
| LD-1 | Work on `arena/498224df-webnode`, not `agent/node-lab-factory` | The environment fixes the session branch. |
| LD-2 | The suggested core files map to `src/core/{types, values, ports, params, registry, serialization, compile, runtime, input}.ts`: NodeEvaluator = `compile.ts` + `runtime.ts`; Validation = `registry.validateDefinition` + `params.ts` + compile diagnostics; Errors live next to their throwers (`DuplicateNodeTypeError`, `InvalidNodeDefinitionError`, `GraphFormatError`). `src/runtime/` holds the DOM input adapter. | Small modules, one concern each, no file over ~320 lines. |
| LD-3 | Constant sources (Number, Vector, Color) evaluate after a (re)compile only. `input`-category sources evaluate every step. | §11.5: “once for constants”, while input capture changes every frame. |
| LD-4 | Math `modulo` = Euclidean with `|b|`, so the result is always ≥ 0 | §11.6 says “result always ≥ 0”. three's `euclideanModulo` is negative for a negative `b`. |
| LD-5 | Map Range smoothstep/smootherstep always clamp `t` | The curves are only defined on 0..1. Linear honours the `clamp` setting. |
| LD-6 | Loop (provisional): `time★:float` → `progress:float`, `iteration:float`; params `duration=1 [0.001..3600]` and `mode` repeat\|pingpong | §11.8 lists Loop without ports. |
| LD-7 | Animation Progress (provisional): `time★:float` → `progress`, `active:bool`, `finished:bool`; params `start=0`, `duration=1` | §11.8 lists it without ports. |
| LD-8 | Inline input values live in `params[inputId]`, so input ids must not equal param ids | G5, as in the §11.9 E1 example. |
| LD-9 | A node whose trigger output fired is re-evaluated on the next step, so a pulse lasts exactly one frame | §11.4 says “1 during the firing frame”. |
| LD-10 | Time's `delta` output = the scaled, clamped step (0 while paused) | §11.6 says `seconds` accumulates `delta·speed`, so both outputs use the same step. |
| LD-11 | Keyboard ports keep the §11.7 ids (`pressed:bool`, `down:trigger`, `up:trigger`), labelled Held / Pressed / Released | The catalog ids are kept. The labels avoid confusing users. |
| LD-12 | Node folders are grouped by function (values, math, logic, vector, inputs, animation), not by catalog category | 18 of 28 nodes have category `logic`. The category is still in each definition and the manifest. |
| LD-13 | `pnpm build` deletes `dist/` after the smoke test | The root `eslint .` has no `node-lab/` ignore, and changing the root config is out of scope. Generated `.d.ts` files would fail the root lint (verified: 29 errors). |
| LD-14 | Node READMEs and `NODE_INVENTORY.md` are generated, and checks fail on drift | §11.11 says docs are generated from definitions. |
| LD-15 | jsdom is kept as a dev dependency | It is used by `tests/integration/inputCapture.test.ts`, the only DOM test. |

## 5. Dependencies

| Package | Version | Licence | Use |
|---|---|---|---|
| typescript | 5.9.3 | Apache-2.0 | typecheck, build |
| vitest | 5.1.2 | MIT | tests |
| eslint, @eslint/js, typescript-eslint, globals | 9.39.5, 10.0.1, 8.74.0, 17.14.0 | MIT | lint (same versions and rules as the root) |
| @types/node | 24.10.1 | MIT | tool scripts |
| jsdom | 29.0.0 | MIT | input-capture test environment |

There are **no runtime dependencies**.

**Rejected or deferred:** the research verdicts in the root `NODE_FACTORY_PROGRESS.md` §3 still hold.
- seedrandom and alea: unmaintained and untyped; Mulberry32 is 10 lines.
- toposort and graphology: no node-id tie-break.
- gl-matrix, culori and colord: they would duplicate three.js later.
- rete and litegraph: these would be a second node system.
- motion and GSAP: TD-001/TD-007.
- expr-eval: unmaintained, and users don't write code.
- maath: trivial to own.
- bezier-easing: deferred until custom curves are approved.
- simplex-noise: a candidate for a future CPU Noise node, which is not in the implemented catalog.

## 6. Bugs found and fixed during the sprint

| # | Where | Bug | Found by | Fix |
|---|---|---|---|---|
| 1 | `And.node.ts` | A literal `\&\&` written by an unquoted shell heredoc | `tsc` | Corrected. All later files were written with quoted heredocs or the editor. |
| 2 | `tests/core/runtime.test.ts` | Expected evaluation order `['m','n']`; the real topological order is `['n','m']` | Vitest | The test was wrong. Corrected the expectation. |
| 3 | `SplitVector.node.ts` | Returned `w` (and `z`) even when size was 2 or 3. The runtime filtered them, but the node wasn't clean. | Conformance suite | Returns only the components of the chosen size. |
| 4 | `tests/integration/inputCapture.test.ts` | `pointerdown` was dispatched without coordinates, which moved the pointer to (0,0) | Vitest | The test was wrong. Passed the coordinates. |
| 5 | `integration/compatibility-check.ts` | The `GraphNode` key parser stopped at the nested `{ x; y }`, so it reported `collapsed` missing | `pnpm compat` | Brace-depth parser (`interfaceKeys`) + test. |
| 6 | `tools/smoke-build.ts` | `import()` type annotations broke the lint rule | ESLint | Switched to `import type * as …`. |
| 7 | `node-lab/dist` | Root `eslint .` linted the generated `.d.ts` files | Root lint | LD-13. |

## 7. Known limitations

- **Nothing is integrated** into NODEWEB, by design. There is no UI.
- `inputCapture.ts` is tested in jsdom only, not in a real browser. Keyboard capture ignores text fields but doesn't yet respect editor-shortcut scopes (TD-020).
- §11.10 #8 (preview/export parity) can't be tested: there is no export runtime yet.
- Loop and Animation Progress are provisional (LD-6/LD-7).
- The root `eslint .` also lints `node-lab/` sources. They pass, but a leftover `node-lab/dist/` (for example from `smoke-build --keep`) would fail the root lint.
- The root `tsc` and Vitest do not cover `node-lab/`; run `pnpm check` inside `node-lab/`.

## 8. Next sprint priorities

1. Gate D7: native Windows verification of 3.1R (blocks all Phase 4+ work).
2. Approve ND-1…ND-4 (contract, `bool` type, first-wave additions, Blend/Random/Trigger semantics) and LD-3…LD-11. Decide LD-6/LD-7 with TD-002.
3. Phase 6: implement `HostRegistry` on the real registry, add `typeVersion` to `GraphNode` (TD-016), and follow `integration/NODEWEB_IMPORT_GUIDE.md`.
4. A Playwright test of `inputCapture.ts` in Chromium.
5. If approved: a CPU Noise node (simplex-noise), and wave 3 Timeline/Keyframe after TD-002.
