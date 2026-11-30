/**
 * The ONLY module that imports the Node Lab. Everything else in the AI Lab
 * goes through these re-exports, so moving to the real NODEWEB registry
 * (Phase 6) means changing this one file.
 *
 * The Node Lab is imported from source (relative path) because it is a
 * sibling folder in the same repository and has no runtime dependencies.
 */
export {
  createNodeLibrary,
  canConnect,
  portTypeLabel,
  resolveInputs,
  resolveOutputs,
  resolvePortType,
  isParamTyped,
  isVisible,
  validateParams,
  defaultParams,
  compileGraph,
  createRuntime,
  createEmptyInput,
  createInput,
  createRegistry,
  ALL_NODES,
  GraphFormatError,
  parseGraph,
  serializeGraph,
  PORT_TYPES,
  CATEGORIES,
} from '../../../node-lab/src/index.ts';
export type {
  AnyNodeDefinition,
  Category,
  Diagnostic,
  Graph,
  GraphEdge,
  GraphNode,
  InputPortSpec,
  NodeKind,
  NodeRegistry,
  OutputPortSpec,
  ParamSpec,
  ParamValue,
  PortType,
  PortTypeSpec,
  Value,
} from '../../../node-lab/src/index.ts';
