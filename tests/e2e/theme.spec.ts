/** Dark or light theme, and the editor's colors per theme (Settings, per device). */
import { expect, test, type Page } from '@playwright/test';
import { editor, openSettings, waitForApp } from './app';

const headingColor = (page: Page) => expect.poll(() => editor(page).getByText('# Title', { exact: true }).evaluate((el) => getComputedStyle(el).color));

test.beforeEach(async ({ page }) => {
	await page.goto('/');
	await waitForApp(page);
});

test('light, dark or automatic; the editor takes the theme’s colors; kept after a reload', async ({ page }) => {
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	const settings = await openSettings(page);
	await settings.getByRole('radio', { name: 'Light' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
	await settings.getByRole('button', { name: 'Close' }).click();
	await page.getByRole('button', { name: 'New note' }).click();
	await page.keyboard.insertText('# Title');
	await headingColor(page).toBe('rgb(0, 173, 0)');
	expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe('rgb(255, 255, 255)');

	await page.reload();
	await waitForApp(page);
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

	await page.emulateMedia({ colorScheme: 'dark' });
	const again = await openSettings(page);
	await again.getByRole('radio', { name: 'Automatic' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await page.emulateMedia({ colorScheme: 'light' });
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('a color changed for one theme stays that theme’s; reset brings back the default', async ({ page }) => {
	await page.getByRole('button', { name: 'New note' }).click();
	await page.keyboard.insertText('# Title');
	await page.getByRole('button', { name: 'Back' }).click();
	const settings = await openSettings(page);
	await settings.getByRole('button', { name: 'Editor colors…' }).click();
	const dialog = page.getByRole('dialog', { name: 'Editor colors' });
	await expect(dialog.getByRole('radio', { name: 'Dark' })).toBeChecked();
	await dialog.getByLabel('Heading 1', { exact: true }).fill('#123456');
	await expect(dialog.getByRole('button', { name: 'Reset Heading 1' })).toBeEnabled();
	await dialog.getByRole('button', { name: 'Done' }).click();
	await settings.getByRole('button', { name: 'Close' }).click();
	await page.getByRole('option').first().click();
	await headingColor(page).toBe('rgb(18, 52, 86)');

	// the light theme keeps its own
	await page.getByRole('button', { name: 'Back' }).click();
	const s2 = await openSettings(page);
	await s2.getByRole('radio', { name: 'Light' }).click();
	await s2.getByRole('button', { name: 'Close' }).click();
	await page.getByRole('option').first().click();
	await headingColor(page).toBe('rgb(0, 173, 0)');

	// back to dark, reset
	await page.getByRole('button', { name: 'Back' }).click();
	const s3 = await openSettings(page);
	await s3.getByRole('radio', { name: 'Dark' }).click();
	await s3.getByRole('button', { name: 'Editor colors…' }).click();
	await dialog.getByRole('button', { name: 'Reset all dark colors' }).click();
	await expect(dialog.getByLabel('Heading 1', { exact: true })).toHaveValue('#00ff00');
	expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cartula-settings-v1')!).colors)).toEqual({ dark: {}, light: {} });
});
