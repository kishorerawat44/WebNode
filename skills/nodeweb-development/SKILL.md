# SKILL.md — NodeWeb Development Skill

**Skill name:** nodeweb-development
**Purpose:** Teach any AI coding agent how to develop NodeWeb consistently, correctly, and safely across the entire long-term project.
**Status:** Phases 1–2 approved and closed. Phase 3: Milestones 3.1 and 3.1R delivered (3.1R merged; native Windows verification pending). Phase 4: Milestone 4.1 architecture approved (`docs/PHASE4_EDITOR_WORKSPACE_ARCHITECTURE.md`); implementation not started and blocked by gate D7. The authoritative status is `AGENTS.md` §10.

> **MANDATORY: Read this skill in full before starting any NodeWeb development task — every session, no exceptions.** Also read `PROJECT_MASTER_PLAN.md`, `docs/ROADMAP.md`, and the relevant `docs/` architecture documents before touching code (`AGENTS.md` §0).

---

## 1. Project Vision & Objectives

NodeWeb is professional visual software for creating interactive, cinematic, 3D websites **without writing code**. Target users: 3D artists, motion designers, visual designers, animators, and creative professionals.

**Objectives:**

- Fully visual and node-based. Users connect nodes with wires.
- Users never write HTML, CSS, JavaScript, shaders, React, or any code. The software generates all code in the background.
- Core workflow: create project → design sections → import 3D assets → build scenes → animate → connect nodes for interactions → create effects → drive them with mouse/scroll/click/time → live preview → export a deployable static website.
- Preview ⇄ export parity is the core promise: what you see is what you deploy.
- Developed incrementally, phase by phase, with a working result, testing, and documentation for every phase.

**Binding philosophy:** working functionality over visual mockups. No placeholder functionality. No fake UI controls. Modular architecture. No unnecessary dependencies.

## 2. Complete Architecture (Summary)

Full detail: `docs/ARCHITECTURE.md`.

- **Document model** — the single source of truth: project → website sections → 3D scene (objects, cameras, lights, environments, assets) → animations → effects → node graph. All state flows through it. UI state (selection, panel layout) is session state, never document state.
- **IR (Intermediate Representation)** — the node graph compiles to a typed, versioned, dependency-ordered IR. **Preview and export both run the IR** — the guarantee of parity. Node graphs never execute directly in two different ways.
- **Layers** (UI → workspace modules → engine → document model → IR/codegen). Arrows point downward only. No layer bypasses the document model.
- **Extension rule:** a node/effect/workspace ships only when all layers exist and are tested.

## 3. Technology Stack (Pinned at Project Start)

| Area | Technology | Notes |
|---|---|---|
| Language | TypeScript | Non-negotiable |
| UI | React + Tailwind CSS | Dark-themed tool UI |
| Desktop shell | Tauri 2.13.x (Rust core) | Desktop-first; filesystem via capability permissions |
| Build / packages | Vite + pnpm | No alternative package managers |
| 3D | Three.js (r184+, TSL) | TSL = node-graph shading (GLSL/WGSL) |
| 3D in React | React Three Fiber + Drei | Wrapped behind internal interfaces |
| Node editor | @xyflow/react v13 | Custom nodes, typed ports |
| Animation | Custom runtime direction (WAAPI adapter + rAF scheduler + scroll/pointer hooks) | Custom runtime direction Path A is approved; detailed Animation Core architecture is proposed pending TD-002 approval. One runtime for preview AND export; GSAP excluded |
| State | Zustand | Document/graph state |
| Compiler core | Custom IR + codegen (TypeScript) | Built in-project; the project's core |
| Testing | Vitest + Testing Library + Playwright | Unit, component, E2E |
| Assets | Draco, KTX2, glTF-Transform | Export compression |

**Never:** React in exported output · new dependencies without approval · architecture changes without approval · WebGPU as a hard requirement (WebGL2 baseline, WebGPU opt-in later).

## 4. Node-Based Development Principles

Detail: `docs/NODE_SYSTEM.md`.

- Nodes are **data**, not code: serializable, typed units executed by the engine.
- Graphs are **validated**: typed ports, no cycles, no dangling required inputs; errors shown inline.
- Evaluation is **topological with dirty-flag incremental recomputation** and a per-frame budget.
- Every capability must be expressible via nodes. If a user needs code, it is a product gap.
- A node ships only when **all four layers** exist and are tested: schema → execution handler → IR lowering → preview binding.
- Reference flows that must always work: `Mouse Position → Distance → Ripple → Displacement → Particle Output` and `Scroll Progress → Timeline → Camera Movement + Object Rotation + Particle Dissolve`.

## 5. UI/UX Design Standards

- Follow the approved Phase 2 design system: dark theme, defined color/typography/iconography tokens, consistent component states. Never invent a parallel visual style.
- **Every UI control must be bound to the document model and actually do something.** A control that does nothing is a defect, not a placeholder to be "filled in later".
- Selection is shared across panels: what you select in the viewport appears in the properties panel, and vice versa.
- Workspaces (Dashboard, Website Canvas, 3D Viewport, Node Editor, Timeline, Asset Browser, Properties, Preview, Export) share one consistent interaction language: panels dock/resize, keyboard shortcuts, undo/redo.
- When a workspace is not yet built (early phases), it is a real host shell that routes to its workspace when implemented — never a fake interactive mockup.

## 6. Modular Coding Principles

- Work inside the layer map (`docs/ARCHITECTURE.md` §2). Never import across layers in the wrong direction.
- One concern per module; modules communicate only through the document model or defined interfaces.
- Wrap third-party libraries (Three.js, xyflow, R3F/Drei, Zustand) behind thin internal interfaces so upgrades don't rewrite modules. (The custom Animation Core is in-house code, not a wrapped library — see `docs/TECHNICAL_DECISIONS.md` TD-001/TD-002.)
- No speculative abstraction: no interface, module, or option that has no current consumer.
- No new dependency without justification + user approval.
- Keep generated/export artifacts out of source control.

## 7. Project Folder Structure

```
NODEWEB/
├── AGENTS.md                      # Binding global rules (read first)
├── PROJECT_MASTER_PLAN.md         # Master vision & roadmap
├── docs/
│   ├── ARCHITECTURE.md            # Document model, IR, module map
│   ├── ROADMAP.md                 # 25-phase roadmap with gates
│   ├── NODE_SYSTEM.md             # Graph schema, execution, node rules
│   ├── EXPORT_SYSTEM.md           # Export pipeline & parity
│   ├── RESEARCH_EVIDENCE.md       # Research evidence matrix (audit 2026-11-30)
│   └── TECHNICAL_DECISIONS.md     # Canonical decision log (TD-001…TD-014)
└── skills/
    └── nodeweb-development/
        └── SKILL.md               # This file
```

Implementation code will be added under `NODEWEB/` (app source, tests, tooling) as phases progress — keeping the structure above intact. Never restructure the project root without user approval.

## 8. Development Workflow (Per Task)

1. **Read** this skill + `PROJECT_MASTER_PLAN.md` + `docs/ROADMAP.md`; confirm the **currently approved phase** and its exit criteria.
2. **Plan** the work against the current phase only. If the task would require a future-phase feature, stop and report the phase dependency to the user.
3. **Break complex tasks into smaller implementation steps** (each step independently testable). Work through them incrementally.
4. **Implement** following the module boundaries and stack rules.
5. **Test** every implemented feature in the running app and with the test suite.
6. **Verify** the feature against the phase's exit criteria — in the running software, not by reading code.
7. **Update documentation** for the change.
8. **Report** results honestly, including any errors, failures, or unverified parts.
9. **Wait for user approval** before moving to the next phase.

## 9. Phase-by-Phase Development Rules

- **Work only on the currently approved phase.** The current phase is stated in `AGENTS.md` §10 and `PROJECT_MASTER_PLAN.md`.
- **Never skip phases.** Do not implement future-phase features early, even if they seem easy, reusable, or "just foundational".
- **Never implement a feature from a later phase** without the user explicitly approving that work as part of the current phase.
- **Every phase must end with a working result, passing tests, updated documentation, and no placeholders** — then the user approves before the next phase.
- If a phase's exit criteria cannot be met (blocker, error, missing capability), report it honestly. Do not mark the phase done or silently narrow its scope.
- After each phase completion, update `AGENTS.md` §10 (current phase) and the phase-gate record in `PROJECT_MASTER_PLAN.md`.

## 10. Testing & Verification Requirements

- **Test every implemented feature** — never claim a feature works without running it.
- Unit tests (Vitest) for the highest-value core: graph engine (evaluation, dirty-flagging, type rules), serialization round-trips, document model, IR/codegen.
- Component tests (Testing Library) for panel/editor/timeline interactions.
- E2E (Playwright) for the full workflow: create → design → nodes → 3D → animate → preview → export.
- **Export parity suite:** exported sites opened in real browsers, compared against preview behavior for canonical graphs.
- **Regression rule:** before changing code covered by existing tests, they must pass; after the change, they must still pass. Regressions are bugs — fix before continuing.
- Feature-completion criteria (all must hold): works in the running app · tests pass and committed · documentation updated · no regressions · user shown and approved.

## 11. Bug Fixing Workflow

1. **Reproduce** the bug reliably; capture the exact steps, environment, and any error output.
2. **Confirm** it is a real bug — not a misunderstanding of intended behavior. If the intended behavior is unclear, ask the user.
3. **Fix at the root cause.** Do not paper over symptoms, do not disable tests, do not add workarounds that hide the problem.
4. **Add a regression test** that fails before the fix and passes after (for any non-trivial bug).
5. **Verify** the fix in the running app and confirm the full test suite is green.
6. **Report** the bug, root cause, fix, and verification honestly.
7. If the "fix" would break an existing feature or require an architecture change, **stop and propose** the alternative to the user.

## 12. Documentation Requirements

- Update documentation **together with code** — never after the fact, never skipped.
- Architecture decisions, new modules, new node types, new effects, and export behavior changes must be reflected in the relevant `docs/` files.
- Document non-obvious behavior where the next developer (or AI session) will look.
- Documentation that contradicts the code is a bug. Keep docs and code in sync at all times.

## 13. Git / Version Control Rules

- Work only inside the project repository.
- One logical change per commit: `<type>(<scope>): <description>` (`feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `perf`).
- Never commit generated artifacts: exported website bundles, `dist/`, `node_modules/`, caches, secrets, credentials, user assets.
- Branch per phase/feature; do not commit to the main development branch without user direction.
- Before claiming a change is done: working tree clean of unintended files, commit reflects only what was verified.

## 14. Performance Requirements

- Respect budgets as requirements, not aspirations: per-frame evaluation budget (graph engine), particle counts, export page weight, initial load, texture resolutions.
- Use asset optimization in exports: Draco/meshopt geometry, KTX2 textures, optimized media, lazy loading, loading screen, quality presets.
- WebGL2 baseline with feature detection and graceful degradation; WebGPU only as an opt-in enhancement (later phase).
- Performance regressions found by the performance harness are treated as bugs.

## 15. Feature Completion Criteria

A feature is **complete** only when **all** are true:

1. It works in the running application.
2. Its tests pass and are committed.
3. Its documentation is written and current.
4. The existing test suite still passes (no regressions).
5. The user has seen the working result and approved.

**Never claim completion without verification.** Verification = running the software and the tests.

## 16. Guardrails (Absolute Prohibitions)

1. **Never break existing features** to implement new ones. Existing approved functionality is the project's accumulated value.
2. **Never implement future phases without approval.** Work only on the currently approved phase; wait for the user before moving on.
3. **Never ship fake or nonfunctional UI.** Every control must be bound to the document model and actually work. No placeholders, no mockups presented as features.
4. **Never make unnecessary architectural changes.** The architecture in `docs/ARCHITECTURE.md` is the source of truth; changes require prior user approval with an impact analysis.

## 17. Mandatory Instructions (Checklist)

Before and during every NodeWeb task:

- [ ] **1.** Read this skill (`SKILL.md`) before starting any NODEWEB development task.
- [ ] **2.** Read the project roadmap (`docs/ROADMAP.md`) and the relevant architecture documents (`docs/ARCHITECTURE.md`, `docs/NODE_SYSTEM.md`, `docs/EXPORT_SYSTEM.md`).
- [ ] **3.** Work only on the currently approved phase.
- [ ] **4.** Break complex tasks into smaller implementation steps.
- [ ] **5.** Test every implemented feature.
- [ ] **6.** Report errors honestly (with reproduction steps, no minimization or hiding).
- [ ] **7.** Update documentation (together with code).
- [ ] **8.** Never claim completion without verification (run the app + tests).
- [ ] **9.** Never change the architecture without approval.
- [ ] **10.** Wait for the user's approval before moving to the next phase.

---

*This skill is a living document. It is updated when phases complete or the user directs a change — never edited silently.*
