# SECURITY.md

## Threat model

Everything a provider returns is **untrusted** (a model can be wrong, compromised, or steered by prompt injection in the user's text or in a pasted graph). The AI Lab's job is to turn that into either a graph that satisfies every catalog rule, or nothing.

## Controls

| Control | Where |
|---|---|
| **No execution.** Responses are parsed with `JSON.parse` only — no `eval`, `Function`, dynamic `import`, templates, shell or filesystem access driven by AI output. The engine never writes files (only the CLI `--out` flag, with a path the *user* passes). | `serialization/format.ts`, whole engine |
| **Strict JSON**: one bare object, or one wrapping code fence; prose around JSON is rejected. Response size limit (60 000 chars). | `extractJson` |
| **Schema whitelist**: allowed top-level, node, edge and output fields only; value types checked. | `validate.ts` stage 2/4 |
| **Node whitelist**: types must exist in the catalog built from the registry. | stage 5 |
| **Port whitelist**: ports must exist for the node's current settings (Node Lab `compileGraph`). | stage 6 |
| **Param validation**: types, ranges, integers, options, colour/text patterns; unknown settings rejected; no silent defaults. | stage 5 |
| **Unsafe-content scan**: HTML tags, event handlers, `javascript:`/`data:` URLs, function syntax, `eval/require/import/fetch(`, module syntax, `process.`/`window.` access, back-ticks/`${}`/`$(`, shell commands, path traversal and system paths; `__proto__`/`prototype`/`constructor` keys. The explanation is checked for markup and length. | `security/limits.ts` |
| **Limits**: 40 nodes, 80 edges, depth 16, 8 outputs, 200-char strings, 2000-char explanation, ids `^[A-Za-z][A-Za-z0-9_-]{0,63}$`. Overridable within hard bounds (`resolveLimits`). | `security/limits.ts` |
| **Repair limit**: at most 3 repair rounds, hard-clamped; bounded `for` loop. | `repair/repair.ts` |
| **Prompt hygiene**: control characters stripped, 2000-char cap, request fenced as data with back-tick fences neutralised, user text never in the system message. | `analyzer`, `prompts/build.ts` |
| **Secrets**: keys only from env vars, never logged, never in labels; error messages pass through `redact()`. No key in the repo; `.env*` git-ignored (except `.env.example`). | `providers/*` |
| **Demo server**: binds `0.0.0.0` for previews, 16 KB body limit, max 2 concurrent generations, 180 s timeout, CSP + `nosniff`, output escaped in the page, no keys sent to the browser. It is a local demo, not a hardened public service. | `ui/server.ts`, `ui/index.html` |

## Not covered (by design or yet)

- Authentication/rate limiting for the demo server beyond the concurrency cap — do not expose it publicly with a paid key.
- Semantic correctness: a graph can be valid but not what the user meant. The explanation and warnings help; a human reviews before use.
- Costs and abuse controls for paid providers.
