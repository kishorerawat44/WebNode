# NODE_FACTORY_PROGRESS.md — Node Factory Research Sprint

> **Mode: research and design only** (chosen by the user on 2026-11-30 after the scope conflict below).
>
> - No application code was changed and no dependency was added.
> - No phase was opened, and gate D7 is untouched.
> - The node design lives in `docs/NODE_SYSTEM.md` §11; this file holds the sprint log, the library evidence and the hand-off.

## 1. Sprint log

| Item | Value |
|---|---|
| Sprint start | 2026-11-30 |
| Branch | `arena/e95007bf-webnode` (from main@503eb90; the session branch name is fixed, so `agent/node-factory-4h` was not used) |
| Current phase of the project | Phase 3 · Milestone 3.1R merged, **waiting for native Windows verification (gate D7)**. Phase 4: 4.1 approved, implementation blocked by D7 (`AGENTS.md` §10, `ROADMAP.md`). |
| Requested work | Autonomous four-hour sprint implementing and integrating nodes |
| Conflict found | No node system exists, so working nodes require Phases 5–7 (and 12–16), which are ahead of the blocked Phase 4. `AGENTS.md` §1 forbids working ahead, and §3 needs approval for new dependencies (`@xyflow/react`, `three`). |
| Decision | The user chose **research and design only**. Rejected options: implementing a headless node core, or a node core plus editor UI, by overriding the gates. |
| Phase now | **Complete:** audit, gap analysis, library research and node design are written. Nothing was implemented, by design. |

## 2. Audit result (main@503eb90)

**What exists:**
- **Data shape only:** `nodeGraph { nodes: GraphNode[], edges: GraphEdge[] }` in schema v1.
- **Shape validation:** non-empty `type`/`category` strings, position, collapsed, optional params.
- **Missing-node reference check:** `findReferenceIssues` flags edges that point at missing nodes.
- **An empty Node Editor panel.**

**What doesn't exist:**
- node definitions or a registry;
- port types or connection rules;
- a palette, a graph editor (`@xyflow/react` is not installed), an evaluator or execution engine;
- an input-capture system, a renderer (`three` is not installed), the IR, codegen or a preview runtime.

**Documentation gaps:** 14 found. They are listed as G1–G14 in `docs/NODE_SYSTEM.md` §11.2. The ones that block implementation:
- the `'d3'`/`3d` category mismatch;
- a missing Distance node and a missing Split/Channel node (both referenced by existing docs);
- no `bool` type;
- no rule for unconnected inputs;
- no node versioning;
- undefined semantics for Blend, Random, Trigger, `trigger→float` and the input units.

## 3. Libraries researched

Evidence comes from the npm registry, queried 2026-11-30, and from inspecting the tarballs in a scratch directory (nothing was installed into the repo).

| Library (latest) | License | Deps / size (unpacked) | Verdict | Reason |
|---|---|---|---|---|
| `@xyflow/react` 13.0.3 | MIT | zustand ^5.0.15 (repo has 5.1.0 ✔), classcat, `@xyflow/system` 1.0.1 (d3-drag/zoom/selection/interpolate), react-compiler-runtime; peer react ≥18 ✔ | **Adopt in Phase 5** (already the stack choice) | Verified in its type definitions: `isValidConnection`, `onBeforeDelete`, `connectionMode`, `onlyRenderVisibleElements`, `useNodeConnections`, `useNodesData`. These cover typed-port rejection, guarded delete and large graphs. |
| `three` 0.187.0 | MIT | 0 deps | **Adopt in Phase 8** (stack choice) | `MathUtils` has clamp, lerp, inverseLerp, mapLinear, damp, smoothstep, smootherstep, pingpong, euclideanModulo. **But `seededRandom()` keeps one module-global seed**, so it's unusable for per-node deterministic Random. Use per-node Mulberry32 state (the same algorithm, about 10 lines). |
| TSL (`three/tsl`, `three/webgpu`) | MIT | part of three | **Adopt for effects (Phase 14–16)**, with the constraints in §4 | Verified noise exports: `mx_noise_float/vec3`, `mx_fractal_noise_*`, `mx_worley_noise_*`, `mx_perlin_noise_*`, `triNoise3D`, plus `time`, `oscSine`, `remap`, `smoothstep`, `screenUV`. |
| `bezier-easing` 3.2.0 | MIT | 0 deps, 17.8 kB, ESM, types | **Defer** | MVP easing is presets only (UI_UX §7; custom curves are deferred). Revisit if custom curves are approved. |
| `simplex-noise` 4.0.3 (2024-07) | MIT | 0 deps, ESM, types, accepts a custom PRNG | **Candidate** for a CPU-side Noise node | Only needed if a CPU noise value node is approved. GPU noise uses TSL. |
| `seedrandom` 3.0.5 / `alea` 1.0.1 | MIT | no types; last published 2019 / 2021 | **Reject** | Unmaintained and untyped; Mulberry32 is about 10 lines. |
| `gl-matrix` 3.4.4, `culori` 4.0.2, `colord` 2.14.1 | MIT | — | **Reject** | Duplicate three.js `Vector*`/`Color` once three lands. Before that, the first-wave nodes need only scalar formulas. |
| `toposort` 2.0.2, `graphology` 0.26.0 | MIT | graphology is 2.7 MB | **Reject** | TD-004 requires a node-id tie-break, which these libraries don't guarantee. Kahn's algorithm is about 30 lines and fully testable. |
| `rete` 2.0.6, `litegraph.js` 0.7.18 | MIT | — | **Reject** | Would be a second node system; `@xyflow/react` is the approved choice. |
| `motion` 14.14.0, GSAP | MIT / proprietary | — | **Reject** | TD-001/TD-007: custom animation runtime; GSAP is excluded by its license. |
| `expr-eval` 2.0.2 | MIT | last published 2019 | **Reject** | Users never write code (master plan principle); also unmaintained. |
| `three.quarks` 0.18.0 | MIT | dep `quarks.core`; peer three ≥0.182; about 187 kB min ESM; ships a separate WebGPU build | **Evaluate in a Phase 15 spike** | Could cut particle effort, but its runtime would also have to ship in exports and map to the IR (TD-006). Don't wrap it blindly. |
| `three-nebula` 13.3.0 | MIT | peer three ≥0.122 | **Reject** (evaluate one engine only) | Overlaps three.quarks. |
| `postprocessing` 6.39.6 | **Zlib** | 0 deps; **peer three ≥0.168 <0.188** | **Candidate for Glow/Blur (Phase 16)** | Works with `WebGLRenderer` (TD-003). Its peer range caps the three version, so upgrades are coupled. |
| `camera-controls` 3.1.2 | MIT | 0 deps; peer three | **Candidate for Phase 10** | For editor viewport navigation, not a node. |
| `maath` 0.10.8 | MIT | — | **Reject** | Damping and easing helpers are trivial to own, and it was last published in 2024. |
| `lenis` 1.3.29 | MIT | — | **Defer to Phase 13/19** | Smooth scroll changes what Scroll Progress means, and it would have to ship in exports. That's a product decision. |
| `@use-gesture/vanilla` 10.3.1 | MIT | — | **Reject** | Pointer events cover the core inputs. |
| `@dimforge/rapier3d-compat` 0.21.0, `cannon-es` 0.20.0 | Apache-2.0 / MIT | rapier is 15 MB (wasm) | **Out of scope** | Physics isn't in the catalog. |

**Dependencies added:** none.

## 4. Renderer constraints found (affect TD-003/TD-005 before Phase 14)

TD-003 makes `WebGLRenderer` (WebGL2) the MVP renderer and states that TSL node materials work on it. In three 0.187.0 they do, but only through the addon `three/addons/tsl/WebGLNodesHandler.js` (`renderer.setNodesHandler(...)`). Its source lists these **limitations** (verbatim):

- VSM shadows not supported
- MRT not supported
- Transmission not supported
- **WebGPU postprocessing stack not supported**
- **Storage textures not supported**
- Fog / environment do not automatically update (must call `dispose`)
- **instanced mesh geometry cannot be shared**

**Consequences to resolve before Phase 14 (ND-7):**
1. **Glow and Blur (Phase 16)** can't use three's TSL `RenderPipeline` (named `PostProcessing` before r183) under TD-003. Options: pmndrs `postprocessing` (WebGL, Zlib) or custom passes.
2. **Particles (Phase 15)** can't use storage-texture GPU compute on the WebGL2 path. Options: CPU simulation with instanced attributes, or ping-pong render targets, within TD-005's budgets.
3. **Instanced effect meshes** need their own geometry per instance group.
4. **Material Output must not expose Transmission** on the WebGL2 path (D6: no fake controls).

## 5. Nodes

| Status | Count | Detail |
|---|---|---|
| Researched and specified | 18 first-wave + 7 core inputs + Easing | `docs/NODE_SYSTEM.md` §11.6–§11.7 (ports, params, defaults, ranges, semantics, edge cases, diagnostics) |
| Implemented / tested / integrated | **0** | By design: the user selected research only, and implementing would breach D7 and the phase order. |
| Example graphs | 4 (E1 in full schema-v1 JSON) | `docs/NODE_SYSTEM.md` §11.9 |

## 6. Decisions made in this sprint (design-level; approval pending)

1. **Nodes are pure, self-contained definition files.** Ports come from the definition, and a `typeVersion` is stored per node (§11.3, G7).
2. **Unconnected inputs use inline values stored in `params`** (G5).
3. **First-wave nodes are renderer-free and use no new dependencies.** They are the minimum set for the Phase 7 exit test and the reference flows.
4. **Non-finite numbers are never propagated:** the output becomes 0 and a warning is shown.
5. **Smooth uses exponential half-life damping,** so it behaves the same at any frame rate and stops evaluating once settled.
6. **Random uses per-node Mulberry32 state** and never three.js's global `seededRandom`.
7. **Mouse Hover is blocked until real hover targets exist.** It won't ship as page-only hover.

## 7. Problems encountered

- **The request conflicts with gate D7 and the phase order.** Resolved by your choice of research-only mode.
- **The requested branch name couldn't be used** (the session branch is fixed).
- **No Rust toolchain in the sandbox:** irrelevant here, since no native code was touched.

## 8. Remaining tasks (in order; each needs its gate)

1. **User:** complete the Milestone 3.1R native Windows verification (gate D7), then approve Milestone 4.2.
2. Phase 4 (4.2–4.9) as approved.
3. **Phase 5:** add `@xyflow/react` (approval); build the graph editor on the §11.3 registry; pointer-based palette drag (Tauri/WebView2 HTML5 drag-and-drop caveat, Phase 4.1 research).
4. **Phase 6:** decide ND-1, ND-2, ND-3 and ND-6. Then the graph module: port types, validation and the schema migration under the TD-016 rules.
5. **Phase 7:** the execution engine plus the §11.6 first-wave nodes, with the §11.10 test plan. Decide ND-4.
6. **Phase 13:** the §11.7 inputs. Decide ND-5.
7. **Before Phase 14:** decide ND-7 (§4).
8. **Phase 11/12:** approve TD-002, then the animation nodes.

**Next high-value nodes, in priority order:**
1. Map Range
2. Smooth
3. Math
4. Time
5. Clamp
6. Split/Combine Vector
7. Compare
8. Trigger
9. Blend
10. Distance
11. Random
12. Switch
13. AND/OR/NOT
14. Number/Vector/Color
15. Mouse Position
16. Scroll Progress
17. Viewport Size
18. Mouse Click
19. Easing

## 9. How to continue without repeating this work

- **Specs:** `docs/NODE_SYSTEM.md` §11. **Library verdicts and evidence:** §3–§4 above.
- **Re-checking versions:** re-query `https://registry.npmjs.org/<pkg>`, then confirm the license and peer ranges against the current three version.
- **When Phase 7 opens:** implement exactly the §11.6 table and its §11.10 tests. Add nodes to the palette only once all four layers exist (§10).
