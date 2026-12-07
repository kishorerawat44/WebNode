/**
 * The published player with a stub renderer: real DOM events on the page
 * drive the scene (workflows 6 and 7 through the exported runtime path),
 * timeline autoplay, WebGL fallback, and disposal. Plus the Preview
 * workspace (device modes, page switching, exported markup).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type * as THREE from 'three';
import { createCamera, createEmptyProject, createMesh } from '../../core/document/factory';
import type { ProjectDocument } from '../../core/document/types';
import { insertTemplate } from '../../engine/templates';
import { Player } from './player';
import { useDocumentStore } from '../../core/store/documentStore';
import { createFakeBackend, type FakeBackend } from '../../test/fakeBackend';
import { resetStores } from '../../test/resetStores';
import { addElement } from '../../website/elementOps';
import { PreviewWorkspace } from '../../workspaces/preview/PreviewWorkspace';

let backend: FakeBackend;
vi.mock('../../core/persistence/backend', () => ({ getBackend: () => backend }));

function stubRenderer(canvas: HTMLCanvasElement) {
  let size = { x: 0, y: 0 };
  let pr = 1;
  const r = {
    domElement: canvas,
    toneMapping: 0,
    toneMappingExposure: 1,
    renders: 0,
    getPixelRatio: () => pr,
    setPixelRatio: (v: number) => (pr = v),
    getSize: (v: THREE.Vector2) => v.set(size.x, size.y),
    setSize: (x: number, y: number) => (size = { x, y }),
    render: () => void r.renders++,
    dispose: vi.fn(),
  };
  return r as unknown as THREE.WebGLRenderer & { renders: number };
}

function stage(): HTMLElement {
  document.body.innerHTML = '<div class="nw-scene" data-interactive="true"></div>';
  const el = document.querySelector<HTMLElement>('.nw-scene')!;
  el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0, toJSON: () => ({}) });
  return el;
}

function doc(): ProjectDocument {
  const d = createEmptyProject('Player');
  const cam = createCamera('Camera', 'cam');
  cam.position = { x: 0, y: 0, z: 5 };
  cam.rotation = { x: 0, y: 0, z: 0 };
  d.scene.objects.push(createMesh('box', 'Cube', 'cube'), cam);
  d.scene.activeCameraId = 'cam';
  return d;
}

describe('player', () => {
  it('a real click on the cube rotates it (click → trigger → random → smooth → rotation)', () => {
    const d = doc();
    insertTemplate(d, 'click-spin', 'cube', { x: 0, y: 0 });
    const el = stage();
    const p = new Player({ doc: d, win: window, mounts: [el], createRenderer: stubRenderer });
    const canvas = el.querySelector('canvas')!;
    const rot = () => p.graph.get('cube')!.rotation.y;
    p.step(1 / 60);
    const start = rot();
    // Miss: click the corner.
    canvas.dispatchEvent(new MouseEvent('pointerdown', { clientX: 5, clientY: 5, bubbles: true }));
    canvas.dispatchEvent(new MouseEvent('click', { clientX: 5, clientY: 5, bubbles: true }));
    for (let i = 0; i < 30; i++) p.step(1 / 60);
    expect(rot()).toBeCloseTo(start, 5);
    // Hit: the cube is at the centre of the view.
    canvas.dispatchEvent(new MouseEvent('pointerdown', { clientX: 400, clientY: 300, bubbles: true }));
    canvas.dispatchEvent(new MouseEvent('click', { clientX: 400, clientY: 300, bubbles: true }));
    canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: 400, clientY: 300, bubbles: true }));
    window.dispatchEvent(new MouseEvent('pointerup', { button: 0 }));
    for (let i = 0; i < 180; i++) p.step(1 / 60);
    expect(rot()).not.toBeCloseTo(start, 2);
    expect(canvas.style.cursor).toBe('pointer');
    p.dispose();
  });

  it('window scroll moves the camera (scroll → map range → camera)', () => {
    const d = doc();
    insertTemplate(d, 'scroll-camera', 'cam', { x: 0, y: 0 });
    const el = stage();
    const p = new Player({ doc: d, win: window, mounts: [el], createRenderer: stubRenderer });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 2000 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1000 });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0, writable: true });
    p.step(1 / 60);
    expect(p.graph.get('cam')!.position.z).toBeCloseTo(8);
    (window as { scrollY: number }).scrollY = 1000;
    p.step(1 / 60);
    expect(p.graph.get('cam')!.position.z).toBeCloseTo(3);
    p.dispose();
  });

  it('autoplays the timeline, renders visible mounts and disposes renderers', () => {
    const d = doc();
    d.animations = { ...d.animations, duration: 1, autoplay: true, loop: false };
    d.animations.tracks.push({
      id: 't', targetId: 'cube', property: 'position.x', visible: true, locked: false,
      keyframes: [
        { id: 'a', time: 0, value: 0, interpolation: 'linear' },
        { id: 'b', time: 1, value: 2, interpolation: 'linear' },
      ],
    });
    const el = stage();
    let renderer: (THREE.WebGLRenderer & { renders: number }) | null = null;
    const p = new Player({ doc: d, win: window, mounts: [el], createRenderer: (c) => (renderer = stubRenderer(c)) });
    for (let i = 0; i < 10; i++) p.step(0.05);
    expect(p.graph.get('cube')!.position.x).toBeCloseTo(1, 1);
    expect(renderer!.renders).toBe(10);
    p.dispose();
    expect(renderer!.dispose).toHaveBeenCalled();
    expect(el.querySelector('canvas')).toBeNull();
  });

  it('renders through glow when the scene has bloom, and disposes it', () => {
    const d = doc();
    d.scene.environment.bloom = { strength: 1.2, threshold: 0.6, radius: 0.3 };
    const el = stage();
    let renderer: (THREE.WebGLRenderer & { renders: number }) | null = null;
    const glow = { setBloom: vi.fn(), setSize: vi.fn(), render: vi.fn(), dispose: vi.fn() };
    const p = new Player({ doc: d, win: window, mounts: [el], createRenderer: (c) => (renderer = stubRenderer(c)), createGlow: () => glow });
    p.step(0.05);
    p.step(0.05);
    expect(glow.setBloom).toHaveBeenCalledWith({ strength: 1.2, threshold: 0.6, radius: 0.3 });
    expect(glow.render).toHaveBeenCalledTimes(2);
    expect(renderer!.renders).toBe(0); // glow replaces the direct render
    p.dispose();
    expect(glow.dispose).toHaveBeenCalled();

    // No bloom → no glow pass at all.
    const plain = vi.fn(() => glow);
    const q = new Player({ doc: doc(), win: window, mounts: [stage()], createRenderer: stubRenderer, createGlow: plain });
    q.step(0.05);
    expect(plain).not.toHaveBeenCalled();
    q.dispose();
  });

  it('shows a fallback when WebGL2 is unavailable', () => {
    const el = stage();
    const p = new Player({ doc: doc(), win: window, mounts: [el] });
    expect(p.unsupported).toEqual([el]);
    expect(el.textContent).toMatch(/WebGL2/);
    p.dispose();
  });
});

describe('preview workspace', () => {
  beforeEach(async () => {
    backend = createFakeBackend();
    resetStores();
    await act(async () => {
      await useDocumentStore.getState().createProject('Preview');
    });
  });

  it('renders the exported markup per page and device', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    act(() =>
      useDocumentStore.getState().updateDocument((d) => {
        const s = addElement(d.website.pages[0], 'section', null);
        addElement(d.website.pages[0], 'heading', s.id).props.text = 'Preview me';
        d.website.pages.push({ id: 'p2', name: 'Second', slug: 'second', title: 'Second', root: [], elements: [] });
      }),
    );
    render(<PreviewWorkspace />);
    act(() => void vi.advanceTimersByTime(400));
    const frame = () => screen.getByTestId('preview-frame') as HTMLIFrameElement;
    expect(frame().getAttribute('srcdoc')).toContain('Preview me</h2>');
    expect(frame().getAttribute('srcdoc')).toContain('<style>'); // css inlined
    await user.click(screen.getByRole('button', { name: /Mobile/ }));
    expect(frame().dataset.device).toBe('mobile');
    expect(frame().parentElement!).toHaveStyle({ width: '390px' });
    await user.click(screen.getByRole('button', { name: 'Full screen' }));
    expect(screen.getByTestId('preview-workspace').className).toContain('fixed');
    await user.selectOptions(screen.getByLabelText('Preview page'), 'p2');
    expect(screen.getByText(/This page has no content/)).toBeInTheDocument();
    vi.useRealTimers();
  });
});
