/**
 * Shared param specs and helpers for NODEWEB app nodes. App nodes use the
 * Node Lab `defineNode` contract unchanged; a param with id `object`
 * (text) holds a scene object id and gets an object picker in the editor.
 */
import type { ParamValues, TextParamSpec, Values } from '../lab';
import type { Overrides } from '../../runtime/properties';

export const OBJECT_PARAM: TextParamSpec = {
  id: 'object',
  label: 'Object',
  control: 'text',
  default: '',
  maxLength: 200,
  description: 'The scene object this node reads or drives.',
};

/** App-level behaviour of a sink node: write its inputs into the overrides. */
export type SinkApply = (inputs: Values, params: ParamValues, out: Overrides) => void;
