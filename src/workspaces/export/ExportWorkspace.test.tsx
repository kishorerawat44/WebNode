import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useDocumentStore } from '../../core/store/documentStore';
import { createFakeBackend, type FakeBackend } from '../../test/fakeBackend';
import { resetStores } from '../../test/resetStores';
import { addElement } from '../../website/elementOps';
import { readZip } from '../../export/zip';
import { ExportWorkspace } from './ExportWorkspace';

let backend: FakeBackend;
vi.mock('../../core/persistence/backend', () => ({ getBackend: () => backend }));
const downloads: { name: string; bytes: Uint8Array }[] = [];
vi.mock('../../core/download', () => ({ downloadBytes: (name: string, bytes: Uint8Array) => downloads.push({ name, bytes }) }));

beforeEach(async () => {
  backend = createFakeBackend();
  resetStores();
  downloads.length = 0;
  await act(async () => {
    await useDocumentStore.getState().createProject('Export Me');
  });
});

describe('export workspace', () => {
  it('blocks an empty site, then exports a valid one (workflow 5)', async () => {
    const user = userEvent.setup();
    render(<ExportWorkspace />);
    await waitFor(() => expect(screen.getByTestId('export-validation')).toHaveTextContent(/no content/));
    expect(screen.getByRole('button', { name: /Export static website/ })).toBeDisabled();

    act(() =>
      useDocumentStore.getState().updateDocument((d) => {
        const s = addElement(d.website.pages[0], 'section', null);
        addElement(d.website.pages[0], 'heading', s.id).props.text = 'Shipped';
      }),
    );
    await waitFor(() => expect(screen.getByRole('button', { name: /Export static website/ })).toBeEnabled());
    const title = screen.getByLabelText('Site title');
    await user.clear(title);
    await user.type(title, 'Launch{Enter}');
    expect(useDocumentStore.getState().document!.exportSettings.siteTitle).toBe('Launch');
    await user.click(screen.getByRole('button', { name: /Export static website/ }));
    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0].name).toBe('export-me-site.zip');
    const files = await readZip(downloads[0].bytes);
    expect(new TextDecoder().decode(files.get('index.html'))).toContain('<title>Launch</title>');
    expect(files.has('runtime.js')).toBe(false); // no 3D section → no runtime
    expect(screen.getByTestId('export-result')).toHaveTextContent('index.html');

    await user.click(screen.getByRole('button', { name: /Export project package/ }));
    await waitFor(() => expect(downloads).toHaveLength(2));
    expect(downloads[1].name).toBe('export-me.nodeweb.zip');
  });
});
