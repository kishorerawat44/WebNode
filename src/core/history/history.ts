/**
 * Undo/redo history — bounded snapshot history over the document.
 *
 * Snapshots are full immutable document copies (one per edit). That is
 * simple and correct at Phase 3 document sizes; transactional/patch-based
 * history for large scenes is a recorded future decision (TD-015).
 *
 * One history for the whole app (§8 interaction patterns: "Undo/redo
 * everywhere — all edits, one history"). Snapshots are taken of the
 * document model only; session state (selection, panel layout) is never
 * part of history.
 */
import type { ProjectDocument } from '../document/types';

const DEFAULT_LIMIT = 100;

export interface HistoryState {
  canUndo: boolean;
  canRedo: boolean;
}

export class DocumentHistory {
  private past: ProjectDocument[] = [];
  private future: ProjectDocument[] = [];
  private limit: number;

  constructor(limit = DEFAULT_LIMIT) {
    this.limit = limit;
  }

  /** Clear all history (used when a new document is loaded). */
  reset(document: ProjectDocument): void {
    this.past = [];
    this.future = [];
    void document;
  }

  /**
   * Push the current document onto the undo stack before a mutation.
   * Call with the document state *before* the change.
   */
  push(document: ProjectDocument): void {
    this.past.push(document);
    if (this.past.length > this.limit) {
      this.past.shift();
    }
    this.future = [];
  }

  /** Undo: returns the previous document, or null when nothing to undo. */
  undo(current: ProjectDocument): ProjectDocument | null {
    const previous = this.past.pop();
    if (!previous) return null;
    this.future.push(current);
    return previous;
  }

  /** Redo: returns the next document, or null when nothing to redo. */
  redo(current: ProjectDocument): ProjectDocument | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(current);
    return next;
  }

  /**
   * Apply a non-undoable change to every stored snapshot (past and future).
   * Used for changes that are not edits — e.g. Save As renaming the project
   * to its new file identity — so undo/redo never resurrects the old name
   * and no history entry is created.
   */
  rebase(transform: (document: ProjectDocument) => ProjectDocument): void {
    this.past = this.past.map(transform);
    this.future = this.future.map(transform);
  }

  /**
   * Drop steps that would change nothing: a snapshot whose content key
   * equals the state it would restore next to. Called after `rebase`, which
   * can make a step a no-op (e.g. an edit that only changed the name).
   */
  compact(key: (document: ProjectDocument) => string, current: ProjectDocument): void {
    const dedupe = (stack: ProjectDocument[]) => {
      // stack[last] is adjacent to `current`; walk outward.
      const kept: ProjectDocument[] = [];
      let neighbour = key(current);
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        const k = key(stack[i]);
        if (k !== neighbour) {
          kept.push(stack[i]);
          neighbour = k;
        }
      }
      return kept.reverse();
    };
    this.past = dedupe(this.past);
    this.future = dedupe(this.future);
  }

  state(): HistoryState {
    return { canUndo: this.past.length > 0, canRedo: this.future.length > 0 };
  }
}
