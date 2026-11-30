/**
 * Timeline workspace: transport, settings, adding/selecting/deleting and
 * re-easing keyframes, and keyframe playback through the editor runtime
 * (workflow 4 at the UI level).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useDocumentStore } from '../../core/store/documentStore';
import { useEditorStore } from '../../core/store/editorStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { createMesh } from '../../core/document/factory';
import { createFakeBackend, type FakeBackend } from '../../test/fakeBackend';
import { resetStores } from '../../test/resetStores';
import { editorRuntime } from '../../runtime/editorRuntime';
import { TimelineWorkspace } from './TimelineWorkspace';
import { addKeyframeAt } from './timelineActions';
import { setKeyframe, moveKeyframes } from '../../core/animation/trackOps';

let backend: FakeBackend;
vi.mock('../../core/persistence/backend', () => ({ getBackend: () => backend }));

const docs = () => useDocumentStore.getState();
const anim = () => docs().document!.animations;

beforeEach(async () => {
  backend = createFakeBackend();
  resetStores();
  useEditorStore.setState({ time: 0, playing: false, speed: 1 });
  await act(async () => {
    await docs().createProject('Timeline');
  });
  act(() => docs().updateDocument((d) => void d.scene.objects.push(createMesh('box', 'Cube', 'cube'))));
});

describe('track operations', () => {
  it('creates tracks, replaces keys at the same time, extends duration and clamps moves', () => {
    const d = structuredClone(docs().document!);
    d.animations.duration = 2;
    const a = setKeyframe(d, 'cube', 'position.x', 0, 0)!;
    setKeyframe(d, 'cube', 'position.x', 3, 5);
    expect(d.animations.duration).toBe(3);
    expect(setKeyframe(d, 'cube', 'position.x', 0.001, 2)).toBe(a);
    expect(d.animations.tracks[0].keyframes.map((k) => [k.time, k.value])).toEqual([
      [0, 2],
      [3, 5],
    ]);
    moveKeyframes(d, [a], -1);
    expect(d.animations.tracks[0].keyframes[0].time).toBe(0);
    d.animations.tracks[0].locked = true;
    expect(setKeyframe(d, 'cube', 'position.x', 1, 1)).toBeNull();
    expect(setKeyframe(d, 'missing', 'position.x', 1, 1)).toBeNull();
  });
});

describe('timeline workspace', () => {
  it('controls transport and settings', async () => {
    const user = userEvent.setup();
    render(<TimelineWorkspace />);
    await user.click(screen.getByRole('button', { name: 'Play (Space)' }));
    expect(useEditorStore.getState().playing).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Pause (Space)' }));
    expect(useEditorStore.getState().playing).toBe(false);
    await user.selectOptions(screen.getByLabelText('Playback speed'), '2');
    expect(useEditorStore.getState().speed).toBe(2);
    const dur = screen.getByLabelText('Duration (s)');
    await user.clear(dur);
    await user.type(dur, '8{Enter}');
    expect(anim().duration).toBe(8);
    const loop0 = anim().loop;
    await user.click(screen.getByRole('button', { name: /Loop/ }));
    expect(anim().loop).toBe(!loop0);
    act(() => useEditorStore.getState().setTime(3));
    await user.click(screen.getByRole('button', { name: /Stop/ }));
    expect(useEditorStore.getState().time).toBe(0);
  });

  it('adds keyframes for the selected object, selects, re-eases and deletes them', async () => {
    const user = userEvent.setup();
    act(() => useSessionStore.getState().select({ kind: 'object', id: 'cube' }));
    render(<TimelineWorkspace />);
    await user.selectOptions(screen.getByLabelText('Property to keyframe'), 'position.y');
    await user.click(screen.getByRole('button', { name: /Keyframe “Cube”/ }));
    act(() => useEditorStore.getState().setTime(1));
    await user.click(screen.getByRole('button', { name: /Keyframe “Cube”/ }));
    expect(screen.getAllByTestId('track-row')).toHaveLength(1);
    expect(screen.getByText('Cube · Position Y')).toBeInTheDocument();
    const keys = screen.getAllByTestId('keyframe');
    expect(keys).toHaveLength(2);

    fireEvent.pointerDown(keys[1], { button: 0, clientX: 120 });
    fireEvent.pointerUp(window);
    const k1 = anim().tracks[0].keyframes[1].id;
    expect(useSessionStore.getState().selection).toEqual({ kind: 'keyframe', id: k1 });
    fireEvent.contextMenu(keys[1]);
    await user.click(screen.getByRole('menuitem', { name: 'Easing: Step (hold)' }));
    expect(anim().tracks[0].keyframes[1].interpolation).toBe('step');
    fireEvent.keyDown(screen.getByTestId('timeline'), { key: 'Delete' });
    expect(anim().tracks[0].keyframes).toHaveLength(1);
    docs().undo();
    expect(anim().tracks[0].keyframes).toHaveLength(2);
  });

  it('drags keyframes in frame steps as one undo step', () => {
    act(() => {
      addKeyframeAt('cube', 'position.x', 0, 0);
      addKeyframeAt('cube', 'position.x', 1, 4);
    });
    render(<TimelineWorkspace />);
    const key = screen.getAllByTestId('keyframe')[1];
    fireEvent.pointerDown(key, { button: 0, clientX: 120 });
    fireEvent.pointerMove(window, { clientX: 180 }); // +60px at 120px/s = +0.5s
    fireEvent.pointerMove(window, { clientX: 240 });
    fireEvent.pointerUp(window);
    expect(anim().tracks[0].keyframes[1].time).toBeCloseTo(2);
    act(() => docs().undo());
    expect(anim().tracks[0].keyframes[1].time).toBe(1);
  });

  it('plays keyframes through the editor runtime and stops at the end', () => {
    act(() => {
      docs().updateDocument((d) => {
        d.animations.duration = 1;
        d.animations.loop = false;
      });
      addKeyframeAt('cube', 'position.x', 0, 0);
      addKeyframeAt('cube', 'position.x', 1, 10);
      docs().updateDocument((d) => {
        for (const k of d.animations.tracks[0].keyframes) k.interpolation = 'linear';
      });
    });
    editorRuntime.attach(docs().document);
    useEditorStore.getState().setTime(0.5);
    editorRuntime.invalidate();
    editorRuntime.step(0);
    expect(editorRuntime.overrides.get('cube')?.get('position.x')).toBeCloseTo(5);
    useEditorStore.setState({ playing: true, time: 0 });
    for (let i = 0; i < 12; i++) editorRuntime.step(0.1);
    expect(useEditorStore.getState().playing).toBe(false);
    expect(useEditorStore.getState().time).toBeCloseTo(1);
    expect(editorRuntime.overrides.get('cube')?.get('position.x')).toBeCloseTo(10);
  });

  it('scrubs the ruler and adds a keyframe by double-clicking a lane', () => {
    act(() => {
      addKeyframeAt('cube', 'position.x', 0, 0);
      addKeyframeAt('cube', 'position.x', 2, 4);
      docs().updateDocument((d) => {
        for (const k of d.animations.tracks[0].keyframes) k.interpolation = 'linear';
      });
    });
    render(<TimelineWorkspace />);
    const ruler = screen.getByTestId('timeline-ruler');
    const px = screen.getByTestId('timeline-lanes').getBoundingClientRect().left; // 0 in jsdom
    const zoom = Number((screen.getByLabelText('Timeline zoom') as HTMLInputElement).value);
    fireEvent.pointerDown(ruler, { button: 0, clientX: px + zoom * 0.5 });
    expect(useEditorStore.getState().time).toBeCloseTo(0.5);
    fireEvent.pointerMove(window, { clientX: px + zoom * 1 });
    expect(useEditorStore.getState().time).toBeCloseTo(1);
    fireEvent.pointerUp(window);
    fireEvent.pointerMove(window, { clientX: px + zoom * 1.5 });
    expect(useEditorStore.getState().time).toBeCloseTo(1);

    const lane = screen.getAllByTestId('keyframe')[0].parentElement!;
    fireEvent.doubleClick(lane, { clientX: px + zoom * 1 });
    const keys = anim().tracks[0].keyframes;
    expect(keys).toHaveLength(3);
    expect(keys.find((k) => Math.abs(k.time - 1) < 1e-6)?.value).toBeCloseTo(2);
  });
});
