/**
 * NODEWEB AI Lab — public API (isolated prototype; not integrated into NODEWEB).
 *
 *   import { generateGraph } from './index.ts';
 *   const { graph, validation, explanation, warnings } = await generateGraph({ prompt, catalog, currentGraph });
 */

// Integration contract
export { generateGraph, getDefaultCatalog } from './generator/generate.ts';
export type { GenerateGraphInput, GenerateGraphResult } from './generator/generate.ts';

// Pipeline stages (usable on their own)
export { analyzePrompt, sanitizePrompt, MAX_PROMPT_LENGTH } from './analyzer/analyze.ts';
export type { Concept, Intent, UnsupportedFeature } from './analyzer/analyze.ts';
export { buildCatalog, describeNode, conversionRules, portTypeText } from './catalog/catalog.ts';
export type { CatalogEntry, CatalogParam, CatalogPort, CatalogPortType, NodeCatalog } from './catalog/catalog.ts';
export { selectRelevantNodes, CONCEPT_NODES, DEFAULT_MAX_RELEVANT } from './catalog/retrieval.ts';
export type { RelevantNode } from './catalog/retrieval.ts';
export { renderCatalog, renderEntry, renderConnectionRules } from './catalog/context.ts';
export { planGraph, rankRecipes, RECIPE_IDS } from './planner/plan.ts';
export type { GraphPlan } from './planner/plan.ts';
export { buildGenerationMessages, buildRepairMessages, systemPrompt } from './prompts/build.ts';
export { validateResponse, validateGraph, formatErrors } from './validation/validate.ts';
export type { ValidationError, ValidationErrorType, ValidationResult } from './validation/validate.ts';
export { generateWithRepair } from './repair/repair.ts';
export type { AttemptRecord } from './repair/repair.ts';
export {
  GRAPH_VERSION,
  SUPPORTED_VERSIONS,
  ENVELOPE_FORMAT,
  extractJson,
  draftToGraph,
  createEnvelope,
  serializeEnvelope,
  graphToDraftJson,
} from './serialization/format.ts';
export type { Draft, DraftEdge, DraftNode, GraphEnvelope, GraphOutput } from './serialization/format.ts';
export { DEFAULT_LIMITS, MAX_REPAIR_ATTEMPTS, resolveLimits, scanUnsafe } from './security/limits.ts';
export type { Limits } from './security/limits.ts';

// Providers
export * from './providers/index.ts';

// Examples
export { EXAMPLES, UNSUPPORTED_EXAMPLES } from './examples/index.ts';
export type { Example } from './examples/index.ts';
