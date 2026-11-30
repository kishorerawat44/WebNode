# Bug reports

When something goes wrong, NODEWEB lets you build a report that you can paste into a chat or an issue. **Nothing is sent automatically.**

## How to make a report

1. Click the **bug icon** in the top bar (*Report a problem*). A red number on the icon shows how many errors happened since you last opened it.
   You can also use **Create bug report** under an error in the Chat, or on a panel that crashed.
2. Describe what you did and what went wrong.
3. Optional: tick **Include the project file** if the problem depends on your project. This adds your texts, scene and graph. Asset files (images, models) are never included.
4. Click **Copy report** and paste it, or save it with **Download .md** or **.json**.

**Clear log** empties the recorded errors and actions.

## What the report contains

| Section | Content |
|---|---|
| What happened | Your description |
| Errors | Time, source, message, repeat count, context and stack of each error this session (last 100) |
| Recent actions | Workspace and dock changes, project open/close, file operations, notices (last 40) |
| Environment | NODEWEB version, desktop app or browser, user agent, platform, language, screen and window size, online status, WebGL2 renderer |
| AI connection | Service, protocol, model, base URL, and whether a key is set. **The key itself is never included** |
| Project | Schema version and counts (pages, elements, objects, tracks, nodes, wires, assets) plus reference problems. No names or texts unless you include the project file |

Error sources:
- `uncaught`: a script error that nothing handled
- `promise`: a rejected promise that nothing handled
- `console`: anything logged with `console.error`, including React warnings
- `toast`: an error notification
- `panel`: a part of the window that crashed (see below)
- `ai`: Chat and model failures, including failed tool calls
- `app`: errors recorded directly by the app

## Crashed panels

The workspace, the right panel and the bottom panel each have an error boundary, and so does the whole app. If one crashes, only that area shows *“… stopped working”*, with the message and two buttons: **Try again** and **Create bug report**. The rest of the app keeps working, so you can still save.

## Privacy and secrets

- Every message, stack and context is redacted as it is recorded. The finished report is redacted once more.
- These are replaced with `[REDACTED]`:
  - Every AI key saved in the app, whatever its format
  - `Bearer …` tokens
  - `Authorization`, `x-api-key`, `api-key`, `api_key`, `token` and `access_token` values
  - `?key=` / `?api_key=` / `?token=` URL parameters
  - Common key formats: OpenAI/OpenRouter `sk-…`, Anthropic `sk-ant-…`, Groq `gsk_…`, xAI `xai-…`, Google `AIza…`, Hugging Face `hf_…`, GitHub `ghp_…`/`github_pat_…`, NVIDIA `nvapi-…`
- The log lives in memory only and disappears when the app closes.
- Still, read the report before you share it.

## Code

| File | Role |
|---|---|
| `src/diagnostics/errorLog.ts` | Error and action log, redaction, global capture (window `error`, `unhandledrejection`, `console.error`) |
| `src/diagnostics/installDiagnostics.ts` | Connects the log to toasts, session and document changes, and saved AI keys. Installed in `main.tsx` before the first render |
| `src/diagnostics/bugReport.ts` | Builds the report (Markdown and JSON) |
| `src/diagnostics/BugReportDialog.tsx` | The dialog |
| `src/diagnostics/ErrorBoundary.tsx` | Per-area crash fallback |

Tests: `src/diagnostics/diagnostics.test.tsx` covers:
- Redaction patterns and live secrets
- Repeat collapsing and size limits
- Global capture
- Report content without keys, and the project file only on request
- Error boundary fallback and recovery
- The full app flow: error toast → badge → dialog → copied report with the key removed

`ChatPanel.test.tsx` checks that Chat errors are logged and that the report opens from the error.
