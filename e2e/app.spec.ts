import { expect, test } from '@playwright/test';

/**
 * Milestone 3.1 E2E smoke: the app launches, the dashboard works,
 * projects create/save/reopen with data intact (Phase 3 exit criteria).
 */
test.describe('NODEWEB application foundation', () => {
  test('launches and shows the dashboard', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('NODEWEB', { exact: true })).toBeVisible();
    await expect(page.getByText('No projects yet — create your first project.')).toBeVisible();
  });

  test('creates a project, saves it, and reopens it', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('No projects yet — create your first project.')).toBeVisible();

    // Create a project through the dialog.
    await page.getByRole('button', { name: /New Project/ }).click();
    const dialog = page.getByRole('dialog', { name: 'New Project' });
    await dialog.getByLabel(/Project name/).fill('E2E Project');
    await dialog.getByRole('button', { name: 'Create', exact: true }).click();

    // The new project opens on the website canvas (empty state).
    await expect(page.getByTestId('workspace-area')).toContainText('Website Canvas');
    await expect(page.locator('header').getByText('E2E Project')).toBeVisible();

    // Save with Ctrl+S and confirm the success toast.
    await page.keyboard.press('Control+s');
    await expect(page.getByText('Project saved')).toBeVisible();
    await expect(page.getByText('All changes saved')).toBeVisible();

    // Back to the dashboard — the stored project is listed.
    await page.getByRole('button', { name: 'Dashboard' }).click();
    await expect(page.getByRole('heading', { name: 'E2E Project' })).toBeVisible();

    // Open the project again — the document round-trips through storage.
    await page.getByRole('button', { name: /Open project E2E Project/ }).click();
    await expect(page.getByTestId('workspace-area')).toContainText('Website Canvas');
    await expect(page.locator('header').getByText('E2E Project')).toBeVisible();
  });

  test('switches workspaces and honors shortcuts', async ({ page }) => {
    await page.goto('/');

    await page.getByRole('button', { name: /^Nodes$/ }).click();
    await expect(page.getByTestId('workspace-area')).toContainText('Node Editor');

    await page.keyboard.press('Control+Shift+g');
    await expect(page.getByTestId('workspace-area')).toContainText('Node Editor');

    await page.keyboard.press('Control+e');
    await expect(page.getByTestId('workspace-area')).toContainText('Website Export');
  });
});
