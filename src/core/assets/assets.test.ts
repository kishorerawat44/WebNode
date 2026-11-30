import { beforeEach, describe, expect, it, vi } from 'vitest';
import { glbMeta, gltfMeta, inspectAsset, jpegSize, pngSize, sniffFormat, svgSize, webpSize, sha256Hex, AssetFormatError } from './formats';
import { assetUsages, importFiles, removeAssetsFromDocument, replaceAsset } from './assetLibrary';
import { blobStore, resetBlobStoreForTests } from './assetStore';
import { useDocumentStore, resetDocumentStoreForTests } from '../store/documentStore';
import { createFakeBackend, type FakeBackend } from '../../test/fakeBackend';
import { createMesh, createModel } from '../document/factory';

import { glb, jpeg, png, webp } from '../../test/assetFixtures';

let backend: FakeBackend;
vi.mock('../persistence/backend', () => ({ getBackend: () => backend }));

const file = (name: string, bytes: Uint8Array | string) => new File([bytes as BlobPart], name);

describe('format detection and metadata', () => {
  it('sniffs every supported format from content', () => {
    expect(sniffFormat(png(1, 1))).toBe('png');
    expect(sniffFormat(jpeg(1, 1))).toBe('jpeg');
    expect(sniffFormat(webp(1, 1))).toBe('webp');
    expect(sniffFormat(glb({ asset: { version: '2.0' } }))).toBe('glb');
    expect(sniffFormat(new TextEncoder().encode('{"asset":{"version":"2.0"}}'))).toBe('gltf');
    expect(sniffFormat(new TextEncoder().encode('<?xml version="1.0"?>\n<svg width="10" height="10"></svg>'))).toBe('svg');
    expect(sniffFormat(new TextEncoder().encode('hello'))).toBeNull();
  });

  it('reads image dimensions', () => {
    expect(pngSize(png(640, 480))).toEqual({ width: 640, height: 480 });
    expect(jpegSize(jpeg(1920, 1080))).toEqual({ width: 1920, height: 1080 });
    expect(webpSize(webp(300, 200))).toEqual({ width: 300, height: 200 });
    expect(svgSize('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80">')).toEqual({ width: 120, height: 80 });
    expect(svgSize('<svg width="64px" height="32">')).toEqual({ width: 64, height: 32 });
  });

  it('reads GLB / glTF animations and node counts and rejects external references', () => {
    expect(glbMeta(glb({ asset: { version: '2.0' }, nodes: [{}, {}], animations: [{ name: 'Walk' }, {}] }))).toEqual({
      animations: ['Walk', 'Animation 2'],
      nodeCount: 2,
    });
    expect(() => gltfMeta('{"asset":{"version":"2.0"},"buffers":[{"uri":"scene.bin"}]}')).toThrow(/external file/);
    expect(gltfMeta('{"asset":{"version":"2.0"},"buffers":[{"uri":"data:application/octet-stream;base64,AAAA"}]}').nodeCount).toBe(0);
    expect(() => glbMeta(glb({ asset: { version: '1.0' } }))).toThrow(/glTF 1.0/);
  });

  it('rejects mismatched extensions, unknown types, empty and corrupt files with readable messages', () => {
    expect(() => inspectAsset('a.png', jpeg(1, 1))).toThrow(/contains JPEG data/);
    expect(() => inspectAsset('a.exe', png(1, 1))).toThrow(/not supported/);
    expect(() => inspectAsset('a.png', new Uint8Array())).toThrow(/empty/);
    expect(() => inspectAsset('a.glb', new TextEncoder().encode('nope'))).toThrow(AssetFormatError);
    expect(inspectAsset('photo.JPG', jpeg(4, 3))).toMatchObject({ kind: 'image', mime: 'image/jpeg', width: 4, height: 3 });
  });

  it('hashes with SHA-256', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('asset library', () => {
  beforeEach(async () => {
    backend = createFakeBackend();
    resetDocumentStoreForTests();
    resetBlobStoreForTests();
    await useDocumentStore.getState().createProject('Assets');
  });
  const doc = () => useDocumentStore.getState().document!;

  it('imports, stores bytes, dedupes by hash and reports errors per file (one undo step)', async () => {
    const results = await importFiles([
      file('a.png', png(8, 8)),
      file('copy.png', png(8, 8)),
      file('bad.png', 'not a png'),
      file('robot.glb', glb({ asset: { version: '2.0' }, nodes: [{}], animations: [{ name: 'Idle' }] })),
    ]);
    expect(results.map((r) => r.status)).toEqual(['added', 'duplicate', 'error', 'added']);
    expect(doc().assets).toHaveLength(2);
    const [image, model] = doc().assets;
    expect(image).toMatchObject({ kind: 'image', width: 8, height: 8, mime: 'image/png' });
    expect(model).toMatchObject({ kind: 'model', animations: ['Idle'], nodeCount: 1 });
    expect(await blobStore().has(image.hash)).toBe(true);
    useDocumentStore.getState().undo();
    expect(doc().assets).toHaveLength(0);
  });

  it('replace keeps the id, refuses a different kind and drops a missing clip', async () => {
    await importFiles([file('robot.glb', glb({ asset: { version: '2.0' }, animations: [{ name: 'Run' }] }))]);
    const id = doc().assets[0].id;
    const m = createModel(id, 'Robot', 'robot');
    m.model!.animation = 'Run';
    useDocumentStore.getState().updateDocument((d) => void d.scene.objects.push(m));
    expect((await replaceAsset(id, file('x.png', png(1, 1)))).status).toBe('error');
    expect((await replaceAsset(id, file('robot2.glb', glb({ asset: { version: '2.0' }, animations: [{ name: 'Jump' }] })))).status).toBe('added');
    expect(doc().assets[0].id).toBe(id);
    expect(doc().assets[0].animations).toEqual(['Jump']);
    expect(doc().scene.objects[0].model!.animation).toBeNull();
  });

  it('reports usages and removes every reference on delete', async () => {
    await importFiles([file('t.png', png(2, 2)), file('m.glb', glb({ asset: { version: '2.0' } }))]);
    const [tex, mod] = doc().assets;
    const cube = createMesh('box', 'Cube', 'cube');
    cube.material!.map = tex.id;
    cube.material!.normalMap = tex.id;
    useDocumentStore.getState().updateDocument((d) => {
      d.scene.objects.push(cube, createModel(mod.id, 'M', 'm'));
      d.animations.tracks.push({ id: 't', targetId: 'm', property: 'position.x', keyframes: [], visible: true, locked: false });
    });
    expect(assetUsages(doc(), tex.id).map((u) => u.kind)).toEqual(['texture', 'normalMap']);
    const d = structuredClone(doc());
    removeAssetsFromDocument(d, [tex.id, mod.id]);
    expect(d.assets).toEqual([]);
    expect(d.scene.objects.map((o) => o.id)).toEqual(['cube']);
    expect(d.scene.objects[0].material!.map).toBeNull();
    expect(d.animations.tracks).toEqual([]);
  });
});
