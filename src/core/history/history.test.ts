import { describe, expect, it } from 'vitest';
import { DocumentHistory } from './history';
import { createEmptyProject } from '../document/factory';

describe('DocumentHistory', () => {
  it('starts with nothing to undo or redo', () => {
    const history = new DocumentHistory();
    const state = history.state();
    expect(state).toEqual({ canUndo: false, canRedo: false });
  });

  it('undoes and redoes document snapshots', () => {
    const history = new DocumentHistory();
    const before = createEmptyProject('Before');
    const after = createEmptyProject('After');

    history.push(before);
    const undone = history.undo(after);
    expect(undone).toEqual(before);
    expect(history.state()).toEqual({ canUndo: false, canRedo: true });

    const redone = history.redo(before);
    expect(redone).toEqual(after);
    expect(history.state()).toEqual({ canUndo: true, canRedo: false });
  });

  it('returns null when there is nothing to undo or redo', () => {
    const history = new DocumentHistory();
    const doc = createEmptyProject('Doc');
    expect(history.undo(doc)).toBeNull();
    expect(history.redo(doc)).toBeNull();
  });

  it('clears the redo stack on a new push', () => {
    const history = new DocumentHistory();
    const a = createEmptyProject('A');
    const b = createEmptyProject('B');
    history.push(a);
    history.undo(b); // redo stack: [b]
    history.push(b); // new edit clears redo
    expect(history.state().canRedo).toBe(false);
    expect(history.state().canUndo).toBe(true);
  });

  it('respects the history limit', () => {
    const history = new DocumentHistory(3);
    for (let i = 0; i < 5; i += 1) {
      history.push(createEmptyProject(`Doc ${i}`));
    }
    // Only the last 3 snapshots are retained.
    const doc = createEmptyProject('Current');
    history.undo(doc);
    history.undo(doc);
    history.undo(doc);
    expect(history.undo(doc)).toBeNull();
  });

  it('reset clears both stacks', () => {
    const history = new DocumentHistory();
    history.push(createEmptyProject('A'));
    history.reset(createEmptyProject('B'));
    expect(history.state()).toEqual({ canUndo: false, canRedo: false });
  });

  it('rebase rewrites every snapshot without adding entries', () => {
    const history = new DocumentHistory();
    history.push(createEmptyProject('A'));
    history.push(createEmptyProject('B'));
    history.undo(createEmptyProject('C')); // past: [A], future: [C]
    history.rebase((doc) => ({ ...doc, meta: { ...doc.meta, name: `${doc.meta.name}!` } }));
    expect(history.state()).toEqual({ canUndo: true, canRedo: true });
    const current = createEmptyProject('Now');
    expect(history.undo(current)?.meta.name).toBe('A!');
    expect(history.redo(current)?.meta.name).toBe('Now');
    expect(history.redo(current)?.meta.name).toBe('C!');
  });

  it('compact drops steps equal to their neighbour', () => {
    const history = new DocumentHistory();
    const a = createEmptyProject('A');
    const same = { ...a };
    const b = createEmptyProject('B');
    history.push(a);
    history.push(b);
    history.push(same); // equal to current below
    const current = { ...a };
    const key = (d: typeof a) => d.meta.name;
    history.compact(key, current);
    expect(history.undo(current)?.meta.name).toBe('B');
    expect(history.undo(current)?.meta.name).toBe('A');
    expect(history.undo(current)).toBeNull();
  });
});
