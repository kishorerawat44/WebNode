# PROVIDER_SETUP.md

The provider is chosen with environment variables. No key is needed for tests or the default setup. Copy `.env.example` for reference (it is **not** loaded automatically — export the variables in your shell).

| `AI_PROVIDER` | Variables | Notes |
|---|---|---|
| `mock` (default) | — | Deterministic, offline. Returns the planner's graph; can inject faults for tests. Answers `unsupported` when no recipe fits (it never invents graphs). |
| `ollama` | `OLLAMA_MODEL` (required), `OLLAMA_BASE_URL` (default `http://127.0.0.1:11434`) | `POST /api/chat`, `stream: false`, `format: "json"`. |
| `openai-compatible` / `openai` | `OPENAI_MODEL` (required), `OPENAI_API_KEY`, `OPENAI_BASE_URL` (default `https://api.openai.com/v1`), `OPENAI_EXTRA_HEADERS` (JSON), `AI_JSON_MODE` (`0` disables `response_format`) | `POST {base}/chat/completions`. Works with LM Studio, vLLM, Groq, Together… |
| `openrouter` | same as above; base URL defaults to `https://openrouter.ai/api/v1`, key from `OPENROUTER_API_KEY` if `OPENAI_API_KEY` is unset | Optional `OPENAI_EXTRA_HEADERS='{"HTTP-Referer":"…","X-Title":"NODEWEB AI Lab"}'`. |
| all network providers | `AI_TIMEOUT_MS` (default 120000) | |

```bash
# Ollama (local)
ollama pull qwen2.5:7b
AI_PROVIDER=ollama OLLAMA_MODEL=qwen2.5:7b corepack pnpm generate "subtle mouse parallax" -- --verbose

# OpenAI
AI_PROVIDER=openai OPENAI_MODEL=gpt-4o-mini OPENAI_API_KEY=sk-… corepack pnpm examples

# OpenRouter
AI_PROVIDER=openrouter OPENAI_MODEL=meta-llama/llama-3.1-70b-instruct OPENROUTER_API_KEY=… corepack pnpm ui
```

## Adding a provider (no engine change)

```ts
import { registerProvider } from './src/providers/index.ts';
import type { AIProvider } from './src/providers/types.ts';

registerProvider('my-llm', (env) => ({
  id: 'my-llm',
  label: `My LLM (${env.MY_MODEL})`,
  async complete({ messages, json, temperature, maxTokens, signal }) {
    const text = await callMyApi(messages, { json, temperature, maxTokens, signal });
    return { text, model: env.MY_MODEL ?? 'unknown' };
  },
}));
// AI_PROVIDER=my-llm …
```

Or pass any `AIProvider` directly: `generateGraph({ prompt, provider })`.

## Limitations of the live adapters (honest status)

- **Not tested against live endpoints here.** The sandbox has no network access to Ollama, OpenAI or OpenRouter. The adapters are unit-tested with a fake `fetch` (request URL/body/headers, JSON mode, auth, HTTP errors, rate limits, timeouts, unreachable server, bad response shapes, key redaction). First live runs may need small adjustments.
- No streaming, no retries/back-off (a provider error ends the run with a clear message; repair rounds only handle invalid graphs), no token counting or cost tracking.
- `response_format: json_object` is not supported by every OpenAI-compatible server — set `AI_JSON_MODE=0`; the strict parser still accepts one wrapping code fence.
- Ollama `format: "json"` forces syntactically valid JSON, not a valid graph — validation and repair still do the real work.
- Small local models (≤ 3B) often ignore the plan or invent ports; expect more repair rounds or failures. 7B+ instruction models are recommended.
- The demo UI runs the provider on the server; keys stay in the server environment and are never sent to the browser.
- Prompt-injection resistance relies on validation, not on the model obeying rule 12.
