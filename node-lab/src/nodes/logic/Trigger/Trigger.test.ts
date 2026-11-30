import { describe, expect, it } from 'vitest';
import { TriggerNode } from './Trigger.node.ts';
import { runNode } from '../../../../tests/helpers.ts';

function run(edge: string, conditions: boolean[]): boolean[] {
  const state = { prev: undefined as boolean | undefined };
  return conditions.map((condition) => runNode(TriggerNode, { params: { edge }, inputs: { condition }, state }).outputs.fired as boolean);
}

describe('Trigger', () => {
  it('rising: fires once when the condition becomes true', () => {
    expect(run('rising', [false, true, true, false, true])).toEqual([false, true, false, false, true]);
  });
  it('falling: fires when the condition becomes false', () => {
    expect(run('falling', [true, false, false, true, false])).toEqual([false, true, false, false, true]);
  });
  it('both: fires on every change', () => {
    expect(run('both', [false, true, false, false])).toEqual([false, true, true, false]);
  });
  it('never fires on the first evaluation', () => {
    expect(run('rising', [true])).toEqual([false]);
    expect(run('falling', [false])).toEqual([false]);
  });
  it('reports the current condition on Active', () => {
    expect(runNode(TriggerNode, { inputs: { condition: true } }).outputs.active).toBe(true);
  });
});
