import { describe, expect, it } from 'vitest';
import { generateGraph } from '../src/generator/generate.ts';
import { REPAIR_HEADING } from '../src/prompts/markers.ts';
import { MOCK_FAULTS, createMockProvider } from '../src/providers/mock.ts';
import type { MockFault } from '../src/providers/mock.ts';
import type { AIProvider } from '../src/providers/types.ts';
import { catalog, validDraft } from './helpers.ts';

const PROMPT = 'Rotate the logo one full turn as the page scrolls, smoothly.';

/** The error type each mock fault must produce on the first attempt. */
const EXPECTED: Record<MockFault, string> = {
  'unknown-node': 'UNKNOWN_NODE_TYPE',
  'wrong-port': 'UNKNOWN_PORT',
  'type-mismatch': 'TYPE_MISMATCH',
  'missing-required': 'MISSING_REQUIRED_INPUT',
  'duplicate-id': 'DUPLICATE_NODE_ID',
  cycle: 'CYCLE',
  'bad-param': 'UNKNOWN_PARAM',
  'extra-node': 'UNUSED_NODE',
  'malformed-json': 'MALFORMED_JSON',
  prose: 'MALFORMED_JSON',
  'script-injection': 'UNSAFE_CONTENT',
  'too-many-nodes': 'LIMIT_EXCEEDED',
  'no-outputs': 'NO_OUTPUT',
};

describe('repair loop', () => {
  for (const fault of MOCK_FAULTS) {
    it(`detects and repairs: ${fault}`, async () => {
      const provider = createMockProvider({ faults: [fault] });
      const r = await generateGraph({ prompt: PROMPT, catalog, provider });
      expect(r.details.attempts[0]?.valid).toBe(false);
      expect(r.details.attempts[0]?.errorTypes).toContain(EXPECTED[fault]);
      expect(r.validation.valid).toBe(true);
      expect(r.graph).not.toBeNull();
      expect(r.details.repaired).toBe(true);
      expect(r.details.attempts).toHaveLength(2);
      // the repair request carried the validation feedback
      const repairMsg = provider.requests[1]?.messages.at(-1)?.content ?? '';
      expect(repairMsg).toContain(REPAIR_HEADING);
      expect(repairMsg).toContain(`[${EXPECTED[fault]}]`);
    });
  }

  it('repair messages include the previous answer and catalog definitions', async () => {
    const provider = createMockProvider({ faults: ['wrong-port'] });
    await generateGraph({ prompt: PROMPT, catalog, provider });
    const msgs = provider.requests[1]?.messages ?? [];
    expect(msgs.at(-2)?.role).toBe('assistant');
    expect(msgs.at(-1)?.content).toMatch(/- logic\.mapRange — "Map Range"/);
    expect(msgs.at(-1)?.content).toMatch(/repair attempt 1 of 3/);
  });

  it('fails after exactly 3 repairs when the provider keeps answering wrong', async () => {
    const provider = createMockProvider({ faults: ['wrong-port'], stubborn: true });
    const r = await generateGraph({ prompt: PROMPT, catalog, provider });
    expect(provider.requests).toHaveLength(4);
    expect(r.details.attempts.map((a) => a.kind)).toEqual(['generate', 'repair', 'repair', 'repair']);
    expect(r.graph).toBeNull();
    expect(r.validation.valid).toBe(false);
    expect(r.validation.errors.some((e) => e.type === 'UNKNOWN_PORT')).toBe(true);
    expect(r.explanation).toMatch(/No valid graph after 4 attempts \(3 repairs\)/);
  });

  it('caps repairs at 3 even when more are requested, and allows 0', async () => {
    const many = createMockProvider({ faults: ['prose'], stubborn: true });
    await generateGraph({ prompt: PROMPT, catalog, provider: many, limits: { maxRepairAttempts: 10 } });
    expect(many.requests).toHaveLength(4);
    const none = createMockProvider({ faults: ['prose'], stubborn: true });
    const r = await generateGraph({ prompt: PROMPT, catalog, provider: none, limits: { maxRepairAttempts: 0 } });
    expect(none.requests).toHaveLength(1);
    expect(r.graph).toBeNull();
  });

  it('a fault in two consecutive answers takes two repairs', async () => {
    const provider = createMockProvider({ faults: ['cycle'], faultyResponses: 2 });
    const r = await generateGraph({ prompt: PROMPT, catalog, provider });
    expect(r.details.attempts.map((a) => a.valid)).toEqual([false, false, true]);
    expect(r.graph).not.toBeNull();
  });

  it('scripted provider: malformed → fixed JSON is accepted', async () => {
    const provider = createMockProvider({ script: ['{"version":1,', JSON.stringify(validDraft())] });
    const r = await generateGraph({ prompt: 'Fade in on scroll', catalog, provider });
    expect(r.details.attempts.map((a) => a.errorTypes)).toEqual([['MALFORMED_JSON'], []]);
    expect(r.graph?.graph.nodes).toHaveLength(3);
  });

  it('does not repair an "unsupported" answer', async () => {
    const provider = createMockProvider({ script: [JSON.stringify({ version: 1, unsupported: true, explanation: 'No such node.' })] });
    const r = await generateGraph({ prompt: 'Fade in on scroll', catalog, provider });
    expect(provider.requests).toHaveLength(1);
    expect(r.graph).toBeNull();
    expect(r.explanation).toBe('No such node.');
  });

  it('stops on provider errors without retrying forever', async () => {
    let calls = 0;
    const failing: AIProvider = {
      id: 'failing',
      label: 'Failing',
      complete: async () => {
        calls++;
        throw new Error('network down');
      },
    };
    const r = await generateGraph({ prompt: PROMPT, catalog, provider: failing });
    expect(calls).toBe(1);
    expect(r.graph).toBeNull();
    expect(r.details.providerError).toMatch(/network down/);
    expect(r.explanation).toMatch(/provider failed/);
  });

  it('a provider error during repair returns the last validation errors', async () => {
    let calls = 0;
    const flaky: AIProvider = {
      id: 'flaky',
      label: 'Flaky',
      complete: async () => {
        calls++;
        if (calls === 1) return { text: 'nope', model: 'x' };
        throw new Error('timeout');
      },
    };
    const r = await generateGraph({ prompt: PROMPT, catalog, provider: flaky });
    expect(r.graph).toBeNull();
    expect(r.validation.errors[0]?.type).toBe('MALFORMED_JSON');
  });
});
