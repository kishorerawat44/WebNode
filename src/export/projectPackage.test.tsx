/**
 * Project package round trip: export `.nodeweb.zip` → wipe local asset
 * bytes → import through the File menu → project opens with a new id and
 * its asset bytes restored; corrupt or non-package files are refused.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createEmptyProject } from '../core/document/factory';
import type { ProjectDocument } from '../core/document/types';
import { blobStore, resetBlobStoreForTests } from '../core/assets/assetStore';
import { sha256Hex } from '../core/assets/formats';
import { useDocumentStore } from '../core/store/documentStore';
import { createFakeBackend, type FakeBackend } from '../test/fakeBackend';
import { resetStores, toastMessages } from '../test/resetStores';
import { png } from '../test/assetFixtures';
import { FileMenu } from '../shell/FileMenu';
import { exportProjectPackage } from './exportSite';
import { importProjectPackage } from './projectPackage';
import { createZip, readZip } from './zip';

let backend: FakeBackend;
vi.mock('../core/persistence/backend', () => ({ getBackend: () => backend }));

async function docWithAsset(): Promise<ProjectDocument> {
  const doc = createEmptyProject('Packed');
  const bytes = png(3, 3);
  const hash = await sha256Hex(bytes);
  await blobStore().put(hash, new Blob([bytes as BlobPart], { type: 'image/png' }));
  doc.assets.push({ id: 'img', name: 'logo.png', kind: 'image', mime: 'image/png', size: bytes.length, hash, createdAt: 1767225600000, width: 3, height: 3 });
  return doc;
}

beforeEach(() => {
  backend = createFakeBackend();
  resetStores();
  resetBlobStoreForTests();
});

describe('project package import', () => {
  it('restores the document (new id) and verified asset bytes', async () => {
    const doc = await docWithAsset();
    const { zip } = await exportProjectPackage(doc);
    resetBlobStoreForTests();
    const r = await importProjectPackage(zip);
    expect(r.doc.meta.id).not.toBe(doc.meta.id);
    expect(r.doc.meta.name).toBe('Packed');
    expect(r).toMatchObject({ restored: 1, missing: [] });
    expect(await blobStore().has(doc.assets[0].hash)).toBe(true);
  });

  it('rejects tampered asset bytes and non-packages', async () => {
    const doc = await docWithAsset();
    const entries = await readZip((await exportProjectPackage(doc)).zip);
    const tampered = await createZip([...entries].map(([path, data]) => ({ path, data: path.startsWith('assets/') ? new Uint8Array([1, 2, 3]) : data })));
    resetBlobStoreForTests();
    const r = await importProjectPackage(tampered);
    expect(r.missing).toEqual(['logo.png']);
    expect(await blobStore().has(doc.assets[0].hash)).toBe(false);
    await expect(importProjectPackage(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow(/Not a valid project package/);
    await expect(importProjectPackage(await createZip([{ path: 'x.txt', data: 'x' }]))).rejects.toThrow(/project\.nodeweb\.json is missing/);
  });

  it('imports through File → Import Project Package and opens the project', async () => {
    const { zip } = await exportProjectPackage(await docWithAsset());
    resetBlobStoreForTests();
    const user = userEvent.setup({ applyAccept: false });
    render(<FileMenu />);
    await user.click(screen.getByRole('button', { name: 'File' }));
    expect(screen.getByRole('menuitem', { name: 'Import Project Package…' })).toBeEnabled();
    await user.upload(screen.getByTestId('package-input'), new File([zip as BlobPart], 'packed.nodeweb.zip', { type: 'application/zip' }));
    await waitFor(() => expect(useDocumentStore.getState().document?.meta.name).toBe('Packed'));
    expect(useDocumentStore.getState().document!.assets).toHaveLength(1);
    expect((await backend.listProjects()).map((p) => p.name)).toContain('Packed');
    expect(toastMessages().join(' ')).toMatch(/Imported “Packed” with 1 asset file/);
    await act(async () => {});
  });
});
