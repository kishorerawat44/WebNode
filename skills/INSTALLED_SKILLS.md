# INSTALLED_SKILLS.md — NODEWEB Agent Skills Manifest

**Installed:** 2026-11-30 · **Catalogue:** [collectivebrain.de/en/skills](https://collectivebrain.de/en/skills/) · **Scope:** NODEWEB project-local (`skills/`), not global.

## Scope & safety

- All skills installed as **project-local SKILL.md instruction files** in this `skills/` folder. **No global config changes, no hooks installed, no dependencies added, no product code.**
- Downloaded directly from the authors' official GitHub repositories (raw files) — not via the `npx skills add` CLI, which would modify global agent config and install hooks.
- Every SKILL.md was opened and inspected before installation. Automated pattern scan found no hidden characters, no download-and-run, no credential access, and no instructions to override project rules.
- **`nodeweb-development/SKILL.md` is untouched** — it remains the project's authoritative development skill.
- **AGENTS.md remains authoritative.** No installed skill may override it. The Superpowers `using-superpowers` skill explicitly states user instructions (AGENTS.md) take precedence over skills — this aligns with the NODEWEB rule.
- No installed skill introduces GSAP or conflicts with the approved custom Animation Core strategy (TD-001/TD-002).

## 1. Installed skills

### 1. Superpowers — structured software development workflow
- **Source:** https://github.com/obra/superpowers (MIT)
- **Location:** `skills/superpowers/<skill-name>/SKILL.md`
- **Installed sub-skills (13):** brainstorming · writing-plans · test-driven-development · systematic-debugging · executing-plans · subagent-driven-development · dispatching-parallel-agents · requesting-code-review · receiving-code-review · finishing-a-development-branch · verification-before-completion · using-git-worktrees · using-superpowers
- **Improves:** end-to-end development workflow — requirement clarification before building, plan authoring, test-first execution, systematic bug diagnosis, parallel sub-agent execution, git-worktree isolation, review requests, and orderly branch completion.
- **NODEWEB adaptations:** none required to the files. Integration rule: the workflow (brainstorm → plan → TDD → review → finish) **must defer to the phase-gate process** in AGENTS.md — no skill may start an unapproved phase; plans must follow the approved roadmap.

### 2. TDD — test-driven development
- **Source:** https://github.com/mattpocock/skills/tree/main/skills/engineering/tdd (MIT)
- **Location:** `skills/tdd/SKILL.md` (+ `tests.md`, `mocking.md`)
- **Improves:** red-green-refactor discipline — test seams agreed before writing tests, one failing test per cycle, mocks only at system boundaries, anti-pattern avoidance.
- **NODEWEB adaptations:** none required. The skill already honors project glossaries and ADRs; NODEWEB's `docs/` and phase exit criteria serve as the authoritative context.

### 3. Frontend UI Engineering — quality frontend implementation
- **Source:** https://github.com/addyosmani/agent-skills/tree/main/skills/frontend-ui-engineering (MIT)
- **Location:** `skills/frontend-ui-engineering/SKILL.md` (+ `references/shared/accessibility-checklist.md`)
- **Improves:** production-quality UI — component structure, state management, design-system adherence, anti-AI-aesthetic rules, WCAG 2.1/2.2 AA, and verification via the project's own test/typecheck/lint.
- **NODEWEB adaptations:** none required. Must respect the NODEWEB design system in `docs/UI_UX_DESIGN.md` (the project design system is authoritative over the skill's generic guidance).

### 4. Design Critique — visual design review
- **Source:** https://collectivebrain.de/en/skills/design-design-critique/ (curated; original author Anthropic, https://github.com/anthropics/skills)
- **Location:** `skills/design-critique/SKILL.md`
- **Improves:** structured design feedback on usability, hierarchy, consistency, accessibility — output as a Finding/Severity/Recommendation table.
- **NODEWEB adaptations:** none required.

### 5. Prototype — test ideas before committing
- **Source:** https://github.com/mattpocock/skills/tree/main/skills/engineering/prototype (MIT)
- **Location:** `skills/prototype/SKILL.md` (+ `LOGIC.md`, `UI.md`)
- **Improves:** throwaway prototypes to settle design questions — single HTML logic demos or switchable UI variants — before real implementation.
- **NODEWEB adaptations:** prototypes are **throwaway, never production** — must never enter the approved architecture or be shipped; validated decisions fold into the real code through the normal phase process.

### 6. Review Animations — animation quality, timing, easing, performance
- **Source:** https://github.com/emilkowalski/skills/tree/main/skills/review-animations (MIT)
- **Location:** `skills/review-animations/SKILL.md` (+ `STANDARDS.md`)
- **Improves:** strict review of animation/motion code against ten standards (justified motion, easing, duration, transform-origin, interruptibility, GPU-only properties, reduced-motion, asymmetric enter/exit) with a Block/Approve verdict.
- **NODEWEB adaptations:** review scope is **UI/DOM animation code** (CSS/WAAPI). For NODEWEB's custom Animation Core and 3D/shader/effect animation, the review applies to the animation definitions and DOM adapter layer, **not** as a replacement for the Animation Core architecture (TD-001/TD-002 remain authoritative). Explicitly called on demand — it does not auto-invoke.

### 7. Code Review & Quality — systematic code review
- **Source:** https://github.com/addyosmani/agent-skills/tree/main/skills/code-review-and-quality (MIT)
- **Location:** `skills/code-review-and-quality/SKILL.md` (+ `references/shared/performance-checklist.md`, `security-checklist.md`)
- **Improves:** five-axis pre-merge review (correctness, readability, architecture, security, performance), structural-remedy proposals, change sizing, commit-message rules.
- **NODEWEB adaptations:** none required. Architecture-axis findings must defer to the approved architecture in `docs/ARCHITECTURE.md` and `docs/TECHNICAL_DECISIONS.md`.

### 8. Improve Codebase Architecture — architectural analysis and refactoring
- **Source:** https://github.com/mattpocock/skills/tree/main/skills/engineering/improve-codebase-architecture (MIT)
- **Location:** `skills/improve-codebase-architecture/SKILL.md` (+ `HTML-REPORT.md`)
- **Improves:** shallow-module detection via the deletion test, visual HTML refactoring reports, deepening candidates, GLOSSARY.md/ADR discipline.
- **NODEWEB adaptations:** **refactoring proposals are advisory** — any architectural change requires prior user approval per AGENTS.md (impact analysis), and must not contradict `docs/ARCHITECTURE.md` or the canonical decision log. **Known dependency:** it references companion skills `codebase-design`, `grilling`, and `domain-modeling`, which are not installed. Use this skill for initial assessment/recommendations only; if it requires those companions for a task, stop and report rather than treating it as fully functional.

### 9. Accessibility — accessibility auditing
- **Source:** https://github.com/addyosmani/web-quality-skills/tree/main/skills/accessibility (MIT)
- **Location:** `skills/accessibility/SKILL.md` (+ `references/A11Y-PATTERNS.md`, `references/WCAG.md`)
- **Improves:** WCAG 2.2 AA auditing and source fixes — Lighthouse/axe evidence, keyboard flows, accessibility-tree snapshots, contrast/target-size tables, copy-ready focus-trap and skip-link patterns.
- **NODEWEB adaptations:** live audits need a rendered page (Chrome DevTools MCP / Lighthouse CLI / axe); without them the skill falls back to code review + checklists. NODEWEB's own a11y requirements (Phase 2 design system) remain authoritative.

### 10. Security Audit — security analysis
- **Source:** https://github.com/cloudflare/security-audit-skill/tree/main/skills/security-audit (MIT)
- **Location:** `skills/security-audit/SKILL.md` + 13 domain guides (`ATTACK-CLASSES.md`, `CLIENT-SIDE.md`, `DESKTOP-MOBILE-AND-LOCAL-IPC.md`, `WEB-PROTOCOL-AND-AUTH.md`, `AI-AND-LLM.md`, etc.) + `report-schema.json` + 2 dependency-free Node validators (`validate-findings.cjs`, `validate-coverage-ledger.cjs`)
- **Improves:** defensive security review — evidence-backed findings, sandboxed execution only (no network, no dependencies, fixed resource limits), prioritized fixes, full six-phase audit mode on explicit request.
- **NODEWEB adaptations:** the Node validators are **dependency-free and read-only** (they validate JSON files produced by the skill); run them only on skill-generated JSON, never on arbitrary input. Full audit mode writes reports **outside the project** by default — keep it that way.

## 2. Skills rejected / not installed

| Skill / item | Reason |
|---|---|
| **diagnosing-superpowers** (part of Superpowers pack) | Reads local session transcripts and creates a working folder in the home directory. Privacy-sensitive, not part of the core development workflow. Rejected at install time. |
| **writing-skills** (part of Superpowers pack) | Meta-skill for authoring new skills — outside the development-workflow goal. SKIPPED, not rejected on quality grounds. |
| **Animate** (catalogue) | Animation-*building* skill, not in the user's priority list; NODEWEB's animation work follows the approved custom Animation Core strategy. Not installed. |
| **Accessibility Review (WCAG 2.1 AA)** (catalogue) | Duplicate-purpose alternative to the requested **Accessibility** (WCAG 2.2, deeper audit+fix workflow). Installed the requested one only. |
| **Security And Hardening** (catalogue) | Duplicate-purpose alternative to the requested **Security Audit**. Installed the requested one only. |
| **Companion skills** `codebase-design`, `grilling`, `domain-modeling` (mattpocock) | Referenced by Improve Codebase Architecture; not installed. The architecture skill is limited to assessment/recommendations unless companions are installed with user approval. |
| **All other catalogue skills** (~109) | Outside the 10 requested priorities — marketing, branding, content, Azure/Supabase/Google-specific, etc. Not relevant to NODEWEB. |

## 3. Existing skill confirmation

`skills/nodeweb-development/SKILL.md` is **intact and unmodified** (200 lines, original content). It remains the project's authoritative development skill; the newly installed skills are supplementary capabilities layered on top.

## 4. Skill selection and activation (runtime auto-loading unverified)

- **Skill selection:** choose the relevant skill using `skills/SKILL_ROUTING.md`. The agent must explicitly read the selected skill's `SKILL.md` and task-relevant references before applying it. Explicit user request always triggers the named skill unless it conflicts with safety or project gates.
- **Precedence (authoritative order):** user instructions → `AGENTS.md` → project docs (`docs/ARCHITECTURE.md`, `docs/TECHNICAL_DECISIONS.md`, roadmap) → installed skill instructions → skill defaults. Skills never override AGENTS.md or the approved architecture.
- **Phase discipline:** skills are used within the current approved phase only. No skill workflow may start an unapproved phase, skip an approval gate, or change the approved architecture.
- **Explicit-activation skills:** `review-animations` and `improve-codebase-architecture` are called on request (they self-gate); `security-audit` advises by default and runs full audit mode only on explicit request.
- **Runtime auto-loading:** UNVERIFIED. The presence of project-local skill files does not establish that the agent environment discovers or auto-loads them. Do not claim automatic activation until tested in that runtime.
