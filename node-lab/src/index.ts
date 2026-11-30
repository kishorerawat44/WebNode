/**
 * NODEWEB Node Lab — public API.
 *
 * Import from here instead of deep paths:
 *
 *   import { createNodeLibrary, createRuntime, createNode, connect } from './index.ts';
 */

// Contract and types
export * from './core/types.ts';
export { vectorSize, zeroOf, isValueOfType, defaultForType, convertValue, valuesEqual, sanitizeFinite } from './core/values.ts';
export { canConnect, portTypeLabel, isParamTyped, resolvePortType, isVisible, resolveInputs, resolveOutputs } from './core/ports.ts';
export type { ConnectionCheck, ResolvedPort } from './core/ports.ts';
export { HEX_COLOR, defaultParams, validateParams } from './core/params.ts';
export type { ParamValidation } from './core/params.ts';

// Registry
export { createRegistry, validateDefinition, toMetadata, DuplicateNodeTypeError, InvalidNodeDefinitionError } from './core/registry.ts';
export type { NodeRegistry, NodeMetadata } from './core/registry.ts';

// Graphs: building, serialization, compilation, evaluation
export { createNode, connect, serializeGraph, parseGraph, GraphFormatError } from './core/serialization.ts';
export type { Graph, GraphNode, GraphEdge, ParsedGraph } from './core/serialization.ts';
export { compileGraph, pruneIncompatibleEdges } from './core/compile.ts';
export type { CompiledGraph, CompiledNode, IncomingEdge, RejectionCode } from './core/compile.ts';
export { createRuntime } from './core/runtime.ts';
export type { GraphRuntime, StepOptions, StepReport } from './core/runtime.ts';

// Input
export { createEmptyInput, createInput } from './core/input.ts';
export type { InputOverrides } from './core/input.ts';
export { createInputCapture, isTextEntry } from './runtime/inputCapture.ts';
export type { InputCapture, InputCaptureOptions } from './runtime/inputCapture.ts';

// Nodes
export { NODE_ENTRIES, ALL_NODES, createNodeLibrary } from './nodes/index.ts';
export type { NodeEntry } from './nodes/index.ts';
