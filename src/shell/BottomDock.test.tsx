/**
 * Docked Timeline: shown under the editing workspaces, drives the same
 * playback state as the Timeline workspace, can be collapsed, switched to
 * Validation and resized; never duplicated in the Timeline workspace.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useDocumentStore } from '../core/store/documentStore';
import { useEditorStore } from '../core/store/editorStore';
import { BOTTOM_DOCK_MAX, BOTTOM_DOCK_MIN, useSessionStore } from '../core/store/sessionStore';
import { createMesh } from '../core/document/factory';
import { createFakeBackend, type FakeBackend } from '../test/fakeBackend';
import { resetStores } from '../test/resetStores';
import { BottomDock, TIMELINE_DOCK_WORKSPACES } from './BottomDock';

let backend: FakeBackend;
vi.mock('../core/persistence/backend', () => ({ getBackend: () => backend }));

const docs = () => useDocumentStore.getState();
const session = () => useSessionStore.getState();
const dock = () => screen.getByTestId('bottom-dock');

beforeEach(async () => {
  backend = createFakeBackend();
  resetStores();
  useEditorStore.setState({ playing: false, time: 0 });
  await act(async () => {
    await docs().createProject('Dock');
  });
  act(() => docs().updateDocument((d) => void d.scene.objects.push(createMesh('box', 'Cube', 'cube'))));
});

describe('bottom dock', () => {
  it('shows the Timeline under every editing workspace, Validation only elsewhere', () => {
    expect(TIMELINE_DOCK_WORKSPACES).toEqual(['canvas', 'viewport3d', 'nodeEditor', 'assets']);
    const { rerender } = render(<BottomDock />);
    for (const ws of TIMELINE_DOCK_WORKSPACES) {
      act(() => session().setWorkspace(ws));
      rerender(<BottomDock />);
      expect(within(dock()).getByRole('tab', { name: 'Timeline' }), ws).toHaveAttribute('aria-selected', 'true');
      expect(within(dock()).getByTestId('timeline'), ws).toBeInTheDocument();
    }
    for (const ws of ['dashboard', 'timeline', 'preview', 'export'] as const) {
      act(() => session().setWorkspace(ws));
      rerender(<BottomDock />);
      expect(within(dock()).queryByRole('tab'), ws).not.toBeInTheDocument();
      expect(within(dock()).queryByTestId('timeline'), ws).not.toBeInTheDocument();
      expect(within(dock()).getByTestId('validation-panel'), ws).toBeInTheDocument();
    }
  });

  it('plays, scrubs and keyframes the scene from under the Canvas', async () => {
    const user = userEvent.setup();
    act(() => session().setWorkspace('canvas'));
    render(<BottomDock />);
    await user.click(within(dock()).getByRole('button', { name: 'Play (Space)' }));
    expect(useEditorStore.getState().playing).toBe(true);
    await user.click(within(dock()).getByRole('button', { name: 'Pause (Space)' }));
    expect(useEditorStore.getState().playing).toBe(false);

    fireEvent.pointerDown(within(dock()).getByTestId('timeline-ruler'), { clientX: 120, pointerId: 1 });
    fireEvent.pointerUp(window);
    expect(useEditorStore.getState().time).toBeCloseTo(1); // 120 px at 120 px/s

    act(() => session().select({ kind: 'object', id: 'cube' }));
    await user.click(within(dock()).getByRole('button', { name: /Keyframe “Cube”/ }));
    expect(docs().document!.animations.tracks).toHaveLength(1);
    expect(docs().document!.animations.tracks[0].keyframes[0].time).toBeCloseTo(1);
  });

  it('switches to Validation, collapses to its header and opens again', async () => {
    const user = userEvent.setup();
    act(() => session().setWorkspace('viewport3d'));
    render(<BottomDock />);
    await user.click(within(dock()).getByRole('tab', { name: 'Validation' }));
    expect(within(dock()).getByTestId('validation-panel')).toBeInTheDocument();
    expect(within(dock()).queryByTestId('timeline')).not.toBeInTheDocument();
    await user.click(within(dock()).getByRole('tab', { name: 'Timeline' }));
    // Clicking the active tab collapses the dock; so does the hide button.
    await user.click(within(dock()).getByRole('tab', { name: 'Timeline' }));
    expect(dock()).toHaveAttribute('data-collapsed', 'true');
    expect(within(dock()).queryByTestId('timeline')).not.toBeInTheDocument();
    await user.click(within(dock()).getByRole('button', { name: 'Show bottom panel' }));
    expect(within(dock()).getByTestId('timeline')).toBeInTheDocument();
    await user.click(within(dock()).getByRole('button', { name: 'Hide bottom panel' }));
    expect(dock()).toHaveAttribute('data-collapsed', 'true');
    // Picking a tab while collapsed opens that panel.
    await user.click(within(dock()).getByRole('tab', { name: 'Validation' }));
    expect(dock()).toHaveAttribute('data-collapsed', 'false');
    expect(within(dock()).getByTestId('validation-panel')).toBeInTheDocument();
  });

  it('resizes by dragging the top edge or with the arrow keys, within limits', () => {
    act(() => session().setWorkspace('nodeEditor'));
    render(<BottomDock />);
    const handle = screen.getByRole('separator', { name: 'Resize bottom panel' });
    expect(dock()).toHaveStyle({ height: '240px' });
    fireEvent.pointerDown(handle, { clientY: 500, button: 0 });
    fireEvent.pointerMove(window, { clientY: 400 });
    fireEvent.pointerUp(window);
    expect(session().bottomDockHeight).toBe(340);
    expect(dock()).toHaveStyle({ height: '340px' });
    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(session().bottomDockHeight).toBe(324);
    act(() => session().setBottomDockHeight(10_000));
    expect(session().bottomDockHeight).toBe(BOTTOM_DOCK_MAX);
    act(() => session().setBottomDockHeight(0));
    expect(session().bottomDockHeight).toBe(BOTTOM_DOCK_MIN);
  });

  it('asks for a project when none is open', () => {
    act(() => {
      resetStores();
      session().setWorkspace('canvas');
    });
    render(<BottomDock />);
    expect(within(dock()).getByText('Open a project to animate it with keyframes.')).toBeInTheDocument();
  });
});
