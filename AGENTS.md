# AGENTS.md — NODEWEB Global Project Rules

These rules apply to **every AI development session on the NODEWEB project, without exception**. They are binding. If a task conflicts with these rules, stop and ask the user before proceeding.

**NODEWEB** is a visual, node-based desktop software for creating interactive, cinematic, 3D websites without writing code. See `PROJECT_MASTER_PLAN.md` for the full vision.

---

## 0. Before You Do Anything (Mandatory Reading Order)

1. Read `skills/nodeweb-development/SKILL.md` **in full** before starting any NODEWEB task.
2. Read `PROJECT_MASTER_PLAN.md` to confirm the **currently approved phase**.
3. Supplementary agent skills are installed in `skills/` (see `skills/INSTALLED_SKILLS.md`); they are layered capabilities, never a replacement for this file or the nodeweb-development skill.
4. Read `docs/ROADMAP.md` and the relevant `docs/` documents (`ARCHITECTURE.md`, `NODE_SYSTEM.md`, `EXPORT_SYSTEM.md`) before touching code.
5. If any of these files are missing or contradict each other, report it to the user before proceeding.

## 1. Scope Control (Absolute Rules)

- Work **only** on the currently approved phase. Never start work on a future phase.
- **Never skip phases.** Every phase must pass its phase gate before the next begins: goal met · working result · tests pass · documentation updated · no placeholders · user approval.
- **Never implement a feature from a later phase "early"**, "just in case", or "to save time later". Future phases will be built on their own approved plans.
- **Wait for explicit user approval** before moving to the next phase. There is no exception to this rule.

## 2. No Fake or Nonfunctional UI

- Every UI control must be **bound to the document model** and must **actually do something**.
- No placeholder components, no dead buttons, no mockups presented as features, no disabled controls pretending to work.
- If a feature cannot be made to work correctly yet, it does **not** ship. Report it honestly instead of faking it.
- "Working functionality over visual mockups" is a project philosophy, not a preference.

## 3. Architecture Integrity

- `docs/ARCHITECTURE.md` is the **source of truth** for the document model, the Intermediate Representation (IR), and module boundaries.
- **Never change the architecture** (document model, IR, module layering, dependency rules) **without prior user approval**. If you believe the architecture must change, write up the proposed change, its impact, and its alternatives, then wait for approval.
- **Do not introduce new dependencies** without justification and user approval. Every dependency must earn its place.
- Do not add abstraction layers that have no current consumer. Modular, but no speculative architecture.

## 4. Feature Completion Criteria

A feature is **complete** only when **all** of the following are true:

1. It works in the running application (not just in code).
2. Its tests pass and are committed with the feature.
3. Its documentation is written and current.
4. The existing test suite still passes (no regressions).
5. The user has been shown the working result and approved.

**Never claim completion without verification.** Verification means running the software and the tests, not reviewing code in isolation.

## 5. Protect Existing Features

- **Never break existing functionality** to implement a new feature. Existing, approved, working features are the project's accumulated value.
- Before changing code covered by existing tests, run those tests and confirm they pass. After your change, run them again and confirm they still pass.
- If implementing a request would break an existing feature, **stop** and propose an alternative approach to the user. Do not silently trade one feature for another.
- Regressions are bugs. Fix them immediately, in the same session, before continuing.

## 6. Quality Requirements

- **Test every implemented feature** before considering it done (unit, integration, E2E as appropriate — see the SKILL and `PROJECT_MASTER_PLAN.md` testing strategy).
- Respect performance budgets: GPU/CPU budgets per frame, export size budgets, particle budgets, texture compression. Performance is a requirement, not an afterthought.
- Keep code consistent with the project's module boundaries and coding standards in the SKILL.

## 7. Honest Reporting

- **Report errors honestly**: failures, broken builds, failing tests, unexpected behavior — with clear reproduction steps and what was attempted.
- Never hide, minimize, "paper over", or claim to have fixed something that was not actually verified.
- If a task cannot be completed as requested, say so plainly and explain what is blocking it and what options exist.

## 8. Git / Version Control Rules

- Work only inside the project repository. Do not commit generated artifacts (exported website bundles, build output, `dist/`, `node_modules/`, caches).
- One logical change per commit. Commit messages follow: `<type>(<scope>): <description>` — types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `perf`.
- Branch per phase or per feature; never commit directly to the main development branch without the user's direction.
- Never commit secrets, credentials, or user assets.
- Before claiming a change is done, ensure the working tree is clean of unintended files and the commit reflects only what was verified.

## 9. Documentation Requirements

- Update documentation **together with code**, not after the fact (and never skip it).
- Architecture decisions, new modules, new node types, new effects, and export behavior changes must be reflected in the relevant `docs/` files.
- If a behavior is non-obvious, document it where a future developer (or future AI session) will look for it.
- Documentation that contradicts the code is a bug — fix the documentation or the code, never leave both drifting.

## 10. Current Status

- **GATE WAIVER — NODEWEB Full Application Implementation mission (user decision, 2026-11-30):** for this mission the user explicitly **waived gate D7 and the per-phase approval gates** (§14 of `PROJECT_MASTER_PLAN.md`) and chose to implement in **roadmap order** (Foundation → Node editor → 3D → Assets → Timeline → Interactions → Website builder → Preview → Export → AI → QA) on branch `arena/73d2adff-webnode`. Rules that still apply: no merge to `main` without approval; no fake functionality; everything reported honestly. **Still owed:** native Windows / Tauri verification (`cargo test`, `pnpm tauri build`, manual checks) — the agent sandbox has no Rust toolchain or Windows. Progress: `docs/IMPLEMENTATION_PROGRESS.md`; audit: `docs/FULL_IMPLEMENTATION_AUDIT.md`. The statements below describe the state *before* this mission.
- **Current review stage:** **Phase 4 — Milestone 4.1 (Editor Workspace Architecture & UI Planning) APPROVED by the user, 2026-11-30. Phase 4 implementation has NOT started.** It is blocked by **gate D7**: the user must complete the native Windows verification of Milestone 3.1R first.
  - Phase 1 approved/closed. Phase 2 approved/closed, and amended by the Phase 4.1 decisions (`docs/UI_UX_DESIGN.md` §4.0).
  - Phase 3 = Milestone 3.1 + Milestone 3.1R. 3.1R was merged in PR #3; its Rust/Tauri side is still unverified natively.
  - **There is no "Phase 3.2"** — earlier text using that name meant Phase 4.
- **Phase 4.1 decisions (user, 2026-11-30):**
  - **D1** single Editor screen with viewport modes.
  - **D2** presets General / Scene Design / Animation / Node Workflow / Website Design.
  - **D3** custom layout engine, dockview as fallback only.
  - **D4** Document model v2 *approved in principle as a high-risk migration*: complete migration tests, backward compatibility and recovery required before implementation (TD-016).
  - **D5** document vs UI state separation.
  - **D6** no fake controls for unbuilt features.
  - **D7** native Windows verification of 3.1R is **mandatory** before implementation.
  - Canonical spec: `docs/PHASE4_EDITOR_WORKSPACE_ARCHITECTURE.md`. Decisions: TD-016, TD-019 – TD-022.
- **Phase 1 decisions approved:** Decision 1 resolved — **custom animation runtime (Path A)**; stack accepted as baseline with exact pinning in Phase 3.
- **2026-11-30 audit completed (no code written):** Deep Technical Research & Documentation Audit — all major claims re-verified against primary sources; stale GSAP/version references corrected across all docs; **new canonical documents created:** `docs/RESEARCH_EVIDENCE.md` (evidence matrix) and `docs/TECHNICAL_DECISIONS.md` (canonical decision log TD-001…TD-014). Audit statuses: TD-002 (Animation Core architecture) **PROPOSED — requires user approval**; TD-003–TD-008 decided; TD-009–TD-013 deferred.
- **Correction (2026-11-30 audit):** the Milestone 3.1 status line previously here overstated the result. It claimed a passing Tauri `cargo build` that had not been run, a Tauri fs-plugin persistence path that could not work (missing capabilities, broken `nodewebDir`), and "no fake UI" while the Density setting, dock tabs and several shortcuts were non-functional. See `docs/AUDIT_2026-11-30_FULL_PROJECT_AUDIT.md`.
- **Implementation status (Milestone 3.1R, 2026-11-30):** see `docs/PHASE3_MILESTONE_31R_REMEDIATION_REPORT.md`. Web layer verified in the sandbox: frozen install, typecheck, ESLint (0 problems), Vitest **175/175** (15 files), Vite production build, Playwright E2E **14/14** (2 files) against the built bundle. **Not verified:** the Rust/Tauri side (`cargo test`, `cargo build`, `pnpm tauri build`) — no Rust toolchain or crates.io access in the agent sandbox; exact Windows verification steps are in the 3.1R report §Native verification. Native desktop behavior must be confirmed on Windows before Phase 4 begins.
- **Phase 2 deliverables:** `docs/UI_UX_DESIGN.md` (design system, workspaces, panels, node editor, timeline, workflows, shortcuts, component inventory).
- **Next action:**
  1. **Gate D7** — the user runs the 3.1R Windows verification (`cargo test` in `src-tauri`, `pnpm tauri build`, the 10 manual checks in the 3.1R report §3) and reports the result. Any failure is fixed in a follow-up PR first.
  2. After a PASS and explicit authorization: **Milestone 4.2 — Foundations** (command registry, Edit / View / Workspace menus, store split, screen switch; no visual change).
  3. Milestone 4.6 (model v2) additionally needs its migration test plan approved before any code.
  - The audit's TD-002 proposal should still be approved or amended before Phase 11/12 implementation.

> This file is updated as phases complete. The phase-gate record (what is approved, what is done) is maintained here and in `PROJECT_MASTER_PLAN.md`.

## 11. Agent Skills (Installed)

Installed 2026-11-30 from the Collective Brain catalogue into the project-local `skills/` folder. Full inventory, sources, and rejection reasons: `skills/INSTALLED_SKILLS.md`.

**Precedence (authoritative order):** user instructions → this file → project docs (`docs/ARCHITECTURE.md`, `docs/TECHNICAL_DECISIONS.md`, `docs/ROADMAP.md`) → installed skill instructions → skill defaults. **No installed skill may override AGENTS.md or the approved architecture.**

**Phase discipline:** skills are used only within the currently approved phase. No skill workflow may start an unapproved phase, skip an approval gate, change the approved architecture, or introduce GSAP into the NODEWEB editor core.

**Skill selection:** use `skills/SKILL_ROUTING.md` to match tasks to skills. Explicitly read the selected `SKILL.md` and relevant references before applying them. Runtime auto-loading is not verified. Explicit user request triggers the named skill unless it conflicts with safety or project gates.
