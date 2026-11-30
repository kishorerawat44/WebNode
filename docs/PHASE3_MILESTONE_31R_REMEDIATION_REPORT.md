# NODEWEB — Phase 3, Milestone 3.1R: Foundation Remediation — Report

**Date:** 2026-11-30 · **Branch:** `arena/c4e2280e-webnode` (from `main@46c9a16`) · **Status:** implemented; web layer fully verified; **Rust/Tauri side not compiled in the agent sandbox**, so it needs the Windows verification below before Phase 4.

Milestone 3.1R fixes the defects that the 2026-11-30 full-project audit (`docs/AUDIT_2026-11-30_FULL_PROJECT_AUDIT.md`) found in Milestone 3.1. The fixes are minimal and targeted, not a rewrite. **No Phase 4 work was started.** Phase 3 closes with 3.1R; there is no "Phase 3.2".

## 1. Scope delivered

| Area | Problem found in 3.1 | What 3.1R does |
|---|---|---|
| **A. UI sizing** | Tailwind 4 `--spacing-*` design tokens collided with `max-w-*` utilities: `.max-w-md` resolved to `0.75rem`, so dialogs collapsed to about 12 px and the empty-state text wrapped one word per line. | Spacing tokens moved out of the `--spacing-*` namespace, so `max-w-*` resolves to container sizes again. The new shared `Dialog` is `w-full max-w-sm/md`, `max-h-full`, with a scrolling body and a 16 px overlay inset. Tested in unit tests (CSS token regression) and in E2E: 384 px at 1440×900, 328 px at a 360 px viewport, no overflow at 1280×800. |
| **B. Native fs persistence** | Tauri `plugin-fs` was used but no capability granted it. `nodewebDir` was built by string concatenation. All desktop I/O failed. | Replaced by NODEWEB's own Rust commands (`src-tauri/src/projects.rs`, TD-018): authorized-path set, recent-projects index, atomic writes, 64 MiB limit, `PathBuf` joins only, Windows drive/UNC paths, typed `{kind,message}` errors. Commands are `async` (no main-thread blocking), and dialogs are parented to the window. The fs plugin was removed (npm and Cargo). |
| **C. File operations** | No Open picker or Save As location. No unsaved-changes protection. Dialogs could stack. | Real File menu: **New Project… / Open… / Save / Save As… / Close Project / Settings…**. Desktop uses native open/save dialogs (folder and name). Save updates the current path. Open restores content. Corrupted files show a specific message. An unsaved-changes prompt (Save / Don't Save / Cancel) guards New, Open, Close, opening another project and closing the window (Tauri `onCloseRequested`; browser `beforeunload`). Only one dialog or prompt can be open at a time, and Cancel is always silent. |
| **D. Density** | Setting persisted but changed nothing. | Implemented: Comfortable (4 px unit) / Compact (3.5 px unit), applied app-wide through `html[data-density]`, persisted, and ignoring unknown values. Dialog widths are unaffected. Verified in E2E (computed padding, dock width, reload). |
| **E. Shortcuts** | Fired inside text fields (Ctrl+Z broke text undo, Ctrl+P navigated while typing). Key repeat re-opened dialogs. | Context-scoped resolver: only Save / Save As fire in text fields. Nothing fires while a modal is open. Auto-repeat is ignored. One listener, cleaned up on unmount (StrictMode-safe). Every binding is documented in `UI_UX_DESIGN.md` §9.1; unbound keys are listed honestly. |
| **F. Bottom dock** | Timeline / Node Editor tabs only switched the main workspace. | Fake tabs removed. The dock hosts the real **Validation** panel. No docking engine (Phase 4, TD-019). |
| **G. History** | Non-document operations entered history. Save As corrupted it. Dirty state drifted. | History holds document content only. Dirty state = content key ≠ saved key, so undoing back to saved clears it. Save As rebases and compacts history without adding entries. Redesign deferred (TD-015). |
| **H. Document model** | Malformed files could crash the app (e.g. non-string `meta.name`). | `validate.ts` rejects structural corruption with readable messages (types, collections, duplicate/invalid ids, future schema). Dangling references are reported in Validation, not rejected. Migration rejects non-object sections. No model v2 (TD-016). |
| **I. IndexedDB** | A new connection per operation; unhandled `blocked` / quota / version errors. | One cached connection, reset on `versionchange` / close. Errors are mapped (`storage_unavailable` for quota/blocked). In-memory fallback **with a visible Dashboard warning**. E2E asserts exactly one `indexedDB.open` across create → save → save-as → reopen. |
| **J. Security** | CSP was `null`. Capabilities did not match usage. | CSP enabled with no `unsafe-*` in production. Capabilities are `core:default` + `core:window:allow-destroy` only. E2E runs the built bundle under the shipped CSP: zero violations, and an injected inline script is blocked. TD-018. |
| **K. UI accuracy** | Wrong counts/labels, "schema v—", duplicate "NODEWEB" text, misleading controls. | Cards show "N objects · N sections · N nodes" with correct pluralization, or "Can’t be read: <reason>" for unreadable entries. The status bar shows "Project schema vN" only when a document is open. The top bar no longer repeats "No project". Disabled controls explain why. The project name supports inline rename (the first real document edit, which makes undo/redo and dirty state testable end to end). |

## 2. Files changed

**Desktop (Rust/Tauri):**
- `src-tauri/src/projects.rs` (new), `src-tauri/src/lib.rs`
- `Cargo.toml` (plugin-fs → serde + serde_json), `Cargo.lock`
- `capabilities/default.json`, `tauri.conf.json` (CSP), `gen/schemas/*` (fs permissions removed)

**Persistence:** `src/core/persistence/`
- New: `errors.ts`, `paths.ts`
- Updated: `types.ts`, `tauriBackend.ts`, `browserBackend.ts`

**Document:**
- New: `src/core/document/validate.ts`
- Updated: `migration.ts`, `serialize.ts`

**History:** `src/core/history/history.ts` (`rebase`, `compact`)

**Stores:**
- Updated: `src/core/store/documentStore.ts`, `sessionStore.ts`
- New: `promptStore.ts`

**File actions:** `src/core/files/fileActions.ts`, `useCloseGuard.ts` (new)

**Shortcuts:** `src/core/shortcuts/useShortcuts.ts`

**Shell:**
- New: `FileMenu.tsx`, `FileDialogs.tsx`, `SaveAsDialog.tsx`, `UnsavedChangesDialog.tsx`, `ProjectNameField.tsx`
- Updated: `TopBar.tsx`, `BottomDock.tsx`, `LeftRail.tsx`, `StatusBar.tsx`, `SettingsDialog.tsx`

**UI components:** `src/ui/Dialog.tsx`, `Tabs.tsx`, `IconButton.tsx`, `Toasts.tsx`

**Styles:** `src/styles/index.css`

**Workspaces:** `src/workspaces/dashboard/Dashboard.tsx`, `ProjectCard.tsx`, `NewProjectDialog.tsx`; `src/workspaces/validation/ValidationPanel.tsx`

**App entry:** `src/App.tsx`, `src/main.tsx`

**Dependencies:** `package.json` and `pnpm-lock.yaml` — removed `@tauri-apps/plugin-fs`; **no dependencies added**.

**Tests:**
- New: `validate.test.ts`, `errors.test.ts`, `paths.test.ts`, `tauriBackend.test.ts`, `shortcuts.test.tsx`, `useCloseGuard.test.tsx`, `Dialog.test.tsx`, `tokens.test.ts`, `SettingsDialog.test.tsx`, `src/test/{fakeBackend,resetStores}.ts`, `e2e/remediation.spec.ts`
- Rewritten or extended: `documentStore.test.ts`, `browserBackend.test.ts`, `history.test.ts`, `Shell.test.tsx`, `Dashboard.test.tsx`, `e2e/app.spec.ts` (updated for the new empty-state copy and the dialog-scoped Create button)

**Docs:**
- Status and design: `AGENTS.md` §10, `PROJECT_MASTER_PLAN.md`, `docs/ROADMAP.md`, `docs/ARCHITECTURE.md` (§4.1–4.2), `docs/UI_UX_DESIGN.md` (§3.3, §4.1, §4.1.1, §9.1, §9.2)
- Decisions: `docs/TECHNICAL_DECISIONS.md` (TD-015…TD-019)
- 3.1 report and plan (correction notices)
- `skills/nodeweb-development/SKILL.md` (status line)
- This report, plus `docs/remediation-evidence/` (2 after-screenshots matching the audit's before-screenshots)

## 3. Verification

All commands were run in the repository root on Node 22.22.3 / pnpm 10.34.9.

| Check | Command | Result |
|---|---|---|
| Frozen install | `corepack pnpm install --frozen-lockfile` | PASS |
| Typecheck | `corepack pnpm run typecheck` | PASS (0 errors) |
| Lint | `corepack pnpm run lint` | PASS (0 problems) |
| Unit / component | `corepack pnpm run test` | **PASS — 15 files, 175 tests** |
| Production build | `corepack pnpm run build` | PASS (JS 304 kB / 92.6 kB gzip; CSS 24.4 kB) |
| E2E | `corepack pnpm exec playwright test` (see note) | **PASS — 2 files, 14 tests** |
| Rust unit tests | `cargo test` (in `src-tauri`) | **NOT RUN** — no Rust toolchain / crates.io in the sandbox |
| Native build | `corepack pnpm tauri build` | **NOT RUN** — same reason |

**E2E note:** the Playwright CDN is unreachable in the agent sandbox. The suite was run with the repository's `playwright.config.ts`, plus a local, uncommitted overlay that only sets `launchOptions.executablePath` to a sandbox Chromium build. The tests and the web server (`vite preview` of the production bundle) are unchanged.

**E2E coverage (`e2e/remediation.spec.ts`):**
- Dialog and empty-state sizing at 1440×900, 360×420 and 1280×800.
- Density: computed padding and dock width change, then persist across reload.
- New → rename → undo/redo → Save → Save As → reload; both projects restored, with one IndexedDB connection.
- Open… via the real file chooser: valid file, corrupted file (readable error), and a dangling reference reported in Validation.
- Unsaved guard: Cancel, Don't Save and page close (`beforeunload`).
- Shortcuts while typing in the name field (Ctrl+Z edits text, Ctrl+P doesn't navigate) and outside it (they act on the app).
- Ctrl+N doesn't stack and doesn't reopen.
- Bottom dock shows Validation, has no fake tabs and doesn't navigate.
- Production bundle under the shipped CSP.

**Unit coverage highlights:**
- Persistence: Tauri backend over mocked IPC (every command, cancel, error mapping, Windows paths), path utilities (reserved names, illegal characters, Unicode), browser backend (CRUD, corruption, 64 MiB limit, volatile-storage notice).
- Document store lifecycle: busy guard, Save As history rebase/compact, dirty accuracy.
- Shortcut resolver table and focus contexts; listener lifecycle under StrictMode.
- Close guard (save / discard / cancel / save failure keeps the window open).
- Dialog focus management.
- Dashboard: loading, error with Retry, counts, removal semantics.
- Shell: menu, guard, dock, labels, rename.

### Native verification (Windows) — required before Phase 4

The Rust code was checked against the Tauri 2.13.0 and rfd 0.18.0 sources (API signatures, `Send` bounds, window-handle traits), but it has **not been compiled**. On a Windows machine with the Tauri prerequisites (Rust stable ≥ 1.77, MSVC build tools, WebView2):

1. `corepack pnpm install --frozen-lockfile`
2. `cd src-tauri && cargo test` — expect all `projects::tests` to pass. The `handles_windows_paths` test runs only on Windows; `permission_denied_is_classified` runs only on Unix.
3. `cd .. && corepack pnpm tauri build` — expect an installer under `src-tauri/target/release/bundle/`. If `Cargo.lock` needs updating, run `cargo update -p nodeweb` once and commit the lock file.
4. Run the built app and check, in order:
   1. **New Project** opens a native *Save* dialog. Pick `Documents\NW Test\` and a name; the file `<name>.nodeweb.json` is created.
   2. Rename the project in the top bar → "Unsaved changes" → **Ctrl+S** → the file on disk contains the new name.
   3. **Save As…** → choose a different folder/name → the title shows the new name; the old file is unchanged.
   4. **Close Project** → Dashboard lists both files (Recent). Restart the app → both are still listed and open correctly.
   5. **Open…** → pick a file that is not valid JSON → readable error toast; nothing changes.
   6. Make the project dirty and click the window **×** → the Unsaved prompt appears. Cancel keeps the window; Don't Save closes it; Save writes and closes.
   7. Mark the project folder read-only (Properties → Security → deny Write) → Ctrl+S → "permission denied" message; the app stays usable.
   8. Delete a recent file in Explorer → its Dashboard card shows "Can’t be read: …"; **Remove** forgets it.
   9. Settings → Density → Compact → the UI tightens; restart → still Compact.
   10. DevTools console (debug build): no CSP violations.

## 4. Visual verification

Screenshots were captured from the production bundle in Chromium at 1440×900 and 1280×800 and compared with `UI_UX_DESIGN.md`:
- §5.1 Dashboard: empty state, cards, search count.
- §4.1 shell: top bar save status, rename.
- §9.2 File menu.
- §8 modals: New, Save As, Unsaved prompt.
- §3.3 density.
- §13 minimum window.

Two defects found this way were fixed:
- The top bar showed "No project open · No project".
- Toasts covered the status bar.

Only the before/after evidence pair is committed: `docs/remediation-evidence/` next to `docs/audit-evidence/`.

## 5. Remaining issues and limitations

- **Native side unverified** (see §3). This is the main open risk.
- The project name is the only document edit in the UI. Editors arrive in later phases, so undo/redo is exercised through rename only.
- Browser target: Open… *imports* a copy into IndexedDB; there is no download/export of a project file from the browser (TD-017).
- Shortcut configuration in Settings, and the File-menu items Import Assets / Export / Exit, are not implemented (documented in UI/UX §9.1–9.2).
- `Cargo.lock` was pruned by hand (plugin-fs removed); `cargo` may rewrite it on first build.

## 6. Deferred work (with decision records)

- TD-015: transactional history.
- TD-016: model v2.
- TD-017: project bundle format.
- TD-018: security boundary. Decided; native verification pending.
- TD-019: docking and layout persistence (Phase 4).
- CI build matrix (Windows/macOS) and packaging remain for later milestones (ROADMAP Phase 3 subphases).

## 7. Recommendation

1. Review the PR.
2. Run the Windows native verification in §3.
3. If it passes, approve 3.1R to close Phase 3.

Phase 4 (Workspace & Panel System) should start only after that approval.
