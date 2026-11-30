/**
 * NODEWEB Node Lab — core types.
 *
 * Implements the node definition contract proposed in `docs/NODE_SYSTEM.md`
 * §11.3 (PROPOSED, NOT APPROVED). Everything here is plain data plus pure
 * functions: no React, no DOM, no NODEWEB application imports.
 */

/** Port types used by the implemented catalog (NODE_SYSTEM §5 + §11.4 `bool`). */
export type PortType = 'float' | 'bool' | 'vec2' | 'vec3' | 'vec4' | 'trigger';

export const PORT_TYPES: readonly PortType[] = ['float', 'bool', 'vec2', 'vec3', 'vec4', 'trigger'];

/**
 * Runtime value carried by a port.
 * - float → number
 * - bool → boolean
 * - trigger → boolean (true only during the frame in which it fires)
 * - vecN → readonly number[] of length N (colours are linear RGBA vec4)
 */
export type Value = number | boolean | readonly number[];
export type Values = Readonly<Record<string, Value>>;

/** A serializable parameter value. */
export type ParamValue = number | boolean | string | readonly number[];
export type ParamValues = Readonly<Record<string, ParamValue>>;

/** Stored category ids (G1: the stored id for 3D is `d3`). */
export type Category = 'input' | 'd3' | 'animation' | 'effects' | 'logic' | 'output';
export const CATEGORIES: readonly Category[] = ['input', 'd3', 'animation', 'effects', 'logic', 'output'];

/** Evaluation kinds (NODE_SYSTEM §11.5). */
export type NodeKind = 'source' | 'value' | 'frame' | 'event' | 'sink';
export const NODE_KINDS: readonly NodeKind[] = ['source', 'value', 'frame', 'event', 'sink'];

/* ------------------------------------------------------------------ */
/* Ports                                                               */
/* ------------------------------------------------------------------ */

/** A port whose type is chosen by a `select` param (Blend, Switch, Split …). */
export interface ParamTypedPort {
  readonly param: string;
  readonly map: Readonly<Record<string, PortType>>;
}
export type PortTypeSpec = PortType | ParamTypedPort;

/** Show a port only while a param has one of the listed values. */
export interface VisibleWhen {
  readonly param: string;
  readonly in: readonly (string | number | boolean)[];
}

export interface InputPortSpec {
  readonly id: string;
  readonly label: string;
  readonly type: PortTypeSpec;
  /** Required inputs must be connected; the node is inactive otherwise. */
  readonly required?: boolean;
  /**
   * Inline value used while the input is unconnected (optional inputs only).
   * A number default is broadcast to vector types. Stored in `params[id]`.
   */
  readonly default?: Value;
  /** Accept a `float` connection broadcast to this vector input (§5). */
  readonly acceptsBroadcast?: boolean;
  readonly visibleWhen?: VisibleWhen;
  readonly description?: string;
}

export interface OutputPortSpec {
  readonly id: string;
  readonly label: string;
  readonly type: PortTypeSpec;
  readonly visibleWhen?: VisibleWhen;
  readonly description?: string;
}

/* ------------------------------------------------------------------ */
/* Params                                                              */
/* ------------------------------------------------------------------ */

interface ParamBase {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  /** Shown under "Advanced" in a future Inspector. */
  readonly advanced?: boolean;
}

export interface NumberParamSpec extends ParamBase {
  readonly control: 'number' | 'slider';
  readonly default: number;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly integer?: boolean;
}

export interface ToggleParamSpec extends ParamBase {
  readonly control: 'toggle';
  readonly default: boolean;
}

export interface SelectOption {
  readonly value: string | number;
  readonly label: string;
}

export interface SelectParamSpec extends ParamBase {
  readonly control: 'select';
  readonly default: string | number;
  readonly options: readonly SelectOption[];
}

export interface ColorParamSpec extends ParamBase {
  readonly control: 'color';
  /** sRGB hex: `#rrggbb` or `#rrggbbaa`. */
  readonly default: string;
}

export interface TextParamSpec extends ParamBase {
  readonly control: 'text';
  readonly default: string;
  /** Regular expression source the value must fully match. */
  readonly pattern?: string;
  readonly maxLength?: number;
}

export type ParamSpec =
  | NumberParamSpec
  | ToggleParamSpec
  | SelectParamSpec
  | ColorParamSpec
  | TextParamSpec;

/* ------------------------------------------------------------------ */
/* Diagnostics                                                         */
/* ------------------------------------------------------------------ */

export type Severity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  readonly severity: Severity;
  /** Stable machine-readable code, e.g. `TYPE_MISMATCH`. */
  readonly code: string;
  /** Readable message for users. */
  readonly message: string;
  readonly nodeId?: string;
  readonly edgeId?: string;
  readonly portId?: string;
  readonly paramId?: string;
}

/** Diagnostic produced by a node evaluator (the node id is added by the engine). */
export type NodeDiagnostic = Omit<Diagnostic, 'nodeId' | 'edgeId'>;

/* ------------------------------------------------------------------ */
/* Input snapshot (fed by the input-capture adapter, read by input nodes) */
/* ------------------------------------------------------------------ */

export type PointerButton = 'primary' | 'secondary' | 'middle';

export interface InputSnapshot {
  readonly pointer: {
    /** CSS px relative to the preview surface's top-left corner. */
    readonly x: number;
    readonly y: number;
    readonly inside: boolean;
    readonly down: Readonly<Record<PointerButton, boolean>>;
  };
  /** Buttons that completed a click (down + up on the surface) this frame. */
  readonly clicks: readonly PointerButton[];
  readonly surface: { readonly width: number; readonly height: number; readonly pixelRatio: number };
  readonly scroll: { readonly top: number; readonly scrollHeight: number; readonly clientHeight: number };
  readonly keys: {
    /** KeyboardEvent.code values currently held. */
    readonly down: readonly string[];
    readonly pressed: readonly string[];
    readonly released: readonly string[];
  };
}

/* ------------------------------------------------------------------ */
/* Node definition                                                     */
/* ------------------------------------------------------------------ */

export interface EvalContext {
  /** Engine clock in seconds since the runtime started. */
  readonly time: number;
  /** Sanitized seconds since the previous step (finite, ≥ 0). */
  readonly delta: number;
  readonly frame: number;
  readonly input: InputSnapshot;
}

export interface EvalResult {
  readonly outputs: Values;
  readonly diagnostics?: readonly NodeDiagnostic[];
  /** Frame nodes: true when no further evaluation is needed until inputs change. */
  readonly settled?: boolean;
}

export interface NodeDocs {
  readonly whenToUse: string;
  readonly example: string;
  readonly performance?: string;
  readonly troubleshooting?: readonly string[];
  readonly compatibleWith?: readonly string[];
}

export interface NodeDefinition<S = undefined> {
  /** Catalog type id stored in `GraphNode.type`, e.g. `logic.mapRange`. */
  readonly type: string;
  /** Bumped on breaking param/port changes; `migrate` must cover older versions. */
  readonly typeVersion: number;
  readonly category: Category;
  readonly kind: NodeKind;
  readonly label: string;
  readonly description: string;
  /** lucide-react icon name used by the future palette. */
  readonly icon: string;
  readonly keywords?: readonly string[];
  readonly inputs: readonly InputPortSpec[];
  readonly outputs: readonly OutputPortSpec[];
  readonly params: readonly ParamSpec[];
  /** Set when the spec was decided in the Node Lab (not in NODE_SYSTEM §11). */
  readonly provisional?: string;
  readonly docs: NodeDocs;
  createState?(): S;
  /** Pure: may only read its arguments and mutate its own `state`. Never throws. */
  evaluate(ctx: EvalContext, inputs: Values, params: ParamValues, state: S): EvalResult;
  migrate?(fromVersion: number, params: Readonly<Record<string, unknown>>): Record<string, unknown>;
}

/** A definition with its state type erased, as stored in a registry. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyNodeDefinition = NodeDefinition<any>;

/** Identity helper that keeps the state type inferred. */
export function defineNode<S = undefined>(def: NodeDefinition<S>): NodeDefinition<S> {
  return def;
}
