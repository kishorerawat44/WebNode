/**
 * Click-and-drag number scrubbing (Blender / Figma style), shared by
 * labels and fields. Dragging horizontally changes the value live inside
 * one document gesture (one undo step); Shift = 10× faster, Alt = 10×
 * finer. On a field, a click without movement focuses it for typing, and
 * an already-focused field behaves like a normal text box.
 */
import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { useDocumentStore } from '../core/store/documentStore';

/** Pixels the pointer must move before a press becomes a drag. */
export const SCRUB_THRESHOLD = 3;

export interface ScrubOptions {
  /** Value when the drag starts. */
  value: number;
  /** Change per pixel. */
  step: number;
  min?: number;
  max?: number;
  integer?: boolean;
  /** Live update inside the gesture. */
  onPreview: (value: number) => void;
  /** Undo-history label. */
  label?: string;
  disabled?: boolean;
  /** Field mode: click without dragging focuses (and selects) the element; a focused element is not scrubbed. */
  focusOnClick?: boolean;
}

export function scrubValue(start: number, dx: number, o: Pick<ScrubOptions, 'step' | 'min' | 'max' | 'integer'>, mods: { shiftKey?: boolean; altKey?: boolean } = {}): number {
  const mult = mods.shiftKey ? 10 : mods.altKey ? 0.1 : 1;
  let v = start + dx * o.step * mult;
  v = o.integer ? Math.round(v) : Math.round(v * 1e4) / 1e4;
  if (o.min !== undefined) v = Math.max(o.min, v);
  if (o.max !== undefined) v = Math.min(o.max, v);
  return v;
}

export function useScrub(o: ScrubOptions) {
  const drag = useRef<{ x: number; start: number; active: boolean } | null>(null);

  const end = (el: HTMLElement | null, focus: boolean) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.active) useDocumentStore.getState().commitEdit();
    else if (focus && o.focusOnClick && el) {
      el.focus();
      if (el instanceof HTMLInputElement) el.select();
    }
  };

  return {
    onPointerDown(e: ReactPointerEvent<HTMLElement>) {
      if (o.disabled || e.button !== 0) return;
      const el = e.currentTarget;
      if (o.focusOnClick && el.ownerDocument.activeElement === el) return; // typing: normal text box
      e.preventDefault();
      el.setPointerCapture?.(e.pointerId);
      drag.current = { x: e.clientX, start: o.value, active: false };
    },
    onPointerMove(e: ReactPointerEvent<HTMLElement>) {
      const d = drag.current;
      if (!d) return;
      const dx = e.clientX - d.x;
      if (!d.active) {
        if (Math.abs(dx) < SCRUB_THRESHOLD) return;
        d.active = true;
        useDocumentStore.getState().beginEdit(o.label ?? 'Scrub value');
      }
      o.onPreview(scrubValue(d.start, dx, o, e));
    },
    onPointerUp(e: ReactPointerEvent<HTMLElement>) {
      end(e.currentTarget, true);
    },
    onPointerCancel(e: ReactPointerEvent<HTMLElement>) {
      end(e.currentTarget, false);
    },
  };
}
