/**
 * Node editor: command layer (add, connect, copy/paste, duplicate, delete,
 * params, collapse, comments, undo) and the rendered workspace in jsdom
 * (palette search → add, inline params, debug values, context menu,
 * keyboard shortcuts).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useDocumentStore } from '../../core/store/documentStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { useToastStore } from '../../core/store/toastStore';
import { createFakeBackend, type FakeBackend } from '../../test/fakeBackend';
import { resetStores } from '../../test/resetStores';
import { createMesh } from '../../core/document/factory';
import { editorRuntime } from '../../runtime/editorRuntime';
import { useEditorStore } from '../../core/store/editorStore';
import {
  addComment,
  addNode,
  connect,
  copySelection,
  deleteSelection,
  duplicateSelection,
  paste,
  resetClipboardForTests,
  selectAll,
  setCollapsed,
  setParam,
} from './actions';
import { NodeEditorWorkspace } from './NodeEditorWorkspace';

let backend: FakeBackend;
vi.mock('../../core/persistence/backend', () => ({ getBackend: () => backend }));

beforeAll(() => {
  // React Flow measures nodes with ResizeObserver; jsdom has none.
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
const graph = () => docs().document!.nodeGraph;

beforeEach(async () => {
  backend = createFakeBackend();
  resetStores();
  useEditorStore.setState({ playing: false, time: 0 });
  await act(async () => {
    await docs().createProject('Graph');
  });
  act(() => docs().updateDocument((d) => void d.scene.objects.push(createMesh('box', 'Cube', 'cube'))));
  editorRuntime.runtime = null;
  editorRuntime.attach(docs().document);
  resetClipboardForTests();
});

afterEach(() => {
  editorRuntime.runtime = null;
});

describe('node editor commands', () => {
  it('adds, connects, edits and undoes as single steps', () => {
    const n = addNode('logic.number', { x: 0, y: 0 }, { value: 2 })!;
    const s = addNode('output.setProperty', { x: 300, y: 0 })!;
    expect(useSessionStore.getState().selected).toEqual([s]);
    expect(connect(n, 'value', s, 'value')).toBe(true);
    setParam(s, 'object', 'cube');
    setParam(s, 'property', 'position.y');
    expect(graph().edges).toHaveLength(1);

    editorRuntime.attach(docs().document);
    editorRuntime.step(0);
    expect(editorRuntime.runtime?.graph.inputs(s)?.value).toBe(2);

    docs().undo();
    docs().undo();
    expect(graph().nodes.find((x) => x.id === s)?.params.object).toBe('');
    docs().undo();
    expect(graph().edges).toHaveLength(0);
  });

  it('refuses invalid connections with a readable reason and no history entry', () => {
    const c = addNode('logic.color', { x: 0, y: 0 })!;
    const m = addNode('logic.math', { x: 300, y: 0 })!;
    const before = docs().canUndo;
    expect(connect(c, 'color', m, 'a')).toBe(false);
    expect(graph().edges).toHaveLength(0);
    expect(useToastStore.getState().toasts.at(-1)?.kind).toBe('error');
    expect(docs().canUndo).toBe(before);
  });

  it('copy/paste, duplicate, select all and delete operate on the selection', () => {
    const a = addNode('logic.number', { x: 0, y: 0 })!;
    const b = addNode('logic.math', { x: 200, y: 0 })!;
    connect(a, 'value', b, 'a');
    useSessionStore.getState().selectMany('node', [a, b]);
    expect(copySelection()).toBe(2);
    const pasted = paste({ x: 500, y: 500 });
    expect(pasted).toHaveLength(2);
    expect(graph().nodes.find((n) => n.id === pasted[0])?.position).toEqual({ x: 500, y: 500 });
    expect(graph().edges).toHaveLength(2);
    expect(duplicateSelection()).toHaveLength(2);
    expect(graph().nodes).toHaveLength(6);
    selectAll();
    expect(useSessionStore.getState().selected).toHaveLength(6);
    deleteSelection();
    expect(graph().nodes).toHaveLength(0);
    expect(graph().edges).toHaveLength(0);
    docs().undo();
    expect(graph().nodes).toHaveLength(6);
  });

  it('collapses nodes and edits comments', () => {
    const a = addNode('logic.number', { x: 0, y: 0 })!;
    setCollapsed([a]);
    expect(graph().nodes[0].collapsed).toBe(true);
    setCollapsed([a]);
    expect(graph().nodes[0].collapsed).toBe(false);
    const c = addComment({ x: 10, y: 10 })!;
    expect(graph().comments.map((x) => x.id)).toEqual([c]);
  });

  it('an unknown node type is reported, not added', () => {
    expect(addNode('logic.nope', { x: 0, y: 0 })).toBeNull();
    expect(graph().nodes).toHaveLength(0);
    expect(useToastStore.getState().toasts.at(-1)?.message).toMatch(/Unknown node type/);
  });

  it('the graph is saved with the project and reloads identically', async () => {
    const a = addNode('input.objectPointer', { x: 0, y: 0 }, { object: 'cube' })!;
    const r = addNode('logic.random', { x: 200, y: 0 })!;
    connect(a, 'clicked', r, 'resample');
    await act(async () => {
      await docs().saveProject();
    });
    const stored = backend.read(docs().projectRef!.id);
    expect(stored.nodeGraph).toEqual(graph());
  });
});

describe('node editor workspace (rendered)', () => {
  it('adds a node from the palette search and shows its params and debug values', async () => {
    const user = userEvent.setup();
    render(<NodeEditorWorkspace />);
    expect(screen.getByText(/Your graph is empty/)).toBeInTheDocument();
    const palette = screen.getByTestId('node-palette');
    await user.type(within(palette).getByLabelText('Search nodes'), 'number');
    await user.click(within(palette).getByRole('option', { name: /^Number/ }));
    expect(graph().nodes.map((n) => n.type)).toEqual(['logic.number']);
    const card = await screen.findByTestId('graph-node');
    expect(card).toHaveAttribute('data-node-type', 'logic.number');

    // Edit the inline param: commits on Enter, one undo step.
    const input = within(card).getByLabelText('Value');
    await user.clear(input);
    await user.type(input, '4.5{Enter}');
    expect(graph().nodes[0].params.value).toBe(4.5);

    editorRuntime.attach(docs().document); // App wiring (installEditorRuntime) is not mounted here
    act(() => editorRuntime.step(0));
    expect(editorRuntime.runtime?.graph.outputs(graph().nodes[0].id)).toEqual({ value: 4.5 });
  });

  it('the object picker lists scene objects', async () => {
    const user = userEvent.setup();
    act(() => void addNode('output.setProperty', { x: 0, y: 0 }));
    render(<NodeEditorWorkspace />);
    const card = await screen.findByTestId('graph-node');
    const picker = within(card).getByLabelText('Object');
    // (React Flow keeps unmeasured nodes visibility:hidden in jsdom, so read the options directly.)
    expect(Array.from((picker as HTMLSelectElement).options).map((o) => o.textContent)).toContain('Cube · mesh');
    await user.selectOptions(picker, 'cube');
    expect(graph().nodes[0].params.object).toBe('cube');
  });

  it('keyboard: Ctrl+A, Ctrl+D, Delete; collapse button', async () => {
    act(() => {
      addNode('logic.number', { x: 0, y: 0 });
    });
    render(<NodeEditorWorkspace />);
    const canvas = screen.getByTestId('node-editor').querySelector('[tabindex="0"]') as HTMLElement;
    fireEvent.keyDown(canvas, { key: 'a', ctrlKey: true });
    expect(useSessionStore.getState().selected).toHaveLength(1);
    fireEvent.keyDown(canvas, { key: 'd', ctrlKey: true });
    expect(graph().nodes).toHaveLength(2);
    fireEvent.keyDown(canvas, { key: 'Delete' });
    expect(graph().nodes).toHaveLength(1);
    await userEvent.click(screen.getAllByLabelText('Collapse node')[0]);
    expect(graph().nodes[0].collapsed).toBe(true);
  });

  it('pane context menu adds a comment and offers paste only when something is copied', async () => {
    render(<NodeEditorWorkspace />);
    const pane = screen.getByTestId('node-editor').querySelector('.react-flow__pane') as HTMLElement;
    fireEvent.contextMenu(pane, { clientX: 100, clientY: 100 });
    const menu = screen.getByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: /Paste/ })).toBeDisabled();
    await userEvent.click(within(menu).getByRole('menuitem', { name: /Add comment/ }));
    expect(graph().comments).toHaveLength(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('shows diagnostics counts and the run mode', () => {
    act(() => {
      addNode('logic.smooth', { x: 0, y: 0 }); // required input unconnected → inactive
    });
    render(<NodeEditorWorkspace />);
    act(() => editorRuntime.step(0));
    expect(screen.getByTestId('run-mode')).toHaveTextContent(/Edit mode/);
    expect(screen.getByTestId('graph-debug-bar')).toHaveTextContent('1 nodes');
  });
});

describe('interaction templates dialog', () => {
  it('inserts the click-rotate template for the selected object as one undo step', async () => {
    const user = userEvent.setup();
    act(() => useSessionStore.getState().select({ kind: 'object', id: 'cube' }));
    render(<NodeEditorWorkspace />);
    await user.click(screen.getByRole('button', { name: /Interactions/ }));
    const dialog = screen.getByTestId('templates-dialog');
    await user.click(within(dialog).getByRole('option', { name: /Click → random smooth rotation/ }));
    expect((within(dialog).getByLabelText('Template target') as HTMLSelectElement).value).toBe('cube');
    await user.click(within(dialog).getByRole('button', { name: 'Insert' }));
    expect(graph().nodes.map((n) => n.type)).toEqual([
      'input.objectPointer',
      'logic.trigger',
      'logic.random',
      'logic.smooth',
      'output.setProperty',
    ]);
    expect(graph().edges).toHaveLength(4);
    expect(useSessionStore.getState().selection?.kind).toBe('node');
    act(() => docs().undo());
    expect(graph().nodes).toHaveLength(0);
  });

  it('explains when no valid target exists', async () => {
    const user = userEvent.setup();
    render(<NodeEditorWorkspace />);
    await user.click(screen.getByRole('button', { name: /Interactions/ }));
    const dialog = screen.getByTestId('templates-dialog');
    await user.click(within(dialog).getByRole('option', { name: /Scroll → camera dolly/ }));
    expect(within(dialog).getByText(/Add a camera/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Insert' })).toBeDisabled();
  });
});
