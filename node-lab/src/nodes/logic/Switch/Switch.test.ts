import { describe, expect, it } from 'vitest';
import { SwitchNode } from './Switch.node.ts';
import { codes, graphOf, library, runNode } from '../../../../tests/helpers.ts';
import { compileGraph } from '../../../core/compile.ts';

describe('Switch', () => {
  it('selects If true / If false (defaults 1 / 0)', () => {
    expect(runNode(SwitchNode, { inputs: { condition: true } }).outputs.result).toBe(1);
    expect(runNode(SwitchNode, { inputs: { condition: false } }).outputs.result).toBe(0);
  });
  it('works for booleans, vectors and colours', () => {
    expect(runNode(SwitchNode, { params: { valueType: 'bool' }, inputs: { condition: true } }).outputs.result).toBe(true);
    expect(runNode(SwitchNode, { params: { valueType: 'bool' }, inputs: { condition: false } }).outputs.result).toBe(false);
    const v = runNode(SwitchNode, { params: { valueType: 'vec3' }, inputs: { condition: false, ifTrue: [1, 2, 3], ifFalse: [4, 5, 6] } });
    expect(v.outputs.result).toEqual([4, 5, 6]);
    expect(runNode(SwitchNode, { params: { valueType: 'vec4' }, inputs: { condition: true } }).outputs.result).toEqual([1, 1, 1, 1]);
  });
  it('requires a condition', () => {
    expect(codes(compileGraph(graphOf([['s', 'logic.switch']]), library).diagnostics)).toEqual(['REQUIRED_INPUT']);
  });
  it('rejects a number as condition (use Compare)', () => {
    const c = compileGraph(graphOf([['n', 'logic.number'], ['s', 'logic.switch']], ['n.value -> s.condition']), library);
    expect(c.diagnostics.find((d) => d.code === 'TYPE_MISMATCH')?.message).toMatch(/Use Compare/);
  });
});
