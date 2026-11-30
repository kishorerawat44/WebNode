/**
 * Provider-independent AI interface. The graph engine only ever talks to an
 * `AIProvider`; adding a provider means implementing `complete` — the engine
 * does not change.
 */

export type ChatRole = 'system' | 'user' | 'assistant';

export interface ChatMessage {
  readonly role: ChatRole;
  readonly content: string;
}

export interface CompletionRequest {
  readonly messages: readonly ChatMessage[];
  /** Ask the provider for a JSON object (providers that support it). */
  readonly json: boolean;
  readonly temperature: number;
  readonly maxTokens: number;
  readonly signal?: AbortSignal;
}

export interface CompletionResponse {
  readonly text: string;
  readonly model: string;
  readonly usage?: { readonly promptTokens?: number; readonly completionTokens?: number };
}

export interface AIProvider {
  /** Stable id: "mock", "ollama", "openai-compatible", … */
  readonly id: string;
  /** Human-readable name incl. model, never secrets. */
  readonly label: string;
  complete(request: CompletionRequest): Promise<CompletionResponse>;
}

/** Thrown by providers; the message never contains API keys. */
export class ProviderError extends Error {
  readonly provider: string;
  readonly status?: number;
  readonly retryable: boolean;
  constructor(provider: string, message: string, options: { status?: number; retryable?: boolean; cause?: unknown } = {}) {
    super(`${provider}: ${message}`, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'ProviderError';
    this.provider = provider;
    if (options.status !== undefined) this.status = options.status;
    this.retryable = options.retryable ?? false;
  }
}

/** Minimal fetch signature so tests can inject a fake (no network). */
export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

/** Hide anything that looks like a secret before it reaches an error message or log. */
export function redact(text: string, secrets: readonly (string | undefined)[] = []): string {
  let out = text;
  for (const s of secrets) if (s && s.length >= 4) out = out.split(s).join('[redacted]');
  return out.replace(/\b(sk|rk|pk|or)-[A-Za-z0-9_-]{8,}\b/g, '[redacted]').replace(/(Bearer\s+)[^\s"']+/gi, '$1[redacted]');
}

/** Combine the caller's signal with a timeout. */
export function withTimeout(signal: AbortSignal | undefined, ms: number): AbortSignal {
  const timeout = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}
