/** Shared HTTP JSON call for network providers: timeout, status handling, redaction. */
import { ProviderError, redact, withTimeout } from './types.ts';
import type { FetchLike } from './types.ts';

export async function postJson(
  provider: string,
  fetchImpl: FetchLike,
  url: string,
  body: unknown,
  options: { headers?: Record<string, string>; timeoutMs: number; signal?: AbortSignal; secrets?: readonly (string | undefined)[] },
): Promise<unknown> {
  let res: Awaited<ReturnType<FetchLike>>;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...options.headers },
      body: JSON.stringify(body),
      signal: withTimeout(options.signal, options.timeoutMs),
    });
  } catch (err) {
    const e = err as Error;
    const timedOut = e.name === 'TimeoutError' || e.name === 'AbortError';
    throw new ProviderError(provider, timedOut ? `request timed out or was aborted (${options.timeoutMs} ms)` : `cannot reach ${new URL(url).origin}: ${redact(e.message, options.secrets)}`, {
      retryable: true,
      cause: err,
    });
  }
  const text = await res.text();
  if (!res.ok) {
    const hint = res.status === 401 || res.status === 403 ? ' (check the API key)' : res.status === 404 ? ' (check the base URL and model name)' : res.status === 429 ? ' (rate limited)' : '';
    throw new ProviderError(provider, `HTTP ${res.status}${hint}: ${redact(text.slice(0, 300), options.secrets)}`, {
      status: res.status,
      retryable: res.status === 429 || res.status >= 500,
    });
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ProviderError(provider, `response is not JSON: ${redact(text.slice(0, 200), options.secrets)}`);
  }
}
