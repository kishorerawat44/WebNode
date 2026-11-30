import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/**
 * Milestone 3.1R E2E: verifies every remediated area against the real
 * production bundle in Chromium (real layout engine, real IndexedDB, real
 * file chooser). Desktop-only behavior (native dialogs, Rust file I/O) is
 * covered by Rust unit tests and the mocked-IPC suite; see the 3.1R report.
 */

/** A minimal valid schema-v1 project file. */
function projectFile(name: string): string {
  return JSON.stringify({
    meta: { id: `doc_${name}`, schemaVersion: 1, name, createdAt: 1, updatedAt: 2, createdBy: 'NODEWEB' },
    website: { sections: [] },
    scene: { objects: [], cameras: [], lights: [], environment: { preset: 'studio', exposure: 1, toneMapping: 'aces' } },
    animations: { tracks: [] },
    effects: { instances: [] },
    nodeGraph: {
      nodes: [{ id: 'n1', type: 'output.page', category: 'output', params: {}, position: { x: 0, y: 0 }, collapsed: false }],
      edges: [{ id: 'e1', source: 'n1', target: 'missing', sourcePort: 'out', targetPort: 'in' }],
    },
  });
}

async function createProject(page: Page, name: string) {
  await page.getByRole('button', { name: /New Project/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New Project' });
  await dialog.getByLabel('Project name').fill(name);
  await dialog.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByTestId('workspace-area')).toContainText('Website Canvas');
}

async function rename(page: Page, name: string) {
  await page.getByRole('button', { name: /Rename project/ }).click();
  const input = page.getByRole('textbox', { name: 'Project name' });
  await input.fill(name);
  await input.press('Enter');
}

const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`no box for ${selector}`);
  return b;
};

test.describe('A — dialog and empty-state sizing', () => {
  test('dialogs use the 24rem container width and readable text', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const description = page.getByText(/Build an interactive, cinematic 3D website/);
    await expect(description).toBeVisible();
    expect((await description.boundingBox())!.width).toBeGreaterThan(400);

    await page.getByRole('button', { name: /New Project/ }).first().click();
    const dialog = await box(page, '[role="dialog"]');
    expect(Math.round(dialog.width)).toBe(384);
    expect(dialog.height).toBeGreaterThan(150);
    const input = await box(page, '#new-project-name');
    expect(input.width).toBeGreaterThan(300);
  });

  test('dialogs shrink with the window and never collapse or overflow', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 420 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'File' })).toBeVisible();
    await page.keyboard.press('Control+n');
    const dialog = await box(page, '[role="dialog"]');
    expect(Math.round(dialog.width)).toBe(360 - 32);
    expect(dialog.x).toBeGreaterThanOrEqual(16);
    expect(dialog.y + dialog.height).toBeLessThanOrEqual(420);
  });

  test('the shell fits the minimum desktop window (1280×800)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.getByText('No projects yet — create your first project.')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    for (const name of ['File', 'Settings', 'Export']) {
      const b = await page.getByRole('button', { name, exact: true }).boundingBox();
      expect(b!.x + b!.width).toBeLessThanOrEqual(1280);
    }
  });
});

test.describe('D — density', () => {
  test('compact density tightens spacing app-wide and persists across reloads', async ({ page }) => {
    await page.goto('/');
    const newProject = page.getByRole('button', { name: 'New Project', exact: true });
    await expect(newProject).toBeVisible();
    const padding = () => newProject.evaluate((el) => getComputedStyle(el).paddingLeft);
    expect(await page.evaluate(() => document.documentElement.dataset.density)).toBe('comfortable');
    expect(await padding()).toBe('12px');
    const dockWidth = (await box(page, 'aside:last-of-type')).width;

    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('radio', { name: /Compact/ }).check();
    await page.getByRole('button', { name: 'Done' }).click();
    expect(await padding()).toBe('10.5px');
    expect((await box(page, 'aside:last-of-type')).width).toBeLessThan(dockWidth);

    await page.reload();
    await expect(newProject).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.dataset.density)).toBe('compact');
    expect(await padding()).toBe('10.5px');
    // Dialog widths are container tokens, unaffected by density.
    await page.keyboard.press('Control+n');
    expect(Math.round((await box(page, '[role="dialog"]')).width)).toBe(384);
  });
});

test.describe('C/G/I — file lifecycle, history and IndexedDB', () => {
  test.beforeEach(async ({ page }) => {
    // Count IndexedDB connections opened by the app.
    await page.addInitScript(() => {
      const original = indexedDB.open.bind(indexedDB);
      (window as unknown as { __idbOpens: number }).__idbOpens = 0;
      indexedDB.open = ((...args: Parameters<IDBFactory['open']>) => {
        (window as unknown as { __idbOpens: number }).__idbOpens += 1;
        return original(...args);
      }) as IDBFactory['open'];
    });
  });

  test('new → rename → undo/redo → save → save as → reload restores both', async ({ page }) => {
    await page.goto('/');
    await createProject(page, 'Lifecycle');
    await expect(page.getByText('All changes saved')).toBeVisible();

    await rename(page, 'Lifecycle v2');
    await expect(page.locator('footer').getByText('Unsaved changes')).toBeVisible();
    await page.getByRole('button', { name: 'Undo (Ctrl+Z)' }).click();
    await expect(page.getByRole('button', { name: /Project name: Lifecycle\./ })).toBeVisible();
    await expect(page.getByText('All changes saved')).toBeVisible();
    await page.keyboard.press('Control+y');
    await expect(page.getByRole('button', { name: /Project name: Lifecycle v2/ })).toBeVisible();

    await page.keyboard.press('Control+s');
    await expect(page.getByText('Project saved')).toBeVisible();
    await expect(page.getByText('All changes saved')).toBeVisible();

    await page.keyboard.press('Control+Shift+S');
    const saveAs = page.getByRole('dialog', { name: 'Save Project As' });
    await saveAs.getByLabel('New project name').fill('Lifecycle copy');
    await saveAs.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Saved as “Lifecycle copy”')).toBeVisible();
    // The only edit was the rename, which Save As folded into the new identity.
    await expect(page.getByRole('button', { name: 'Undo (Ctrl+Z)' })).toBeDisabled();

    expect(await page.evaluate(() => (window as unknown as { __idbOpens: number }).__idbOpens)).toBe(1);

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Lifecycle v2' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Lifecycle copy' })).toBeVisible();
    await page.getByRole('button', { name: /Open project Lifecycle v2/ }).click();
    await expect(page.getByRole('button', { name: /Project name: Lifecycle v2/ })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __idbOpens: number }).__idbOpens)).toBe(1);
  });

  test('Open… imports a project file; a corrupted file explains the problem', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('No projects yet — create your first project.')).toBeVisible();

    let chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Open…' }).first().click();
    await (await chooser).setFiles({ name: 'broken.nodeweb.json', mimeType: 'application/json', buffer: Buffer.from('{"meta": 7') });
    await expect(page.getByText(/broken\.nodeweb\.json” is not a valid NODEWEB project/)).toBeVisible();

    chooser = page.waitForEvent('filechooser');
    await page.keyboard.press('Control+o');
    await (await chooser).setFiles({ name: 'Imported.nodeweb.json', mimeType: 'application/json', buffer: Buffer.from(projectFile('Imported Site')) });
    await expect(page.getByText('Opened “Imported Site”')).toBeVisible();
    await expect(page.getByTestId('workspace-area')).toContainText('Website Canvas');
    // H — the dangling edge in the file is reported, not fatal.
    await expect(page.getByTestId('validation-panel')).toContainText('Connection “e1” target node “missing” does not exist');

    await page.getByRole('button', { name: 'Dashboard' }).click();
    await expect(page.getByTestId('project-counts')).toHaveText('0 objects · 0 sections · 1 node');
  });

  test('unsaved-changes guard: cancel, discard, and closing the page', async ({ page }) => {
    await page.goto('/');
    await createProject(page, 'Guarded');
    await rename(page, 'Guarded edited');

    await page.keyboard.press('Control+n');
    const prompt = page.getByRole('alertdialog', { name: 'Unsaved changes' });
    await expect(prompt).toContainText('“Guarded edited” has unsaved changes');
    await prompt.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('button', { name: 'File' }).click();
    await page.getByRole('menuitem', { name: /Open…/ }).click();
    await expect(prompt).toBeVisible();
    await prompt.getByRole('button', { name: 'Cancel' }).click();

    // Don't Save continues to the New Project dialog; nothing is written yet.
    await page.keyboard.press('Control+n');
    await prompt.getByRole('button', { name: 'Don’t Save' }).click();
    await expect(page.getByRole('dialog', { name: 'New Project' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: /Project name: Guarded edited/ })).toBeVisible();

    let beforeUnload = false;
    page.on('dialog', async (dialog) => {
      if (dialog.type() === 'beforeunload') beforeUnload = true;
      await dialog.dismiss();
    });
    await page.close({ runBeforeUnload: true });
    await expect.poll(() => beforeUnload).toBe(true);
  });
});

test.describe('E — shortcuts respect focus', () => {
  test('typing in the name field: Ctrl+Z edits text, Ctrl+P does not navigate', async ({ page }) => {
    await page.goto('/');
    await createProject(page, 'Keys');
    await rename(page, 'Keys edited');

    await page.getByRole('button', { name: /Rename project/ }).click();
    const input = page.getByRole('textbox', { name: 'Project name' });
    await input.press('End');
    await input.pressSequentially(' more');
    await input.press('Control+z');
    await expect(input).not.toHaveValue('Keys edited more');
    await input.press('Control+p');
    await expect(input).toBeFocused();
    await expect(page.getByTestId('workspace-area')).toContainText('Website Canvas');
    await input.press('Escape');
    await expect(page.getByRole('button', { name: /Project name: Keys edited/ })).toBeVisible();

    // Outside the field, the same keys act on the app.
    await page.keyboard.press('Control+z');
    await expect(page.getByRole('button', { name: /Project name: Keys\./ })).toBeVisible();
    await page.keyboard.press('Control+p');
    await expect(page.getByTestId('workspace-area')).toContainText('Live Preview');
  });

  test('Ctrl+N opens one dialog and it does not come back by itself', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('No projects yet — create your first project.')).toBeVisible();
    await page.keyboard.press('Control+n');
    await page.keyboard.press('Control+n');
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Canvas' }).click();
    await page.getByRole('button', { name: 'Dashboard' }).click();
    await expect(page.getByText('No projects yet — create your first project.')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

test.describe('F/K — bottom dock and labels', () => {
  test('the bottom dock shows the validation panel and never navigates', async ({ page }) => {
    await page.goto('/');
    const dock = page.getByTestId('bottom-dock');
    await expect(dock.getByTestId('validation-panel')).toBeVisible();
    await expect(dock.getByRole('tab')).toHaveCount(0);
    await dock.click();
    await expect(page.getByText('No projects yet — create your first project.')).toBeVisible();
    await expect(page.getByText(/schema v—/)).toHaveCount(0);
    // Real IndexedDB is available in Chromium, so no volatile-storage warning.
    await expect(page.getByTestId('storage-notice')).toHaveCount(0);
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await expect(page.getByText(/viewport3d/)).toHaveCount(0);
  });
});

test.describe('J — content security policy', () => {
  test('the production bundle runs under the shipped Tauri CSP without violations', async ({ page }) => {
    const conf = JSON.parse(readFileSync(resolve(process.cwd(), 'src-tauri/tauri.conf.json'), 'utf8')) as {
      app: { security: { csp: Record<string, string> } };
    };
    const policy = Object.entries(conf.app.security.csp)
      .map(([directive, value]) => `${directive} ${value}`)
      .join('; ');
    expect(policy).toContain("script-src 'self'");
    expect(policy).not.toContain('unsafe');

    await page.route('**/*', async (route) => {
      const response = await route.fetch();
      const headers = { ...response.headers() };
      if (route.request().resourceType() === 'document') headers['content-security-policy'] = policy;
      await route.fulfill({ response, headers });
    });
    await page.addInitScript(() => {
      (window as unknown as { __cspViolations: string[] }).__cspViolations = [];
      document.addEventListener('securitypolicyviolation', (event) => {
        (window as unknown as { __cspViolations: string[] }).__cspViolations.push(
          `${event.violatedDirective} ${event.blockedURI}`,
        );
      });
    });

    await page.goto('/');
    await createProject(page, 'CSP');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('button', { name: 'Dashboard' }).click();
    await expect(page.getByRole('heading', { name: 'CSP' })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __cspViolations: string[] }).__cspViolations)).toEqual([]);

    // Control: the policy is really enforced — an injected inline script is blocked.
    const ran = await page.evaluate(() => {
      const script = document.createElement('script');
      script.textContent = '(window as any).__inlineRan = true;'.replace('(window as any)', 'window');
      document.body.appendChild(script);
      return (window as unknown as { __inlineRan?: boolean }).__inlineRan === true;
    });
    expect(ran).toBe(false);
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __cspViolations: string[] }).__cspViolations))
      .toEqual([expect.stringMatching(/^script-src/)]);
  });
});
