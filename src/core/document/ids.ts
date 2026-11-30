/**
 * Id helpers for the document model. Ids are generated client-side and are
 * unique per document (uuid v4-style, no external dependency).
 */

const RANDOM_SOURCE = (globalThis.crypto as Crypto | undefined) ?? undefined;

/** Generate a new unique id. */
export function createId(prefix = 'id'): string {
  if (RANDOM_SOURCE?.randomUUID) {
    return `${prefix}_${RANDOM_SOURCE.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  const time = Date.now().toString(36);
  return `${prefix}_${time}${rand}`;
}
