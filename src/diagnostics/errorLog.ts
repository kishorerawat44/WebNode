/**
 * Error log for bug reports (docs/BUG_REPORTS.md).
 *
 * Collects errors from every layer into a bounded, session-only list:
 * uncaught errors, unhandled promise rejections, `console.error`, error
 * toasts, crashed panels (ErrorBoundary), AI/Chat failures and explicit
 * `recordError` calls. Nothing is sent anywhere — the user copies or
 * downloads a report and decides where it goes.
 *
 * Secrets never enter the log: every message, stack and detail goes
 * through `redact()` (all saved AI keys plus common key/token formats).
 */
import { create } from 'zustand';

export type ErrorSource = 'uncaught' | 'promise' | 'console' | 'toast' | 'panel' | 'ai' | 'app';

export interface ErrorEntry {
  id: number;
  time: number;
  source: ErrorSource;
  message: string;
  stack?: string;
  /** Short extra context (panel name, action, …). */
  context?: string;
  /** How many times the same error repeated in a row. */
  count: number;
}

const MAX_ENTRIES = 100;
const MAX_MESSAGE = 2_000;
const MAX_STACK = 4_000;

/* ------------------------------------------------------------------ */
/* Redaction                                                           */
/* ------------------------------------------------------------------ */

type SecretSource = () => readonly string[];
const secretSources: SecretSource[] = [];

/** Register live secrets (e.g. saved API keys) that must never be logged. */
export function registerSecretSource(source: SecretSource): () => void {
  secretSources.push(source);
  return () => {
    const i = secretSources.indexOf(source);
    if (i >= 0) secretSources.splice(i, 1);
  };
}

const PATTERNS: [RegExp, string][] = [
  [/\b(Bearer)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [REDACTED]'],
  [/\b(x-api-key|api-key|authorization|apikey|api_key|access_token|token)(["']?\s*[:=]\s*["']?)[^\s"',;}&]{6,}/gi, '$1$2[REDACTED]'],
  [/\bsk-ant-[A-Za-z0-9_-]{8,}/g, '[REDACTED]'],
  [/\bsk-(?:or-|proj-)?[A-Za-z0-9_-]{16,}/g, '[REDACTED]'],
  [/\bgsk_[A-Za-z0-9]{16,}/g, '[REDACTED]'],
  [/\bxai-[A-Za-z0-9]{16,}/g, '[REDACTED]'],
  [/\bAIza[A-Za-z0-9_-]{30,}/g, '[REDACTED]'],
  [/\bhf_[A-Za-z0-9]{20,}/g, '[REDACTED]'],
  [/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}/g, '[REDACTED]'],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}/g, '[REDACTED]'],
  [/\bnvapi-[A-Za-z0-9_-]{20,}/g, '[REDACTED]'],
  [/([?&](?:key|api_key|apikey|token|access_token)=)[^&\s#]+/gi, '$1[REDACTED]'],
];

/** Remove API keys and tokens from any text. */
export function redact(text: string): string {
  let out = text;
  for (const source of secretSources) {
    let secrets: readonly string[];
    try {
      secrets = source();
    } catch {
      secrets = [];
    }
    for (const s of secrets) if (s && s.length >= 4) out = out.split(s).join('[REDACTED]');
  }
  for (const [re, rep] of PATTERNS) out = out.replace(re, rep);
  return out;
}

/* ------------------------------------------------------------------ */
/* Store                                                               */
/* ------------------------------------------------------------------ */

export interface ActionEntry {
  time: number;
  text: string;
}

interface ErrorLogState {
  entries: ErrorEntry[];
  /** Recent user actions (breadcrumbs) to explain what led to an error. */
  actions: ActionEntry[];
  /** Errors since the user last opened the bug report. */
  unseen: number;
  /** Bug report dialog visibility. */
  open: boolean;
  setOpen(open: boolean): void;
  clear(): void;
}

let seq = 0;
const MAX_ACTIONS = 40;

export const useErrorLog = create<ErrorLogState>((set) => ({
  entries: [],
  actions: [],
  unseen: 0,
  open: false,
  setOpen: (open) => set(open ? { open, unseen: 0 } : { open }),
  clear: () => set({ entries: [], actions: [], unseen: 0 }),
}));

export function openBugReport(): void {
  useErrorLog.getState().setOpen(true);
}

/** Add a breadcrumb (e.g. “Opened workspace Preview”). Redacted and bounded. */
export function recordAction(text: string): void {
  const t = redact(text).slice(0, 200);
  useErrorLog.setState((s) => ({ actions: [...s.actions, { time: Date.now(), text: t }].slice(-MAX_ACTIONS) }));
}

function describe(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error) {
    const cause = error.cause instanceof Error ? ` (cause: ${error.cause.message})` : '';
    return { message: `${error.name !== 'Error' ? `${error.name}: ` : ''}${error.message}${cause}`, stack: error.stack };
  }
  if (typeof error === 'string') return { message: error };
  try {
    return { message: JSON.stringify(error) ?? String(error) };
  } catch {
    return { message: String(error) };
  }
}

/** Add an error to the log (redacted, bounded, repeats collapsed). */
export function recordError(source: ErrorSource, error: unknown, context?: string): void {
  const d = describe(error);
  const message = redact(d.message).slice(0, MAX_MESSAGE) || '(no message)';
  const stack = d.stack ? redact(d.stack).slice(0, MAX_STACK) : undefined;
  const ctx = context ? redact(context).slice(0, 300) : undefined;
  useErrorLog.setState((s) => {
    const last = s.entries[s.entries.length - 1];
    if (last && last.source === source && last.message === message && last.context === ctx) {
      const updated = { ...last, count: last.count + 1, time: Date.now() };
      return { entries: [...s.entries.slice(0, -1), updated], unseen: s.open ? 0 : s.unseen + 1 };
    }
    const entry: ErrorEntry = { id: ++seq, time: Date.now(), source, message, ...(stack ? { stack } : {}), ...(ctx ? { context: ctx } : {}), count: 1 };
    return { entries: [...s.entries, entry].slice(-MAX_ENTRIES), unseen: s.open ? 0 : s.unseen + 1 };
  });
}

/* ------------------------------------------------------------------ */
/* Global capture                                                      */
/* ------------------------------------------------------------------ */

/** Hook window errors, unhandled rejections and console.error. Returns an uninstaller. */
export function installErrorCapture(target: Window = window): () => void {
  const onError = (e: ErrorEvent) => recordError('uncaught', e.error ?? e.message, e.filename ? `${e.filename}:${e.lineno}:${e.colno}` : undefined);
  const onRejection = (e: PromiseRejectionEvent) => recordError('promise', e.reason);
  target.addEventListener('error', onError);
  target.addEventListener('unhandledrejection', onRejection);
  const original = console.error;
  let inside = false;
  console.error = (...args: unknown[]) => {
    original.apply(console, args);
    if (inside) return;
    inside = true;
    try {
      const err = args.find((a) => a instanceof Error);
      const text = args.map((a) => (a instanceof Error ? a.message : typeof a === 'string' ? a : describe(a).message)).join(' ');
      recordError('console', err ? Object.assign(new Error(text), { stack: (err as Error).stack }) : text);
    } finally {
      inside = false;
    }
  };
  return () => {
    target.removeEventListener('error', onError);
    target.removeEventListener('unhandledrejection', onRejection);
    console.error = original;
  };
}

export function resetErrorLogForTests(): void {
  useErrorLog.setState({ entries: [], actions: [], unseen: 0, open: false });
}
