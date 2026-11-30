import { describe, expect, it } from 'vitest';
import { describePersistenceError, PersistenceError, toPersistenceError } from './errors';

describe('toPersistenceError', () => {
  it('passes PersistenceErrors through unchanged', () => {
    const error = new PersistenceError('forbidden', 'nope');
    expect(toPersistenceError(error)).toBe(error);
  });

  it('parses the Rust { kind, message } payload into a friendly message', () => {
    const error = toPersistenceError({ kind: 'permission_denied', message: 'Access is denied. (os error 5)' }, 'C:\\x.json');
    expect(error.kind).toBe('permission_denied');
    expect(error.message).toBe(
      'NODEWEB does not have permission to access this location (C:\\x.json). Choose a different folder. Access is denied. (os error 5)',
    );
  });

  it('treats unknown kinds, Errors and strings as io errors', () => {
    expect(toPersistenceError({ kind: 'weird', message: 'x' }).kind).toBe('io');
    expect(toPersistenceError(new Error('boom')).message).toBe('boom');
    expect(toPersistenceError('plain failure').message).toBe('plain failure');
    expect(toPersistenceError(undefined).message).toMatch(/could not be read or written/);
  });
});

describe('describePersistenceError', () => {
  it('has a message for every kind', () => {
    for (const kind of [
      'not_found',
      'permission_denied',
      'invalid_path',
      'forbidden',
      'invalid_document',
      'too_large',
      'storage_unavailable',
      'io',
    ] as const) {
      expect(describePersistenceError(kind).length).toBeGreaterThan(10);
    }
  });
});
