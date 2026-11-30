import { describe, expect, it } from 'vitest';
import { NotNode } from './Not.node.ts';
import { runNode } from '../../../../tests/helpers.ts';

describe('NOT', () => {
  it('inverts', () => {
    expect(runNode(NotNode, { inputs: { value: true } }).outputs.result).toBe(false);
    expect(runNode(NotNode, { inputs: { value: false } }).outputs.result).toBe(true);
  });
  it('unconnected input defaults to false → true', () => expect(runNode(NotNode).outputs.result).toBe(true));
  it('an invalid inline value falls back to false with a warning', () => {
    const r = runNode(NotNode, { params: { value: 'yes' } });
    expect(r.outputs.result).toBe(true);
    expect(r.paramDiagnostics[0]?.code).toBe('INVALID_INLINE_VALUE');
  });
});
