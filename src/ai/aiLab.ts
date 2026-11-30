/**
 * The only app module that imports the AI Lab (isolated sibling folder,
 * imported from source like the Node Lab in src/engine/lab.ts).
 */
export {
  generateGraph,
  buildCatalog,
  createMockProvider,
  createOllamaProvider,
  createOpenAICompatibleProvider,
  ProviderError,
  MAX_PROMPT_LENGTH,
  EXAMPLES,
} from '../../ai-lab/src/index.ts';
export type { AIProvider, GenerateGraphResult, GraphEnvelope, GraphOutput, NodeCatalog, ValidationError, AttemptRecord } from '../../ai-lab/src/index.ts';
