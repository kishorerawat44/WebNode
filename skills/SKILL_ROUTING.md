# NODEWEB Skill Routing & Activation

**Purpose:** Practical, explicit skill-loading guide. This is a routing guide, not evidence of automatic skill discovery.

## Activation rule
Project-local skills are stored in `skills/`. The runtime's automatic discovery/loading behavior is **not verified**. Until verified, the agent must explicitly read the skill `SKILL.md` and relevant referenced files before applying the skill. Do not read every skill for every task.

## Routes

| Task | Read these skills |
|---|---|
| Plan a new feature / clarify scope | `skills/superpowers/brainstorming/SKILL.md`; then `skills/superpowers/writing-plans/SKILL.md` if a plan is needed |
| Implement a feature (only in approved phase) | `skills/superpowers/using-superpowers/SKILL.md`; `skills/superpowers/executing-plans/SKILL.md` if executing an approved plan; `skills/tdd/SKILL.md`; UI task: `skills/frontend-ui-engineering/SKILL.md` |
| Fix a bug | `skills/superpowers/systematic-debugging/SKILL.md`; `skills/tdd/SKILL.md` when regression tests are appropriate |
| UI/UX critique | `skills/design-critique/SKILL.md`; if inspecting implemented UI, also `skills/frontend-ui-engineering/SKILL.md` |
| Animation/motion review | `skills/review-animations/SKILL.md` and `skills/review-animations/STANDARDS.md`; apply project animation decisions in `docs/TECHNICAL_DECISIONS.md` |
| Architecture assessment/refactor proposal | `skills/improve-codebase-architecture/SKILL.md`; inspect its referenced companion skills first. Those companion skills are not installed; if required, stop and report instead of assuming them. Do not refactor without approval. |
| Code review | `skills/code-review-and-quality/SKILL.md` and relevant checklist references |
| Accessibility review/fix | `skills/accessibility/SKILL.md`; relevant `references/` guide |
| Security question/focused review | `skills/security-audit/SKILL.md` and only relevant domain guide(s) |
| Full security audit | Only when explicitly requested/approved; read the security-audit skill's full methodology and scope first |
| Prototype/design experiment | `skills/prototype/SKILL.md` plus only `LOGIC.md` or `UI.md` as relevant; prototypes are disposable and not production |

## Limits and precedence
1. User instructions.
2. `AGENTS.md`.
3. Approved project decisions/docs and phase gates.
4. Selected supplementary skill.
5. Skill defaults.

- Use skills proportionately. Do not invoke subagents, worktrees, branches, or elaborate workflows unless useful and allowed.
- Never start an unapproved phase or implement future-phase features.
- No skill may silently change architecture, dependencies, product scope, or approved decisions.
- If skill instructions conflict with NODEWEB, follow NODEWEB and note the conflict.
- Security skill validator scripts are only for skill-generated structured reports; do not run them on arbitrary files.
- `improve-codebase-architecture` references uninstalled companion skills. Use it only for initial assessment/recommendations unless dependencies are installed with user approval.
- This guide does not assert that the agent runtime auto-loads skills.
