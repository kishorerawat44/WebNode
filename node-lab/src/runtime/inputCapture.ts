/**
 * Input-capture adapter (ARCHITECTURE §3 module "inputs").
 *
 * Listens to DOM events on a preview surface and produces one
 * `InputSnapshot` per frame. Input nodes never touch the DOM; they only read
 * the snapshot, so they work the same in tests, the editor preview and an
 * exported site.
 *
 * - Pointer events → Mouse Position / Mouse Click (touch counts as a pointer).
 * - Keyboard events → Keyboard. Keys typed into text fields are ignored, and
 *   all keys are released when the window loses focus.
 * - Scroll and size are read when the snapshot is taken (once per frame).
 *
 * Dependencies: none (DOM only).
 */
import type { InputSnapshot, PointerButton } from '../core/types.ts';

export interface InputCaptureOptions {
  /** The element whose area is the preview surface. */
  readonly surface: HTMLElement;
  /** The element that scrolls (default: `document.scrollingElement`). */
  readonly scrollElement?: Element | null;
  /** The window to listen on (default: the surface's window). */
  readonly window?: Window;
}

export interface InputCapture {
  /** Read the current state and clear per-frame events (clicks, presses, releases). */
  snapshot(): InputSnapshot;
  /** Remove every listener. */
  dispose(): void;
}

const BUTTONS: Record<number, PointerButton> = { 0: 'primary', 1: 'middle', 2: 'secondary' };

export function isTextEntry(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== 'function') return false;
  const el = target as HTMLElement;
  if (el.isContentEditable) return true;
  const field = el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
  if (!field) return false;
  if (field instanceof HTMLInputElement) {
    return !['button', 'checkbox', 'radio', 'range', 'reset', 'submit', 'color', 'file', 'image'].includes(field.type);
  }
  return true;
}

export function createInputCapture(options: InputCaptureOptions): InputCapture {
  const { surface } = options;
  const win = options.window ?? surface.ownerDocument.defaultView;
  if (!win) throw new Error('createInputCapture: the surface is not attached to a window.');
  const doc = surface.ownerDocument;

  let x = 0;
  let y = 0;
  let inside = false;
  const down: Record<PointerButton, boolean> = { primary: false, secondary: false, middle: false };
  const pressedOnSurface = new Set<PointerButton>();
  let clicks: PointerButton[] = [];
  const keysDown = new Set<string>();
  let pressed: string[] = [];
  let released: string[] = [];

  const updatePosition = (e: MouseEvent): void => {
    const rect = surface.getBoundingClientRect();
    x = e.clientX - rect.left;
    y = e.clientY - rect.top;
  };

  const onMove = (e: Event): void => {
    updatePosition(e as MouseEvent);
    inside = true;
  };
  const onLeave = (): void => {
    inside = false; // keep the last position (§11.7)
  };
  const onDown = (e: Event): void => {
    const b = BUTTONS[(e as MouseEvent).button];
    if (!b) return;
    updatePosition(e as MouseEvent);
    inside = true;
    down[b] = true;
    pressedOnSurface.add(b);
  };
  const onUp = (e: Event): void => {
    const b = BUTTONS[(e as MouseEvent).button];
    if (!b) return;
    down[b] = false;
    const onSurface = e.target instanceof Node && surface.contains(e.target);
    if (pressedOnSurface.has(b) && onSurface) clicks.push(b);
    pressedOnSurface.delete(b);
  };
  const onKeyDown = (e: Event): void => {
    const k = e as KeyboardEvent;
    if (isTextEntry(k.target) || !k.code) return;
    if (!keysDown.has(k.code)) pressed.push(k.code);
    keysDown.add(k.code);
  };
  const onKeyUp = (e: Event): void => {
    const k = e as KeyboardEvent;
    if (!k.code || !keysDown.has(k.code)) return;
    keysDown.delete(k.code);
    released.push(k.code);
  };
  const onBlur = (): void => {
    for (const code of keysDown) released.push(code);
    keysDown.clear();
    down.primary = down.secondary = down.middle = false;
    pressedOnSurface.clear();
  };

  surface.addEventListener('pointermove', onMove);
  surface.addEventListener('pointerenter', onMove);
  surface.addEventListener('pointerleave', onLeave);
  surface.addEventListener('pointerdown', onDown);
  win.addEventListener('pointerup', onUp);
  win.addEventListener('keydown', onKeyDown);
  win.addEventListener('keyup', onKeyUp);
  win.addEventListener('blur', onBlur);

  return {
    snapshot() {
      const scroller = options.scrollElement ?? doc.scrollingElement ?? doc.documentElement;
      const snap: InputSnapshot = {
        pointer: { x, y, inside, down: { ...down } },
        clicks,
        surface: {
          width: surface.clientWidth,
          height: surface.clientHeight,
          pixelRatio: win.devicePixelRatio || 1,
        },
        scroll: {
          top: scroller.scrollTop,
          scrollHeight: scroller.scrollHeight,
          clientHeight: scroller.clientHeight,
        },
        keys: { down: [...keysDown], pressed, released },
      };
      clicks = [];
      pressed = [];
      released = [];
      return snap;
    },
    dispose() {
      surface.removeEventListener('pointermove', onMove);
      surface.removeEventListener('pointerenter', onMove);
      surface.removeEventListener('pointerleave', onLeave);
      surface.removeEventListener('pointerdown', onDown);
      win.removeEventListener('pointerup', onUp);
      win.removeEventListener('keydown', onKeyDown);
      win.removeEventListener('keyup', onKeyUp);
      win.removeEventListener('blur', onBlur);
    },
  };
}
