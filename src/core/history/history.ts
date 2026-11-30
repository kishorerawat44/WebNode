/**
 * Undo/redo history — bounded snapshot history over the document.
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

  state(): HistoryState {
    return { canUndo: this.past.length > 0, canRedo: this.future.length > 0 };
  }
}
