/**
 * Drag-to-scrub number fields (labels and the fields themselves) and the
 * Properties scale lock.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { SCRUB_THRESHOLD, scrubValue } from './scrub';
import { useDocumentStore } from '../core/store/documentStore';
import { useEditorStore } from '../core/store/editorStore';
import { createFakeBackend, type FakeBackend } from '../test/fakeBackend';
import { resetStores } from '../test/resetStores';
import { PropertiesPanel } from '../workspaces/properties/PropertiesPanel';
import { addSceneObject, lockedScale } from '../workspaces/viewport/sceneActions';

let backend: FakeBackend;
vi.mock('../core/persistence/backend', () => ({ getBackend: () => backend }));

describe('scrubValue', () => {
  it('moves by step per pixel, Shift ×10, Alt ×0.1, rounds and clamps', () => {
    expect(scrubValue(1, 10, { step: 0.01 })).toBe(1.1);
    expect(scrubValue(1, 10, { step: 0.01 }, { shiftKey: true })).toBe(2);
    expect(scrubValue(1, 10, { step: 0.01 }, { altKey: true })).toBe(1.01);
    expect(scrubValue(5, -40, { step: 0.5, min: 0 })).toBe(0);
    expect(scrubValue(0.5, 100, { step: 0.01, max: 1 })).toBe(1);
    expect(scrubValue(3, 7, { step: 0.3, integer: true })).toBe(5);
  });
});

describe('lockedScale', () => {
  it('keeps proportions and handles a zero axis', () => {
    expect(lockedScale({ x: 1, y: 2, z: 4 }, 'x', 2)).toEqual({ x: 2, y: 4, z: 8 });
    expect(lockedScale({ x: 2, y: 1, z: 1 }, 'y', 3)).toEqual({ x: 6, y: 3, z: 3 });
    expect(lockedScale({ x: 0, y: 1, z: 1 }, 'x', 2)).toEqual({ x: 2, y: 2, z: 2 });
  });
});

describe('Properties number scrubbing', () => {
  const docs = () => useDocumentStore.getState();
  let id = '';
  const obj = () => docs().document!.scene.objects.find((o) => o.id === id)!;
  beforeEach(async () => {
    backend = createFakeBackend();
    resetStores();
    await act(async () => {
      await docs().createProject('Scrub');
    });
    act(() => {
      id = addSceneObject({ kind: 'mesh', geometry: 'box' })!;
    });
  });

  const drag = (el: HTMLElement, dx: number, opts: { shiftKey?: boolean } = {}) => {
    fireEvent.pointerDown(el, { clientX: 100, button: 0, pointerId: 1 });
    fireEvent.pointerMove(el, { clientX: 100 + dx, pointerId: 1, ...opts });
    fireEvent.pointerUp(el, { clientX: 100 + dx, pointerId: 1 });
  };

  it('dragging a field changes the value live and is one undo step', () => {
    render(<PropertiesPanel />);
    const field = screen.getByLabelText('Position x');
    expect(field).toHaveAttribute('title', expect.stringMatching(/Drag left or right/));
    const startX = obj().position.x;
    const undoBefore = docs().canUndo;
    fireEvent.pointerDown(field, { clientX: 100, button: 0, pointerId: 1 });
    fireEvent.pointerMove(field, { clientX: 100 + SCRUB_THRESHOLD - 1, pointerId: 1 });
    expect(obj().position.x).toBe(startX); // under the threshold: nothing yet
    fireEvent.pointerMove(field, { clientX: 130, pointerId: 1 });
    expect(obj().position.x).toBeCloseTo(startX + 0.3);
    fireEvent.pointerMove(field, { clientX: 150, pointerId: 1 });
    expect(obj().position.x).toBeCloseTo(startX + 0.5);
    fireEvent.pointerUp(field, { clientX: 150, pointerId: 1 });
    expect(field).toHaveValue('0.5');
    expect(field).not.toHaveFocus(); // a drag does not start typing
    expect(undoBefore).toBe(true); // the add was undoable
    act(() => docs().undo());
    expect(obj().position.x).toBe(startX); // the whole drag undoes at once
  });

  it('Shift scrubs 10× faster; the label scrubs too', () => {
    render(<PropertiesPanel />);
    drag(screen.getByLabelText('Position z'), 10, { shiftKey: true });
    expect(obj().position.z).toBeCloseTo(1);
    const roughness = screen.getByText('Roughness');
    const before = obj().material!.roughness;
    drag(roughness, -10);
    expect(obj().material!.roughness).toBeCloseTo(before - 0.1);
  });

  it('a click without moving focuses the field for typing; a focused field is not scrubbed', () => {
    render(<PropertiesPanel />);
    const field = screen.getByLabelText('Position x');
    const start = obj().position.x;
    fireEvent.pointerDown(field, { clientX: 100, button: 0, pointerId: 1 });
    fireEvent.pointerUp(field, { clientX: 101, pointerId: 1 });
    expect(field).toHaveFocus();
    drag(field, 50);
    expect(obj().position.x).toBe(start);
    fireEvent.change(field, { target: { value: '2.5' } });
    fireEvent.blur(field);
    expect(obj().position.x).toBe(2.5);
  });

  it('scale lock: one editor-wide switch; one axis scales all three proportionally', () => {
    render(<PropertiesPanel />);
    const lock = screen.getByRole('button', { name: 'Lock scale proportions' });
    expect(lock).toHaveAttribute('aria-pressed', 'false');
    // Unlocked: only one axis changes.
    fireEvent.change(screen.getByLabelText('Scale x'), { target: { value: '2' } });
    fireEvent.blur(screen.getByLabelText('Scale x'));
    expect(obj().scale).toEqual({ x: 2, y: 1, z: 1 });

    fireEvent.click(lock);
    expect(useEditorStore.getState().scaleLocked).toBe(true);
    expect(screen.getByRole('button', { name: 'Unlock scale proportions' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(screen.getByLabelText('Scale y'), { target: { value: '3' } });
    fireEvent.blur(screen.getByLabelText('Scale y'));
    expect(obj().scale).toEqual({ x: 6, y: 3, z: 3 });
    act(() => docs().undo());
    expect(obj().scale).toEqual({ x: 2, y: 1, z: 1 }); // one undo step for all axes

    drag(screen.getByLabelText('Scale z'), 100); // +1 on z (1 → 2) doubles everything
    expect(obj().scale).toEqual({ x: 4, y: 2, z: 2 });
    drag(screen.getByLabelText('Scale z'), -1000); // cannot collapse to 0 while locked
    expect(obj().scale.z).toBeGreaterThan(0);
    expect(obj().scale.x).toBeGreaterThan(0);

    // Editor preference, not document data.
    expect(JSON.stringify(docs().document)).not.toContain('scaleLocked');
  });
});
