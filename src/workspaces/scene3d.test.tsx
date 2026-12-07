/**
 * 3D editor and asset UI in jsdom: toolbar add menu and commands, the
 * no-WebGL fallback, outline hierarchy actions, typed object properties
 * (with keyframe buttons), and the asset browser import/delete flow.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useDocumentStore } from '../core/store/documentStore';
import { useSessionStore } from '../core/store/sessionStore';
import { useEditorStore } from '../core/store/editorStore';
import { createFakeBackend, type FakeBackend } from '../test/fakeBackend';
import { resetStores } from '../test/resetStores';
import { resetBlobStoreForTests } from '../core/assets/assetStore';
import { Viewport3D } from './viewport/Viewport3D';
import { OutlinePanel } from './outline/OutlinePanel';
import { PropertiesPanel } from './properties/PropertiesPanel';
import { AssetBrowser } from './assets/AssetBrowser';
import { png, glb } from '../test/assetFixtures';

let backend: FakeBackend;
vi.mock('../core/persistence/backend', () => ({ getBackend: () => backend }));

const docs = () => useDocumentStore.getState();
const objects = () => docs().document!.scene.objects;

beforeEach(async () => {
  backend = createFakeBackend();
  resetStores();
  resetBlobStoreForTests();
  useEditorStore.setState({ time: 0, playing: false, tool: 'translate' });
  await act(async () => {
    await docs().createProject('Scene UI');
  });
});

describe('3D viewport', () => {
  it('shows an honest fallback without WebGL2 and adds objects from the toolbar', async () => {
    const user = userEvent.setup();
    render(<Viewport3D />);
    expect(screen.getByTestId('no-webgl')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Add/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Cube' }));
    await user.click(screen.getByRole('button', { name: /Add/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Cube' }));
    await user.click(screen.getByRole('button', { name: /Add/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Spot Light' }));
    expect(objects().map((o) => o.name)).toEqual(['Cube', 'Cube 2', 'Spot Light']);
    expect(objects()[0].position.y).toBe(0.5);
    expect(useSessionStore.getState().selection).toEqual({ kind: 'object', id: objects()[2].id });

    // Duplicate, group, delete via toolbar and keys.
    await user.click(screen.getByRole('button', { name: 'Duplicate (Ctrl+D)' }));
    expect(objects()).toHaveLength(4);
    const area = screen.getByLabelText('3D viewport');
    act(() => useSessionStore.getState().selectMany('object', [objects()[0].id, objects()[1].id]));
    fireEvent.keyDown(area, { key: 'g', ctrlKey: true });
    const group = objects().find((o) => o.kind === 'group')!;
    expect(objects().filter((o) => o.parent === group.id)).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Ungroup' }));
    expect(objects().some((o) => o.kind === 'group')).toBe(false);
    fireEvent.keyDown(area, { key: 'r' });
    expect(useEditorStore.getState().tool).toBe('rotate');
    act(() => useSessionStore.getState().select({ kind: 'object', id: objects()[0].id }));
    fireEvent.keyDown(area, { key: 'Delete' });
    expect(objects()).toHaveLength(3);
    docs().undo();
    expect(objects()).toHaveLength(4);
  });
});

describe('outline and properties', () => {
  beforeEach(() => {
    act(() => {
      useDocumentStore.getState().updateDocument((d) => {
        d.scene.objects.push(
          { ...structuredClone(objectsTemplate.group) },
          { ...structuredClone(objectsTemplate.cube) },
        );
      });
    });
  });

  it('toolbar Play runs interactions, exposes simulated scroll, and Stop resets', async () => {
    const user = userEvent.setup();
    render(<Viewport3D />);
    expect(screen.queryByLabelText('Simulated scroll')).toBeNull();
    await user.click(screen.getByRole('button', { name: /Play — run animations and interactions/ }));
    expect(useEditorStore.getState().playing).toBe(true);
    const scroll = screen.getByLabelText('Simulated scroll');
    fireEvent.change(scroll, { target: { value: '0.6' } });
    expect(useEditorStore.getState().scrollProgress).toBeCloseTo(0.6);
    expect(screen.getByText('60%')).toBeInTheDocument();
    act(() => useEditorStore.getState().setTime(2));
    await user.click(screen.getByRole('button', { name: 'Stop and reset' }));
    expect(useEditorStore.getState()).toMatchObject({ playing: false, time: 0, scrollProgress: 0 });
  });

  it('outline shows the hierarchy, selects, toggles visibility/lock and renames', async () => {
    const user = userEvent.setup();
    render(<OutlinePanel />);
    const tree = screen.getByRole('tree', { name: 'Scene hierarchy' });
    expect(within(tree).getAllByTestId('outline-object').map((r) => r.textContent)).toEqual(['Group', 'Cube']);
    await user.click(within(tree).getByText('Cube'));
    expect(useSessionStore.getState().selection).toEqual({ kind: 'object', id: 'cube' });
    await user.click(screen.getByRole('button', { name: 'Hide Cube' }));
    expect(objects().find((o) => o.id === 'cube')!.visible).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Lock Cube' }));
    expect(objects().find((o) => o.id === 'cube')!.locked).toBe(true);
    await user.dblClick(within(tree).getByText('Cube'));
    const input = screen.getByLabelText('Object name');
    await user.clear(input);
    await user.type(input, 'Hero box{Enter}');
    expect(objects().find((o) => o.id === 'cube')!.name).toBe('Hero box');
  });

  it('properties edit transform (degrees), material and parent, and add keyframes', async () => {
    const user = userEvent.setup();
    act(() => useSessionStore.getState().select({ kind: 'object', id: 'cube' }));
    render(<PropertiesPanel />);
    expect(screen.getByTestId('object-properties')).toBeInTheDocument();
    const rotY = screen.getByLabelText('Rotation (°) y');
    await user.clear(rotY);
    await user.type(rotY, '90{Enter}');
    expect(objects().find((o) => o.id === 'cube')!.rotation.y).toBeCloseTo(Math.PI / 2);
    const rough = screen.getByLabelText('Roughness');
    await user.clear(rough);
    await user.type(rough, '2{Enter}'); // clamped to 1
    expect(objects().find((o) => o.id === 'cube')!.material!.roughness).toBe(1);
    await user.selectOptions(screen.getByLabelText('Parent'), 'group');
    expect(objects().find((o) => o.id === 'cube')!.parent).toBe('group');
    await user.click(screen.getByRole('button', { name: 'Add keyframe for position.x' }));
    const tracks = docs().document!.animations.tracks;
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({ targetId: 'cube', property: 'position.x' });
    expect(tracks[0].keyframes[0]).toMatchObject({ time: 0, value: 0 });
  });
});

describe('lighting & glow properties', () => {
  beforeEach(() => {
    act(() => docs().updateDocument((d) => void d.scene.objects.push(structuredClone(objectsTemplate.cube))));
  });

  it('scene settings turn glow and soft height fog on with undo', async () => {
    const user = userEvent.setup();
    act(() => useSessionStore.getState().select(null));
    render(<PropertiesPanel />);
    const env = () => docs().document!.scene.environment;
    await user.click(screen.getByLabelText('Glow'));
    expect(env().bloom).toEqual({ strength: 0.8, threshold: 0.8, radius: 0.4 });
    const strength = screen.getByLabelText('Glow strength');
    await user.clear(strength);
    await user.type(strength, '1.5{Enter}');
    expect(env().bloom!.strength).toBe(1.5);
    act(() => docs().undo());
    expect(env().bloom!.strength).toBe(0.8);

    await user.click(screen.getByLabelText('Fog'));
    await user.selectOptions(screen.getByLabelText('Fog type'), 'exp2');
    expect(env().fog).toMatchObject({ mode: 'exp2', density: 0.05 });
    const height = screen.getByLabelText('Height fog');
    await user.clear(height);
    await user.type(height, '0.4{Enter}');
    expect(env().fog!.heightFalloff).toBe(0.4);
    expect(screen.getByLabelText('Fog floor (m)')).toBeInTheDocument();
  });

  it('mesh, plane and area light controls write the lighting fields', async () => {
    const user = userEvent.setup();
    act(() => useSessionStore.getState().select({ kind: 'object', id: 'cube' }));
    const { unmount } = render(<PropertiesPanel />);
    expect(screen.getByLabelText('Lightmap')).toBeInTheDocument();
    expect(screen.queryByLabelText('Reflective')).toBeNull(); // planes only
    await user.selectOptions(screen.getByLabelText('Glow pattern'), 'dots');
    expect(objects().find((o) => o.id === 'cube')!.material!.emissivePattern).toEqual({ kind: 'dots', count: 16, size: 0.4 });
    const repeats = screen.getByLabelText('Repeats');
    await user.clear(repeats);
    await user.type(repeats, '30{Enter}');
    expect(objects().find((o) => o.id === 'cube')!.material!.emissivePattern!.count).toBe(30);
    unmount();

    act(() => {
      docs().updateDocument((d) => {
        const plane = createMesh('plane', 'Floor', 'floor');
        const area = createLight('area', 'Panel', 'panel');
        d.scene.objects.push(plane, area);
      });
      useSessionStore.getState().select({ kind: 'object', id: 'floor' });
    });
    const second = render(<PropertiesPanel />);
    await user.click(screen.getByLabelText('Reflective'));
    expect(objects().find((o) => o.id === 'floor')!.material!.reflection).toEqual({ strength: 0.5, resolution: 512 });
    await user.selectOptions(screen.getByLabelText('Reflection resolution'), '1024');
    expect(objects().find((o) => o.id === 'floor')!.material!.reflection!.resolution).toBe(1024);
    second.unmount();

    act(() => useSessionStore.getState().select({ kind: 'object', id: 'panel' }));
    render(<PropertiesPanel />);
    const width = screen.getByLabelText('Width');
    await user.clear(width);
    await user.type(width, '6{Enter}');
    expect(objects().find((o) => o.id === 'panel')!.light!.width).toBe(6);
    expect(screen.getByRole('button', { name: 'Add keyframe for light.width' })).toBeInTheDocument();
  });
});

describe('asset browser', () => {
  it('imports through the file picker, shows metadata, adds a model and deletes with confirmation', async () => {
    const user = userEvent.setup();
    render(<AssetBrowser />);
    const input = screen.getByTestId('asset-file-input') as HTMLInputElement;
    await user.upload(input, [
      new File([png(16, 9) as BlobPart], 'hero.png', { type: 'image/png' }),
      new File([glb({ asset: { version: '2.0' }, nodes: [{}], animations: [{ name: 'Wave' }] }) as BlobPart], 'bot.glb'),
    ]);
    await waitFor(() => expect(screen.getAllByTestId('asset-card')).toHaveLength(2));
    expect(screen.getByText(/PNG · 33 B · 16×9/)).toBeInTheDocument();
    expect(screen.getByText(/1 nodes · 1 anim/)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search assets'), 'bot');
    expect(screen.getAllByTestId('asset-card')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Add to scene' }));
    expect(objects()[0]).toMatchObject({ kind: 'model', name: 'bot' });
    expect(objects()[0].model!.animation).toBe('Wave');

    await user.click(within(screen.getAllByTestId('asset-card')[0]).getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByTestId('asset-delete-dialog');
    expect(dialog).toHaveTextContent('remove the model object');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(docs().document!.assets).toHaveLength(1);
    expect(objects()).toHaveLength(0);
  });

  it('reports invalid files without adding them', async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<AssetBrowser />);
    await user.upload(screen.getByTestId('asset-file-input') as HTMLInputElement, new File(['nope'], 'fake.png'));
    await waitFor(() => expect(useDocumentStore.getState().document!.assets).toHaveLength(0));
    const { useToastStore } = await import('../core/store/toastStore');
    await waitFor(() => expect(useToastStore.getState().toasts.some((t) => /fake.png/.test(t.message))).toBe(true));
  });
});

import { createGroup, createLight, createMesh } from '../core/document/factory';
const objectsTemplate = {
  group: createGroup('Group', 'group'),
  cube: createMesh('box', 'Cube', 'cube'),
};
