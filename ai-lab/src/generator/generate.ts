/**
 * The AI Lab integration contract:
 *
 *   generateGraph({ prompt, catalog, currentGraph }) → { graph, validation, explanation, warnings }
 *
 * Pipeline: Prompt Analyzer → Catalog Retrieval → Graph Planning → AI Generator
 *           → JSON Parser → Validator → Repair (≤ 3) → Final Graph.
 *
 * `graph` is non-null ONLY when validation passed. On failure the caller gets
 * `graph: null`, the structured errors and a readable explanation.
 */
import { MAX_PROMPT_LENGTH, analyzePrompt } from '../analyzer/analyze.ts';
import type { Intent } from '../analyzer/analyze.ts';
import { buildCatalog } from '../catalog/catalog.ts';
import type { NodeCatalog } from '../catalog/catalog.ts';
import { createNodeLibrary } from '../catalog/nodeLab.ts';
import type { Graph } from '../catalog/nodeLab.ts';
import { selectRelevantNodes } from '../catalog/retrieval.ts';
import { planGraph } from '../planner/plan.ts';
import type { GraphPlan } from '../planner/plan.ts';
import { buildGenerationMessages } from '../prompts/build.ts';
import { createProviderFromEnv } from '../providers/index.ts';
import type { AIProvider } from '../providers/types.ts';
import { generateWithRepair } from '../repair/repair.ts';
import type { AttemptRecord } from '../repair/repair.ts';
import { resolveLimits } from '../security/limits.ts';
import type { Limits } from '../security/limits.ts';
import { createEnvelope } from '../serialization/format.ts';
import type { GraphEnvelope } from '../serialization/format.ts';
import { formatErrors, validateGraph } from '../validation/validate.ts';
import type { ValidationResult } from '../validation/validate.ts';

export interface GenerateGraphInput {
  readonly prompt: string;
  /** The node catalog; defaults to the full Node Lab library. */
  readonly catalog?: NodeCatalog;
  /** The graph being edited (context only — the result is a full replacement). */
  readonly currentGraph?: Graph;
  /** Defaults to `createProviderFromEnv()` (AI_PROVIDER, default mock). */
  readonly provider?: AIProvider;
  readonly limits?: Partial<Limits>;
  /** Max catalog entries sent to the provider (relevant-node selection). */
  readonly maxCatalogNodes?: number;
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly signal?: AbortSignal;
  /** Progress callback (demo UI / CLI). */
  readonly onAttempt?: (record: AttemptRecord) => void;
}

export interface GenerateGraphResult {
  /** Valid graph envelope, or null. Never an invalid graph. */
  readonly graph: GraphEnvelope | null;
  readonly validation: ValidationResult;
  readonly explanation: string;
  readonly warnings: readonly string[];
  /** Diagnostics for tools and the demo UI. */
  readonly details: {
    readonly provider: string;
    readonly intent: Intent;
    readonly plan: { readonly recipe: string; readonly title: string } | null;
    readonly relevantNodes: readonly string[];
    readonly attempts: readonly AttemptRecord[];
    readonly repaired: boolean;
    readonly providerError?: string;
  };
}

let defaultCatalog: NodeCatalog | undefined;
/** The full Node Lab catalog (built once). */
export function getDefaultCatalog(): NodeCatalog {
  defaultCatalog ??= buildCatalog(createNodeLibrary());
  return defaultCatalog;
}

function fail(
  message: string,
  type: 'INVALID_SCHEMA' | 'UNSUPPORTED_REQUEST' | 'LIMIT_EXCEEDED',
  base: Omit<GenerateGraphResult, 'graph' | 'validation' | 'explanation'>,
): GenerateGraphResult {
  return { graph: null, validation: { valid: false, errors: [{ type, message }], warnings: [] }, explanation: message, ...base };
}

export async function generateGraph(input: GenerateGraphInput): Promise<GenerateGraphResult> {
  const catalog = input.catalog ?? getDefaultCatalog();
  const limits = resolveLimits(input.limits);
  const provider = input.provider ?? createProviderFromEnv();
  const warnings: string[] = [];

  if (typeof input.prompt !== 'string') throw new TypeError('prompt must be a string');
  if (input.prompt.length > MAX_PROMPT_LENGTH) warnings.push(`The prompt was cut to ${MAX_PROMPT_LENGTH} characters.`);
  const intent = analyzePrompt(input.prompt);

  // 1. Retrieval + planning
  const plan: GraphPlan | null = intent.prompt ? planGraph(intent, catalog.registry) : null;
  const relevant = selectRelevantNodes(intent, catalog, {
    plannedTypes: plan?.graph.nodes.map((n) => n.type) ?? [],
    ...(input.maxCatalogNodes ? { max: input.maxCatalogNodes } : {}),
  }).map((r) => r.entry);
  for (const u of intent.unsupported) warnings.push(`“${u.term}”: ${u.feature} is not available in the node catalog — ${u.reason}`);

  const baseDetails = {
    provider: provider.label,
    intent,
    plan: plan ? { recipe: plan.recipe, title: plan.title } : null,
    relevantNodes: relevant.map((e) => e.id),
    attempts: [] as AttemptRecord[],
    repaired: false,
  };
  if (!intent.prompt) return fail('The prompt is empty. Describe the interaction you want, e.g. "make the object follow the mouse".', 'INVALID_SCHEMA', { warnings, details: baseDetails });

  // 2. Current graph is context only; drop it (with a warning) when it is not a valid graph.
  let currentGraph = input.currentGraph;
  if (currentGraph) {
    const check = validateGraph(currentGraph, [], catalog, { ...limits, maxNodes: Math.max(limits.maxNodes, currentGraph.nodes?.length ?? 0) });
    const blocking = check.errors.filter((e) => e.type !== 'NO_OUTPUT' && e.type !== 'DEAD_END' && e.type !== 'UNUSED_NODE');
    if (blocking.length) {
      warnings.push(`The current graph has ${blocking.length} problem(s) and was not used as context: ${blocking[0]?.message ?? ''}`);
      currentGraph = undefined;
    }
  }

  // 3. AI generation + validation + bounded repair
  const base = buildGenerationMessages({ intent, relevant, plan, limits, ...(currentGraph ? { currentGraph } : {}) });
  const loop = await generateWithRepair({
    provider,
    catalog,
    base,
    relevant,
    limits,
    temperature: input.temperature ?? 0.2,
    maxTokens: input.maxTokens ?? 2_000,
    ...(input.signal ? { signal: input.signal } : {}),
    ...(input.onAttempt ? { onAttempt: input.onAttempt } : {}),
  });
  const details = { ...baseDetails, attempts: loop.attempts, repaired: loop.attempts.length > 1 && loop.validation.valid, ...(loop.providerError ? { providerError: loop.providerError } : {}) };
  warnings.push(...loop.validation.warnings);

  if (loop.providerError) {
    return {
      graph: null,
      validation: loop.validation.errors.length ? { ...loop.validation, valid: false } : { valid: false, errors: [], warnings: [] },
      explanation: `The AI provider failed: ${loop.providerError}`,
      warnings,
      details,
    };
  }
  const v = loop.validation;
  if (v.unsupported) {
    return { graph: null, validation: v, explanation: v.unsupported.explanation || 'The request cannot be built with the available nodes.', warnings, details };
  }
  if (!v.valid || !v.graph || !v.draft) {
    const tries = loop.attempts.length;
    return {
      graph: null,
      validation: { ...v, valid: false },
      explanation: `No valid graph after ${tries} attempt${tries === 1 ? '' : 's'} (${tries - 1} repair${tries === 2 ? '' : 's'}). Remaining errors:\n${formatErrors(v.errors)}`,
      warnings,
      details,
    };
  }

  const graph = createEnvelope(v.graph, v.draft.outputs, {
    title: plan?.title ?? 'Generated graph',
    prompt: intent.prompt,
    provider: provider.label,
    recipe: plan?.recipe ?? null,
  });
  const explanation = v.draft.explanation.trim() || plan?.title || 'Graph generated.';
  return { graph, validation: v, explanation, warnings, details };
}
