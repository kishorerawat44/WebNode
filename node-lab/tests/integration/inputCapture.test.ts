// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createInputCapture, isTextEntry } from '../../src/runtime/inputCapture.ts';
import type { InputCapture } from '../../src/runtime/inputCapture.ts';
import { createRuntime } from '../../src/core/runtime.ts';
import { graphOf, library } from '../helpers.ts';

let surface: HTMLDivElement;
let scroller: HTMLDivElement;
let capture: InputCapture;

function pointer(type: string, init: MouseEventInit = {}, target: EventTarget = surface): void {
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, ...init }));
}
function key(type: 'keydown' | 'keyup', code: string, target: EventTarget = window): void {
  target.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
}

beforeEach(() => {
  surface = document.createElement('div');
  scroller = document.createElement('div');
  document.body.append(surface, scroller);
  surface.getBoundingClientRect = () => ({ left: 100, top: 50, width: 400, height: 200, right: 500, bottom: 250, x: 100, y: 50, toJSON: () => ({}) });
  Object.defineProperty(surface, 'clientWidth', { value: 400 });
  Object.defineProperty(surface, 'clientHeight', { value: 200 });
  Object.defineProperty(scroller, 'scrollHeight', { value: 3000 });
  Object.defineProperty(scroller, 'clientHeight', { value: 1000 });
  capture = createInputCapture({ surface, scrollElement: scroller });
});

afterEach(() => {
  capture.dispose();
  document.body.innerHTML = '';
});

describe('input capture adapter', () => {
  it('tracks the pointer relative to the surface and keeps the last position on leave', () => {
    pointer('pointermove', { clientX: 300, clientY: 150 });
    expect(capture.snapshot().pointer).toMatchObject({ x: 200, y: 100, inside: true });
    pointer('pointerleave');
    expect(capture.snapshot().pointer).toMatchObject({ x: 200, y: 100, inside: false });
  });

  it('reports a click once (press + release on the surface), and held buttons', () => {
    pointer('pointerdown', { button: 0, clientX: 120, clientY: 60 });
    expect(capture.snapshot()).toMatchObject({ clicks: [], pointer: { down: { primary: true } } });
    pointer('pointerup', { button: 0 });
    expect(capture.snapshot().clicks).toEqual(['primary']);
    expect(capture.snapshot().clicks).toEqual([]);
  });

  it('a release outside the surface is not a click', () => {
    pointer('pointerdown', { button: 2 });
    pointer('pointerup', { button: 2 }, document.body);
    const s = capture.snapshot();
    expect(s.clicks).toEqual([]);
    expect(s.pointer.down.secondary).toBe(false);
  });

  it('keys: held, pressed and released per frame; text fields ignored', () => {
    key('keydown', 'KeyW');
    key('keydown', 'KeyW'); // auto-repeat: not pressed again
    expect(capture.snapshot().keys).toEqual({ down: ['KeyW'], pressed: ['KeyW'], released: [] });
    key('keyup', 'KeyW');
    expect(capture.snapshot().keys).toEqual({ down: [], pressed: [], released: ['KeyW'] });

    const input = document.createElement('input');
    document.body.append(input);
    key('keydown', 'Space', input);
    expect(capture.snapshot().keys.down).toEqual([]);
  });

  it('releases all keys and buttons on window blur', () => {
    key('keydown', 'Space');
    pointer('pointerdown', { button: 0 });
    capture.snapshot();
    window.dispatchEvent(new Event('blur'));
    const s = capture.snapshot();
    expect(s.keys).toMatchObject({ down: [], released: ['Space'] });
    expect(s.pointer.down.primary).toBe(false);
  });

  it('reads scroll and surface size at snapshot time', () => {
    scroller.scrollTop = 500;
    const s = capture.snapshot();
    expect(s.scroll).toEqual({ top: 500, scrollHeight: 3000, clientHeight: 1000 });
    expect(s.surface).toMatchObject({ width: 400, height: 200 });
  });

  it('dispose removes the listeners', () => {
    capture.dispose();
    pointer('pointermove', { clientX: 300, clientY: 150 });
    key('keydown', 'KeyA');
    const s = capture.snapshot();
    expect(s.pointer.inside).toBe(false);
    expect(s.keys.down).toEqual([]);
  });

  it('isTextEntry recognises editable targets only', () => {
    const text = document.createElement('input');
    const box = document.createElement('input');
    box.type = 'checkbox';
    const area = document.createElement('textarea');
    expect(isTextEntry(text)).toBe(true);
    expect(isTextEntry(area)).toBe(true);
    expect(isTextEntry(box)).toBe(false);
    expect(isTextEntry(surface)).toBe(false);
    expect(isTextEntry(null)).toBe(false);
  });

  it('end to end: DOM events drive a node graph', () => {
    const rt = createRuntime(
      library,
      graphOf(
        [['m', 'input.mousePosition'], ['d', 'logic.distance'], ['c', 'input.mouseClick'], ['s', 'input.scrollProgress']],
        ['m.position -> d.a'],
      ),
    );
    pointer('pointermove', { clientX: 500, clientY: 50 }); // top-right corner of the surface
    pointer('pointerdown', { button: 0, clientX: 500, clientY: 50 });
    pointer('pointerup', { button: 0, clientX: 500, clientY: 50 });
    scroller.scrollTop = 1000;
    rt.step({ delta: 1 / 60, input: capture.snapshot() });
    expect(rt.getOutput('m', 'position')).toEqual([1, 1]);
    expect(rt.getOutput('d', 'distance')).toBeCloseTo(Math.SQRT2, 12);
    expect(rt.getOutput('c', 'clicked')).toBe(true);
    expect(rt.getOutput('s', 'progress')).toBe(0.5);
    rt.step({ delta: 1 / 60, input: capture.snapshot() });
    expect(rt.getOutput('c', 'clicked')).toBe(false);
  });
});
