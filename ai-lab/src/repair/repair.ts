/**
 * Validate → repair loop. At most `maxAttempts` repair requests (hard cap 3)
 * after the first answer; the loop is a bounded `for`, so it always ends.
 * An invalid graph is never returned as a result — the caller gets the last
 * validation errors instead.
 */
import type { CatalogEntry, NodeCatalog } from '../catalog/catalog.ts';
import { buildRepairMessages, repairCatalogContext } from '../prompts/build.ts';
import type { AIProvider, ChatMessage } from '../providers/types.ts';
import { MAX_REPAIR_ATTEMPTS } from '../security/limits.ts';
import type { Limits } from '../security/limits.ts';
import { validateResponse } from '../validation/validate.ts';
import type { ValidationResult } from '../validation/validate.ts';

export interface AttemptRecord {
  /** 0 = first generation, 1..3 = repairs. */
  readonly attempt: number;
  readonly kind: 'generate' | 'repair';
  readonly valid: boolean;
  readonly errorCount: number;
  readonly errorTypes: readonly string[];
  readonly responseChars: number;
  readonly model?: string;
  /** Set when the provider call itself failed. */
  readonly providerError?: string;
}

export interface RepairLoopInput {
  readonly provider: AIProvider;
  readonly catalog: NodeCatalog;
  readonly base: readonly ChatMessage[];
  readonly relevant: readonly CatalogEntry[];
  readonly limits: Limits;
  readonly temperature: number;
  readonly maxTokens: number;
  readonly signal?: AbortSignal;
  readonly onAttempt?: (record: AttemptRecord) => void;
}

export interface RepairLoopResult {
  readonly validation: ValidationResult;
  readonly attempts: readonly AttemptRecord[];
  readonly lastResponse: string;
  /** Message of the provider failure that stopped the loop, if any. */
  readonly providerError?: string;
}

/** Errors a repair round cannot fix: stop instead of spending attempts. */
const TERMINAL = new Set(['UNSUPPORTED_REQUEST']);

export async function generateWithRepair(input: RepairLoopInput): Promise<RepairLoopResult> {
  const maxRepairs = Math.min(MAX_REPAIR_ATTEMPTS, Math.max(0, input.limits.maxRepairAttempts));
  const attempts: AttemptRecord[] = [];
  let messages: readonly ChatMessage[] = input.base;
  let validation: ValidationResult | undefined;
  let lastResponse = '';

  for (let attempt = 0; attempt <= maxRepairs; attempt++) {
    const kind = attempt === 0 ? 'generate' : 'repair';
    let text: string;
    let model: string | undefined;
    try {
      const res = await input.provider.complete({
        messages,
        json: true,
        temperature: attempt === 0 ? input.temperature : Math.min(input.temperature, 0.1),
        maxTokens: input.maxTokens,
        ...(input.signal ? { signal: input.signal } : {}),
      });
      text = res.text;
      model = res.model;
    } catch (err) {
      const providerError = (err as Error).message;
      const record: AttemptRecord = { attempt, kind, valid: false, errorCount: 0, errorTypes: [], responseChars: 0, providerError };
      attempts.push(record);
      input.onAttempt?.(record);
      return {
        validation: validation ?? { valid: false, errors: [], warnings: [] },
        attempts,
        lastResponse,
        providerError,
      };
    }
    lastResponse = text;
    validation = validateResponse(text, input.catalog, input.limits);
    const record: AttemptRecord = {
      attempt,
      kind,
      valid: validation.valid,
      errorCount: validation.errors.length,
      errorTypes: [...new Set(validation.errors.map((e) => e.type))],
      responseChars: text.length,
      ...(model ? { model } : {}),
    };
    attempts.push(record);
    input.onAttempt?.(record);
    if (validation.valid || validation.errors.some((e) => TERMINAL.has(e.type))) break;
    if (attempt === maxRepairs) break;
    messages = buildRepairMessages({
      base: input.base,
      previousResponse: text,
      errors: validation.errors,
      attempt: attempt + 1,
      maxAttempts: maxRepairs,
      catalogContext: repairCatalogContext(validation.errors, validation.draft?.graph.nodes.map((n) => n.type) ?? [], input.catalog, input.relevant),
    });
  }
  return { validation: validation as ValidationResult, attempts, lastResponse };
}
