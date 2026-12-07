/**
 * Preset library UI: the Presets rail (click +, drag start), drops on the
 * Website Canvas, 3D viewport and node graph, and creating a project from
 * the NOVA Orb demo in the New Project dialog.
 */
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useDocumentStore } from '../core/store/documentStore';
import { useEditorStore } from '../core/store/editorStore';
import { useSessionStore } from '../core/store/sessionStore';
import { createCamera, createMesh } from '../core/document/factory';
import { resetBlobStoreForTests } from '../core/assets/assetStore';
import { createFakeBackend, type FakeBackend } from '../test/fakeBackend';
import { resetStores, toastMessages } from '../test/resetStores';
import { LeftRail } from '../shell/LeftRail';
import { WebsiteCanvas } from '../workspaces/canvas/WebsiteCanvas';
import { Viewport3D } from '../workspaces/viewport/Viewport3D';
import { NodeEditorWorkspace } from '../workspaces/nodeeditor/NodeEditorWorkspace';
import { Dashboard } from '../workspaces/dashboard/Dashboard';
import { FileDialogs } from '../shell/FileDialogs';
import { PRESET_MIME } from './library';

let backend: FakeBackend;
vi.mock('../core/persistence/backend', () => ({ getBackend: () => backend }));

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  globalThis.DOMMatrixReadOnly ??= class {
    m22 = 1;
    constructor() {}
  } as unknown as typeof DOMMatrixReadOnly;
});

const docs = () => useDocumentStore.getState();
const doc = () => docs().document!;
const page = () => doc().website.pages[0];
/** jsdom has no DragEvent, so pointer coordinates are added by hand. */
function drop(el: Element, id: string, clientX = 0, clientY = 0) {
  const ev = createEvent.drop(el, { dataTransfer: presetData(id) });
  Object.defineProperties(ev, { clientX: { value: clientX }, clientY: { value: clientY } });
  fireEvent(el, ev);
}
const presetData = (id: string) => ({ types: [PRESET_MIME, 'text/plain'], getData: (t: string) => (t === PRESET_MIME ? id : '') });

async function openProject() {
  await act(async () => {
    await docs().createProject('Presets UI');
  });
  act(() => {
    docs().updateDocument((d) => void d.scene.objects.push(createMesh('box', 'Cube', 'cube'), createCamera('Cam', 'cam')));
  });
}

beforeEach(() => {
  backend = createFakeBackend();
  resetStores();
  resetBlobStoreForTests();
  useEditorStore.setState({ breakpoint: 'desktop', activePageId: null, canvasZoom: 1, playing: false });
});

afterEach(() => vi.unstubAllGlobals());

describe('Presets rail', () => {
  it('asks for a project first', () => {
    render(<LeftRail />);
    expect(screen.getByText(/Open or create a project to use presets/)).toBeInTheDocument();
  });

  it('opens on the presets for the workspace and adds with +', async () => {
    await openProject();
    const user = userEvent.setup();
    act(() => useSessionStore.getState().setWorkspace('canvas'));
    const { rerender } = render(<LeftRail />);
    expect(screen.getByRole('tab', { name: 'Sections' })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('button', { name: 'Add Hero' }));
    expect(page().root).toHaveLength(1);
    expect(page().elements.find((e) => e.id === page().root[0])?.name).toBe('Hero');
    expect(useSessionStore.getState().selection).toEqual({ kind: 'section', id: page().root[0] });
    act(() => docs().undo());
    expect(page().root).toHaveLength(0);

    act(() => useSessionStore.getState().setWorkspace('viewport3d'));
    rerender(<LeftRail />);
    expect(screen.getByRole('tab', { name: '3D' })).toHaveAttribute('aria-selected', 'true');
    const before = doc().scene.objects.length;
    await user.click(screen.getByRole('button', { name: 'Add Glowing orb device' }));
    expect(doc().scene.objects.length).toBeGreaterThan(before + 5);
    expect(doc().nodeGraph.nodes.length).toBeGreaterThan(0);

    // The new orb is selected; with nothing selected, + needs a target first.
    expect(useSessionStore.getState().selection?.kind).toBe('object');
    act(() => useSessionStore.getState().select(null));
    await user.click(screen.getByRole('tab', { name: 'Interactions' }));
    const add = screen.getByRole('button', { name: 'Add Click → random smooth rotation' });
    expect(add).toBeDisabled();
    expect(add).toHaveAttribute('title', expect.stringMatching(/select a 3D object first/));
    act(() => useSessionStore.getState().select({ kind: 'object', id: 'cube' }));
    expect(add).toBeEnabled();
    const nodes = doc().nodeGraph.nodes.length;
    await user.click(add);
    expect(doc().nodeGraph.nodes.length).toBeGreaterThan(nodes);
    expect(doc().nodeGraph.nodes.some((n) => n.type === 'output.setProperty' && n.params.object === 'cube')).toBe(true);
  });

  it('cards are draggable and carry the preset id', async () => {
    await openProject();
    act(() => useSessionStore.getState().setWorkspace('canvas'));
    render(<LeftRail />);
    const card = screen.getByText('Pricing').closest('li')!;
    expect(card).toHaveAttribute('draggable', 'true');
    const setData = vi.fn();
    fireEvent.dragStart(card, { dataTransfer: { setData, effectAllowed: '' } });
    expect(setData).toHaveBeenCalledWith(PRESET_MIME, 'section.pricing');
  });

  it('collapses to an icon', async () => {
    const user = userEvent.setup();
    render(<LeftRail />);
    await user.click(screen.getByRole('button', { name: 'Collapse presets' }));
    expect(screen.queryByText(/Open or create a project/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open presets' }));
    expect(screen.getByText(/Open or create a project/)).toBeInTheDocument();
  });
});

describe('dropping presets', () => {
  beforeEach(openProject);

  it('Website Canvas: a section lands before or after the section under the cursor', () => {
    render(<WebsiteCanvas />);
    const frame = () => screen.getByTestId('website-canvas').querySelector('[tabindex="0"]')!;
    // Empty page: dropping appends.
    fireEvent.dragOver(frame(), { dataTransfer: presetData('section.hero') });
    drop(frame(), 'section.hero', 0, 10);
    drop(frame(), 'section.footer', 0, 10);
    const [hero, foot] = page().root;
    expect(page().root).toHaveLength(2);
    // Drop on a heading nested inside the hero (below its middle: jsdom rects are 0-sized) → after the hero.
    const heading = screen.getByText('Make something people remember');
    drop(heading, 'section.features', 0, 10);
    expect(page().root[0]).toBe(hero);
    expect(page().root[2]).toBe(foot);
    expect(page().elements.find((e) => e.id === page().root[1])?.name).toBe('Features');
    // Above the middle → before.
    drop(heading, 'section.navbar', 0, -10);
    expect(page().elements.find((e) => e.id === page().root[0])?.name).toBe('Navigation');
    // Wrong kind: explains where it goes, changes nothing.
    drop(frame(), 'object.orb', 0, 10);
    expect(page().root).toHaveLength(4);
    expect(toastMessages()).toContain('Drop 3D presets in the 3D viewport.');
  });

  it('3D viewport (no WebGL in jsdom): objects go to the origin, interactions to the selected object', () => {
    render(<Viewport3D />);
    const target = screen.getByLabelText('3D viewport');
    const objects = doc().scene.objects.length;
    drop(target, 'object.interactive-cube');
    const cube = doc().scene.objects.find((o) => o.name === 'Interactive cube')!;
    expect(doc().scene.objects).toHaveLength(objects + 1);
    expect(cube.position).toMatchObject({ x: 0, z: 0 });
    expect(useSessionStore.getState().selected).toEqual([cube.id]);

    act(() => useSessionStore.getState().select({ kind: 'object', id: 'cam' }));
    const nodes = doc().nodeGraph.nodes.length;
    drop(target, 'interaction.scroll-camera');
    expect(doc().nodeGraph.nodes.length).toBeGreaterThan(nodes);

    act(() => useSessionStore.getState().select(null));
    drop(target, 'interaction.hover-grow');
    expect(toastMessages().at(-1)).toMatch(/Drop “Hover → smooth scale up” onto a 3D object/);
    drop(target, 'section.hero');
    expect(toastMessages().at(-1)).toBe('Drop website sections on the Website Canvas.');
  });

  it('node graph: inserts for the selected object, otherwise asks for the target', async () => {
    const user = userEvent.setup();
    render(<NodeEditorWorkspace />);
    const wrapper = document.querySelector('.react-flow')!.parentElement!;
    drop(wrapper, 'interaction.key-toggle', 50, 50);
    const dialog = await screen.findByRole('dialog', { name: 'Insert interaction' });
    expect(within(dialog).getByRole('option', { name: /Space key → toggle visibility/ })).toHaveAttribute('aria-selected', 'true');
    await user.click(within(dialog).getByRole('button', { name: 'Insert' }));
    expect(doc().nodeGraph.nodes.some((n) => n.type === 'input.keyboard')).toBe(true);

    act(() => useSessionStore.getState().select({ kind: 'object', id: 'cube' }));
    drop(wrapper, 'interaction.timer-pulse', 50, 50);
    expect(screen.queryByRole('dialog', { name: 'Insert interaction' })).not.toBeInTheDocument();
    expect(doc().nodeGraph.nodes.some((n) => n.type === 'input.timer')).toBe(true);
  });
});

describe('New Project → NOVA Orb demo', () => {
  it('creates the full demo site, loading the bundled images', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      const bytes = readFileSync(join(__dirname, 'demo/images', basename(String(url)).split('?')[0]));
      return new Response(bytes, { status: 200 });
    });
    const user = userEvent.setup();
    render(
      <>
        <Dashboard />
        <FileDialogs />
      </>,
    );
    await user.click(await screen.findByRole('button', { name: /New Project/ }));
    const dialog = await screen.findByRole('dialog', { name: 'New Project' });
    await user.type(within(dialog).getByLabelText(/Project name/), 'Orb Launch');
    await user.click(within(dialog).getByRole('radio', { name: /NOVA Orb demo site/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(docs().document?.meta.name).toBe('Orb Launch'), { timeout: 5000 });
    expect(doc().website.pages).toHaveLength(10);
    expect(doc().assets).toHaveLength(10);
    expect(backend.entries.size).toBe(1);
    expect(useSessionStore.getState().workspace).toBe('canvas');
  });

  it('shows the error and stays open when the images cannot be loaded', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    const user = userEvent.setup();
    render(
      <>
        <Dashboard />
        <FileDialogs />
      </>,
    );
    await user.click(await screen.findByRole('button', { name: /New Project/ }));
    const dialog = await screen.findByRole('dialog', { name: 'New Project' });
    await user.type(within(dialog).getByLabelText(/Project name/), 'Offline');
    await user.click(within(dialog).getByRole('radio', { name: /NOVA Orb demo site/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/demo image/);
    expect(docs().document).toBeNull();
    expect(backend.entries.size).toBe(0);
  });
});
