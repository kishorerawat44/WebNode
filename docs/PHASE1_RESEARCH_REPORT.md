# PHASE 1 — Project Research & Architecture: Research Report

**Phase:** Phase 1 — Project Research and Architecture
**Status:** Historical Phase 1 research report, revised 2026-11-30. **Phase 1 was subsequently approved and closed by the user.** This report contains earlier recommendations and wording; use `docs/TECHNICAL_DECISIONS.md`, `docs/RESEARCH_EVIDENCE.md`, and `AGENTS.md` for current decisions/status.
**Rule:** This report distinguishes **[FACT]** (verified against current sources), **[RECOMMENDATION]** (our proposal), and **[ASSUMPTION]** (unverified working assumption). No feature is called feasible without an implementation explanation. Official source links are provided for every major validation claim.

---

> **Supersession note:** This is the original research report, retained for traceability. Its older status and unresolved recommendation language have been corrected to indicate later approval. The 2026-11-30 technical audit supersedes older stack/version claims and recommendations. Use `RESEARCH_EVIDENCE.md` and `TECHNICAL_DECISIONS.md` as current sources of truth.

## 1. Phase 1 Research Report

### 1.1 Method

Every technology in the approved stack was validated against current (late-2026) primary sources: npm registry/release data, official release notes, and official documentation pages. Official source URLs are cited inline per claim.

### 1.2 Technology Stack Validation (with official sources)

| Technology | Verified status (as of 2026-11-30) | Official source | Verdict |
|---|---|---|---|
| **React** | React 19.3.0 stable (2026-09-09); 19.x is the current major line [FACT] | [react.dev/blog](https://react.dev/blog) | ✅ Confirmed |
| **TypeScript** | Current stable 5.x line [FACT] | [typescriptlang.org](https://www.typescriptlang.org/) | ✅ Confirmed |
| **Tauri 2.12.x** | 2.12.0 stable (2026-09-26); Tauri 3 is alpha and not production-ready [FACT] | [github.com/tauri-apps/tauri/releases](https://github.com/tauri-apps/tauri/releases), [v2.tauri.app](https://v2.tauri.app/) | ✅ Confirmed — pin 2.12.x |
| **Vite + pnpm** | Vite 8.x; requires Node 20.19+ / 22.12+; pnpm 10.x [FACT] | [vite.dev](https://vite.dev/), [npmjs.com/package/vite](https://www.npmjs.com/package/vite) | ✅ Confirmed |
| **Three.js (TSL)** | r184 (2026-04-16) made TSL/node materials stable on **WebGLRenderer** (compatibility layer) **and** WebGPURenderer; current line r185–r187 [FACT] | [github.com/mrdoob/three.js/releases/tag/r184](https://github.com/mrdoob/three.js/releases/tag/r184), [npmjs.com/package/three](https://www.npmjs.com/package/three) | ✅ Confirmed — pin r184+ |
| **React Three Fiber** | v9.x is the stable line (v9.8.0), pairing with React 19; v10 is alpha [FACT] | [github.com/pmndrs/react-three-fiber/releases/tag/v9.8.0](https://github.com/pmndrs/react-three-fiber/releases/tag/v9.8.0) | ✅ Confirmed — pin v9.x |
| **Drei** | v10.7.8, requires React 19 + R3F 9 [FACT] | [npmjs.com/package/@react-three/drei](https://www.npmjs.com/package/@react-three/drei) | ✅ Confirmed — pin v10.x |
| **@xyflow/react** | v13.0.3 (2026-11 audit correction: originally documented as v12.12.0; npm shows 13.0.3 as current) [FACT] | [npmjs.com/package/@xyflow/react](https://www.npmjs.com/package/@xyflow/react), [reactflow.dev](https://reactflow.dev/) | ✅ Confirmed (pin corrected) |
| **GSAP** | 3.13+ (since 2025-04-30): free incl. all plugins and commercial use — **with one license restriction that plausibly applies to NODEWEB** (see §3) [FACT] | [gsap.com/community/standard-license/](https://gsap.com/community/standard-license/), [gsap.com/pricing](https://gsap.com/pricing/) | ⚠️ **Restricted in-tool — requires decision** |
| **Zustand** | v5.0.15, 0 dependencies [FACT] | [npmjs.com/package/zustand](https://www.npmjs.com/package/zustand) | ✅ Confirmed |
| **Vitest** | v5 (2026-09-03); requires Node 22.12 + Vite 6.4+ [FACT] | [vitest.dev](https://vitest.dev/) | ✅ Confirmed |
| **Playwright** | Current stable line; E2E + export parity tests [FACT] | [playwright.dev](https://playwright.dev/) | ✅ Confirmed |
| **Draco / KTX2 / glTF-Transform** | Validated CLI pipeline for Draco geometry + KTX2 texture compression + prune/dedup (60–90% reductions typical) [FACT] | [gltf-transform.dev](https://gltf-transform.dev/) | ✅ Confirmed |
| **WebGPU** | Baseline-stable since early 2026: Chrome/Edge 113+, Safari 26+, Firefox 141+ (Windows); partial elsewhere — feature detection + WebGL2 fallback still required [FACT] | [webgpu.org](https://webgpu.org/), [MDN WebGPU API](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API) | ✅ Confirms deferred opt-in strategy |

**Historical stack verdict (superseded):** this version of the report treated the GSAP licensing question as open. The user later approved Path A (custom animation runtime) and GSAP was excluded. Current canonical decision: `docs/TECHNICAL_DECISIONS.md` TD-001.

## 2. GSAP Licensing Investigation (Official Terms — No Assumptions)

### 2.1 Official license text (verified directly from the source)

Source: **GreenSock "Standard 'No Charge' GSAP License"**, [gsap.com/community/standard-license/](https://gsap.com/community/standard-license/) (effective 2025-04-30; owned by Webflow following the October 2024 GreenSock acquisition). Relevant quoted definitions:

> **"Permitted Uses"** means the implementation and/or use of GSAP Products on any website, web application, or digital interface by any person or entity (which may include, for clarity, those of companies that compete with Webflow in other areas of business).

> **"Prohibited Uses"** means any implementation and/or use of GSAP Products in **tools that allow users to build visual animations without code** that encourages, induces, or materially assists in creating a solution that **competes with Webflow's visual animation building capabilities**.

> **"Competitive Products"** means any software, tool, or service that enables users to create, edit, or manage animations through a visual interface or builder similar to Webflow.

> **Restrictions:** "You may not: 1. Use any GSAP Products for any Prohibited Uses **without prior written consent**; 2. Reverse engineer any GSAP Products for the purpose of creating Competitive Products; 3. Remove or alter any proprietary notices or branding from GSAP Products."

Official FAQ highlights: AI-generated GSAP code is explicitly **not** a Prohibited Use; visual tools that "don't directly compete with Webflow's rich animation-building capabilities" are encouraged; "If you are not sure if your product might be considered a 'Prohibited Use', feel free to contact us."

### 2.2 Does NODEWEB's use fall under the restriction?

**Analysis (do not assume — apply the text):**

1. **NODEWEB is a "tool that allows users to build visual animations without code."** Its core features — animation timeline, animation nodes, scroll/mouse-driven animation, effect nodes driven by inputs — let end users create, edit, and manage animations through a visual interface, without writing code. This matches the license's definition of "Competitive Products" and "Prohibited Uses" on its face.
2. **NODEWEB competes with Webflow in the visual website-building space**, and its animation-building capabilities (scroll-driven animation, interactions, timelines for websites) overlap directly with Webflow's animation-building capabilities. The FAQ's comforting carve-out ("visual tools that don't **directly** compete with Webflow's rich animation-building capabilities") therefore likely does **not** apply to NODEWEB's in-tool animation system.
3. **Conclusion:** Using GSAP as the animation engine **inside the NODEWEB application** falls within — or at minimum within the gray zone of — the Prohibited Uses definition, and the license requires **prior written consent** for such use. **This cannot be assumed safe.**
4. **What IS clearly permitted:** GSAP **inside exported websites**. The exported output is a website/web application — an ordinary "Permitted Use," explicitly covering even companies that compete with Webflow in other areas. (This is the only place GSAP would be used if we adopt the fallback below.)

**Verdict:** GSAP is **not cleared for use as NODEWEB's in-tool animation engine without prior written consent from Webflow/GreenSock**. It **is** cleared for use inside exported websites.

### 2.3 Recommended resolution (Decision 1)

Two permitted paths; **the recommended default is Path A**:

- **Path A — Custom animation runtime (recommended):** Build NodeWeb's animation runtime on the **Web Animations API + requestAnimationFrame + scroll/resize/pointer hooks**, used **identically in the editor preview and in exported sites**. This preserves the project's one-runtime/two-host parity principle, eliminates the license risk entirely, and is the honest way to keep the no-code promise without depending on a restricted library. **Cost:** Phases 11–12 effort increases (timeline, keyframes, easing, scroll-driven/mouse-driven hooks must be built and tested).
- **Path B — GSAP with written consent:** Obtain **prior written consent** from Webflow/GreenSock (license contact: gsap.com/contact) confirming NODEWEB's use is permitted, then keep GSAP as planned. **Cost:** legal/administrative step; consent is not guaranteed; continued dependency on terms Webflow may amend.

**Historical recommendation (superseded): Path A was recommended.** The user approved Path A on 2026-11-30. GSAP is excluded from NODEWEB's editor core unless written consent is later obtained and the user approves a change. See canonical decision TD-001.

## 3. Recommended Final Technology Stack (Revised)

**No other stack changes.** Pinned versions for implementation (Phase 3 scaffold):

| Area | Technology | Pin | Status |
|---|---|---|---|
| Language | TypeScript | 5.x stable (pin at scaffold) | ✅ |
| UI | React | **19.3.x** | ✅ |
| UI styling | Tailwind CSS | current stable | ✅ |
| Desktop shell | Tauri | **2.12.x** (NOT Tauri 3 alpha) | ✅ |
| Build / packages | Vite **8.x**, pnpm 10.x, Node 22.12+ | per Vite 8 requirements | ✅ |
| 3D engine | Three.js | **r184+ (exact pin at scaffold)** | ✅ |
| 3D in React | React Three Fiber **9.x** + Drei **10.x** | pair with React 19 | ✅ |
| Node editor | @xyflow/react | **13.x** (audit correction: was 12.x; npm shows 13.0.3 current) | ✅ |
| Animation | **Custom animation runtime** (Web Animations API + rAF + scroll/pointer hooks) | **Path A — recommended** | ⚠️ **Decision 1** |
| ~~GSAP~~ | ~~3.13+~~ | **Restricted in-tool without written consent; permitted only inside exported websites** | ⚠️ **Decision 1** |
| State | Zustand | **5.x** | ✅ |
| Testing | Vitest **5.x**, Testing Library, Playwright | Vitest 5 requires Node 22.12 + Vite 6.4+ | ✅ |
| Asset optimization | glTF-Transform (Draco, KTX2) | current | ✅ |
| WebGPU | Deferred opt-in (Phase 22) | WebGL2 baseline | ✅ |

**Assumptions flagged at report time:** exact patch pins are set at Phase 3 scaffolding. Decision 1 is now resolved: the user approved Path A (custom runtime); Path B is not the current plan.

## 4. Architecture Validation

**The approved architecture is validated and requires NO changes.** The animation-runtime decision changes an *implementation* choice inside the `animation` module, not the architecture (document model, IR, layering all remain runtime-agnostic).

1. **Document model as single source of truth** — validated. Plain serializable data with versioning; every UI control writes through it, making "no fake UI" verifiable by construction.
2. **IR single compilation path** — validated as the necessary and sufficient design for preview ⇄ export parity. Both hosts consume the same IR; no second implementation of user logic exists to drift.
3. **Layered modules with dependency rules** — validated. No approved module violates the layer map; extension rules (`ARCHITECTURE.md` §9) are enforceable.
4. **Node system** — validated. Schema, typed ports, validation, execution model, groups, and presets are all implementable on the pinned stack.
5. **Export pipeline** — validated. IR → codegen → asset optimization → static bundle → validation report is a proven compiler pattern.
6. **Tauri webview reality** — [FACT] Tauri uses three OS webviews (WebView2 on Windows, WKWebView on macOS, WebKitGTK on Linux) that differ in rendering. **Mitigation:** MVP targets Windows + macOS where WebView2/WKWebView are mature for WebGL2; Linux best-effort; test matrix across target webviews; standard APIs only. A testing-scope consequence, not an architecture change.

## 5. Feature Difficulty Categorization

### 5.1 Easy / Low risk

| Feature | Why |
|---|---|
| Project dashboard & workspace shell | Standard CRUD/layout UI over the document model. |
| Node editor UI | `@xyflow/react` provides nodes, edges, drag, pan/zoom, history out of the box. |
| Graph data system (schema, serialization, validation) | Pure data modeling — no rendering or timing involved. |
| 3D viewport basics (scene, transforms, selection) | R3F + Drei are proven; the document binding is straightforward. |
| GLB/GLTF import | `GLTFLoader` + Draco/KTX2 decoders; glTF-Transform for optimization — validated pipeline. |
| Object/camera/light/material editing | Standard Three.js scene graph editing. |
| Input nodes (mouse/scroll/click/time/viewport) | DOM event capture feeding the graph — well-bounded. |
| Logic nodes (switch/compare/clamp/blend…) | Pure functions over typed values. |
| Static export pipeline | IR compiler + asset copy + static bundle — well-understood compiler engineering. |

### 5.2 Complex / Medium risk

| Feature | Why |
|---|---|
| **Visual node execution engine** | Incremental dirty-flag evaluation, topological order, per-frame budget, worker offload — real compiler engineering with performance constraints. |
| **Particle system** | GPU instanced rendering, parameter model, budget enforcement — standard techniques but substantial. |
| **Basic effect nodes (particles/ripple/dissolve/displacement)** | TSL shader work; real-time editing feedback; serialization of effect graphs. |
| **Animation engine** | **If Path A (custom runtime):** building timeline/keyframe/easing/scroll-driven/mouse-driven animation from scratch — significant. **If Path B (GSAP + consent):** moderate. |
| **Animation timeline editor** | Rich timeline/curve UI over the animation model. |
| **Preview/export parity** | Architecture-mitigated core risk; breadth of node types, assets, and browsers makes integration testing heavy. |
| **Static website export (full asset variety)** | Correctness across asset types, compression, lazy loading, manifest — integration-heavy. |
| **Website builder + responsive system** | Layout/breakpoint model, per-component properties, CSS generation — volume of work. |
| **Integration phase (Phase 19)** | Many subsystems must work as one; end-to-end correctness. |

### 5.3 Very difficult / High risk

| Feature | Why |
|---|---|
| **Shader/effect node system (full 13-effect library)** | TSL is young and evolving (r183–r187 already renamed APIs); mapping 13 effects onto visual nodes with real-time feedback and serialization is the deepest technical work in the project. |
| **Liquid effects** | Complex, performance-heavy fluid shaders; the hardest single effect; high risk of overrunning Phase 16. |
| **Morph / Flow Field effects** | Procedural geometry/shader complexity; second-hardest effect family. |
| **Export fidelity edge cases** | Unusual assets, old projects, browser differences — the long tail of parity testing. |

## 6. Risk Ratings for Specified Features

| Feature | Risk rating | Justification | Primary mitigation |
|---|---|---|---|
| **Visual node execution engine** | **Medium** | Well-understood compiler engineering (topological + dirty-flag + budget); risk concentrates in per-frame performance at graph scale. | Per-frame budget tests (Phase 7); worker offload for heavy nodes. |
| **Shader/effect node system** | **High** | TSL API churn; 13 effects with real-time editing + serialization; deepest technical surface in the project. | Pin three.js; wrap TSL behind the `effects` abstraction; ship effects incrementally with tests. |
| **Particle system** | **Medium** | GPU instancing is standard; risk is parameter/performance modeling, not feasibility. | Instanced rendering; particle budgets; performance tests (Phase 15). |
| **Liquid effects** | **Very High** | Complex fluid shaders + performance pressure; smallest margin for a working, performant result. | Defer beyond MVP; last in Phase 16; ship only if performance bar met; simplify to stylized approximation if needed. |
| **Animation editor** | **Medium (GSAP) / High (custom runtime)** | With GSAP: a rich UI over a mature library — moderate. With the recommended custom runtime (Path A): the timeline/keyframe/easing/scroll-driven engine must be built and tested from scratch — significant. | Decision 1 resolution first; build MVP animation scope incrementally; parity tests between editor and export. |
| **Preview/export parity** | **Medium (impact: Critical)** | The architecture (single IR) removes the structural risk; residual risk is integration breadth across node types/assets/browsers. | IR single-compilation-path; export parity suite in real browsers; versioned IR. |
| **Static website export** | **Medium** | Pipeline is proven; risk is asset-variety correctness and compression/perf edge cases. | glTF-Transform pipeline; validation report; budgets (Phase 22); deployment verification (Phase 21). |
| **Responsive website builder** | **Medium** | Layout/breakpoints are solved in principle; risk is component volume and CSS generation correctness. | Component-by-component build with tests; per-breakpoint preview; responsive export tests. |

## 7. Simplify / Defer Strategy (If Development Becomes Difficult)

Ordered by what to yield first when a phase overruns:

1. **Liquid** — defer entirely beyond MVP (already deferred). If Phase 16 overruns, ship a simplified stylized "liquid-like" approximation or drop it; never let one effect block the catalog.
2. **Morph & Flow Field** — defer or simplify to basic variants; they are the second-hardest effect family.
3. **Full distortion/blur set (Glow, Blur, Wave)** — simplify first to post-processing-based presets with limited node editing, expand to full shader-node editing later.
4. **Animation engine scope** — if the custom runtime (Path A) proves harder than expected: simplify MVP animation to keyframes + scroll-driven camera/object animation + basic easing/loop, and defer advanced sequencing/delay/sequence nodes to a later runtime iteration. (Alternatively, resolve Decision 1 as Path B with written GSAP consent.)
5. **Export asset variety** — if full-variety parity proves hard: constrain MVP export to a canonical, tested asset set with documented limitations; expand coverage later.
6. **Templates/presets library (Phase 23)** — always deferrable; it adds value only after the core flow works.

**Rule for applying simplification:** simplification must never remove the MVP acceptance flow (§8) and must be documented in the affected phase's completion report with the user's approval.

## 8. MVP Scope Re-review (Achievable Without Compromising the Vision)

**Re-confirmed achievable** — with one honest adjustment tied to Decision 1:

- **MVP acceptance test (unchanged):** create project → place Blender GLB → connect Mouse Position + Scroll Progress → drive camera movement, object rotation, and a particle dissolve → build multi-section page → preview → export → deploy → deployed site works.
- **The acceptance flow does NOT require GSAP.** Mouse/scroll inputs, transform animation, and particle dissolve are all implementable with the custom animation runtime (Path A). **No core-vision compromise is required** if Decision 1 resolves to Path A — only Phase 11–12 effort increases.
- **MVP scope remains Phases 1–21 trimmed** (app shell, document model, node editor, graph system, execution engine, 3D viewport, GLB/GLTF import, scene authoring, timeline + animation engine, core inputs, Particles/Ripple/Dissolve/Displacement, website builder, desktop+mobile responsive, live IR preview, static export).
- **Adjustment note:** if Decision 1 = Path A, MVP animation scope is bounded to what the custom runtime delivers at MVP (keyframe + scroll/mouse-driven animation, basic easing/loop); sequencing/delay/sequence nodes defer to the first runtime iteration. If Decision 1 = Path B (GSAP + written consent), the original animation scope stands unchanged.
- **Deferred from MVP (unchanged):** Liquid/Morph/Flow Field and the full distortion set; WebGPU primary target; Keyboard/Touch/Mouse Hover inputs; tablet breakpoint system; templates/presets; collaboration/cloud; Linux packaging.

## 9. Technical Risks and Solutions

| # | Risk | Status | Solution |
|---|---|---|---|
| 1 | **GSAP license restriction** — verified against official license text: in-tool use of GSAP in a no-code visual animation tool competing with Webflow requires **prior written consent**. | **[FACT]** (license text verified directly) — **Decision 1** | Path A: custom animation runtime (recommended, zero risk, preserves parity). Path B: written consent from Webflow/GreenSock, then GSAP. |
| 2 | **Export parity failure** (preview ≠ deployed site) | High impact | IR single-compilation-path + export parity suite in real browsers; versioned IR. |
| 3 | **Tauri webview divergence** | Validated [FACT] | Windows + macOS MVP; test matrix across WebView2/WKWebView; standard APIs only; WebKitGTK best-effort. |
| 4 | **TSL API churn** — three.js monthly releases with renames (r183 `RenderPipeline`, deprecated `Clock`; r185 WebGPU changes) | Validated [FACT] | Pin versions; wrap TSL behind the `effects` abstraction; upgrade one dependency at a time with tests. |
| 5 | **Node execution performance** on large graphs | Medium risk | Dirty-flag incremental evaluation, topological order, per-frame budget, worker offload (Phase 7 tests). |
| 6 | **GLB/GLTF import complexity** (Draco, KTX2, multi-animation Blender exports) | Validated pipeline [FACT] | glTF-Transform in export; GLTFLoader/decoders in app; fixed Blender test corpus (Phase 9). |
| 7 | **Scope creep across 25 phases** | Process risk | MVP definition + phase gates + "approved phase only" rule. |
| 8 | **WebGPU** — no longer a compatibility risk (baseline since early 2026 [FACT]) | **Reduced** | WebGL2 baseline with feature detection; WebGPU opt-in in Phase 22 via TSL dual compilation. |
| 9 | **Dependency major-version churn** (R3F v10, Drei v11, Tauri 3 alphas exist) | Validated [FACT] | Pin stable majors; wrap behind interfaces; upgrade one at a time, tested. |
| 10 | **Codegen correctness** (generated HTML/CSS/JS errors) | Medium risk | Codegen as a tested compiler: unit tests per generator, snapshot tests, browser validation (Phase 21). |
| 11 | **Custom animation runtime effort** (Path A) — building timeline/keyframe/easing/scroll-driven engine from scratch | [RECOMMENDATION]-dependent | Bound MVP animation scope (§8); incremental build with parity tests; fallback to Path B (GSAP + consent) if effort proves prohibitive. |

## 10. Open Decisions Requiring Your Approval

| # | Decision | Phase 1 recommendation | Needed by | Status (2026-11-30) |
|---|---|---|---|---|
| 1 | **Animation runtime** — Path A (custom runtime, recommended) vs Path B (GSAP with prior written consent) | **Path A** — see §2.3 | Before Phase 11 | **✅ APPROVED — Path A (custom animation runtime)** |
| 2 | **Pinned stack approval** — React 19.3, R3F 9.x, Drei 10.x, Tauri 2.13.x, @xyflow/react 13.x, three.js r184+ (r187 current), Zustand 5.x, Vitest 5, Vite 8.x | Approve as the implementation baseline (GSAP removed pending Decision 1) | Before Phase 3 | **✅ APPROVED** — accepted as planning baseline; exact pins set in Phase 3. **Audit note (2026-11-30):** Tauri and @xyflow/react versions corrected from 2.12.x/12.x to 2.13.x/13.x after re-verification against primary sources (`docs/RESEARCH_EVIDENCE.md` G1–G2, `docs/TECHNICAL_DECISIONS.md` TD-008). |
| 3 | **three.js exact pin** (r184 floor vs. latest r187-line) | Pin latest stable at Phase 3 scaffold, floor r184 | Phase 3 | ⏳ Open (phase-owned) |
| 4 | **Linux packaging** | Defer to Phase 25 (MVP = Windows + macOS) | Phase 25 | ⏳ Open (phase-owned) |
| 5 | **Preset/template storage format** | Decide in Phase 23 | Phase 23 | ⏳ Open (phase-owned) |
| 6 | **Phase 16 effect order** | Displacement/Distortion/Noise/Glow/Blur/Wave → Morph/Flow Field → Liquid last | Phase 16 | ⏳ Open (phase-owned) |
| 7 | **Export performance budget values** | Set in Phase 22 as test criteria | Phase 22 | ⏳ Open (phase-owned) |
| 8 | **Animation interpolation defaults** | Finalize in Phase 11/12 (Path A makes this part of runtime design) | Phase 11/12 | ⏳ Open (phase-owned) |

## 11. Phase 1 Completion Checklist

| # | Task | Status | Evidence |
|---|---|---|---|
| 1 | Research and validate the proposed technology stack | ✅ | §1.2 — all stack items validated with official source links |
| 2 | Evaluate feasibility of the NODEWEB vision | ✅ | §4 — feasible, each claim with implementation path |
| 3 | Identify technical risks, limitations, difficult features | ✅ | §5–6, §9 — categorized difficulty, risk ratings, 11 risks with solutions |
| 4 | Validate node system and execution architecture | ✅ | §4 — schema, execution model, IR validated; no changes needed |
| 5 | Research 3D engine, animation, effects, rendering, export pipeline | ✅ | §1.2, §4 — Three.js r184+/TSL, animation runtime, glTF-Transform, parity pipeline |
| 6 | Resolve or recommend decisions for open technical decisions | ✅ | §10 + `ARCHITECTURE.md` §10 updated (GSAP decision investigated against official license text) |
| 7 | Define realistic MVP scope | ✅ | §8 — re-reviewed; achievable without compromising the core vision |
| 8 | Document findings and update project documentation | ✅ | This report; `ARCHITECTURE.md` §10, `PROJECT_MASTER_PLAN.md` §8, `docs/EXPORT_SYSTEM.md`, `docs/ROADMAP.md` (Phase 11/12 notes) updated |

**Phase 1 exit criteria (from `docs/ROADMAP.md`):** architecture document, IR specification, document model schema, module map, decision log — **all documented** (this report + the docs set). Application code: **none written** (restriction honored).

**Historical stop note (superseded):** At the time this report version was issued, approval was pending. The user subsequently approved and closed Phase 1 on 2026-11-30, including Decision 1 (Path A). Phase 2 design was then completed and delivered; it is awaiting user approval. Phase 3 has not started.
