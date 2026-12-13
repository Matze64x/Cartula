/** Automatic, light or dark theme (keel/ui followTheme), and the editor's colors per theme (Settings, per device). */
import { expect, test, type Page } from '@playwright/test';
import { editor, openSettings, waitForApp, addNote } from './app';

const headingColor = (page: Page) => expect.poll(() => editor(page).getByText('# Title', { exact: true }).evaluate((el) => getComputedStyle(el).color));

test.beforeEach(async ({ page }) => {
	await page.goto('/');
	await waitForApp(page);
});

const theme = (page: Page) => page.locator('html');
const storedTheme = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('cartula-settings-v1') ?? '{}') as { theme?: string }).theme);

test('Automatic by default: follows the system’s light or dark mode (the browser bar too); nothing stored', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await expect(theme(page)).toHaveAttribute('data-theme', 'light');
	await page.emulateMedia({ colorScheme: 'dark' });
	await expect(theme(page)).toHaveAttribute('data-theme', 'dark');
	await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', /^#000(000)?$/);
	const settings = await openSettings(page, 'Appearance');
	await expect(settings.getByRole('radio', { name: 'Automatic' })).toBeChecked();
	// another setting changed: the theme still isn't stored (so it isn't a choice)
	await settings.getByRole('button', { name: 'Close' }).click();
	await page.getByRole('button', { name: 'Sort and view' }).click();
	await page.getByRole('dialog', { name: 'Notes' }).getByRole('radio', { name: 'Name' }).click();
	expect(await storedTheme(page)).toBeUndefined();
});

test('Light or Dark overrides the system; the editor takes the theme’s colors; kept after a reload', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'dark' });
	const settings = await openSettings(page, 'Appearance');
	await settings.getByRole('radio', { name: 'Light' }).click();
	await expect(theme(page)).toHaveAttribute('data-theme', 'light');
	await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#f4f5f7');
	await settings.getByRole('button', { name: 'Close' }).click();
	await addNote(page).click();
	await page.keyboard.insertText('# Title');
	await headingColor(page).toBe('rgb(0, 173, 0)');

	await page.reload();
	await waitForApp(page);
	await expect(theme(page)).toHaveAttribute('data-theme', 'light');

	await page.emulateMedia({ colorScheme: 'light' });
	const again = await openSettings(page, 'Appearance');
	await again.getByRole('radio', { name: 'Dark' }).click();
	await expect(theme(page)).toHaveAttribute('data-theme', 'dark');
	await page.reload();
	await waitForApp(page);
	await expect(theme(page)).toHaveAttribute('data-theme', 'dark');

	const third = await openSettings(page, 'Appearance');
	await third.getByRole('radio', { name: 'Automatic' }).click();
	await expect(theme(page)).toHaveAttribute('data-theme', 'light');
	await page.emulateMedia({ colorScheme: 'dark' });
	await expect(theme(page)).toHaveAttribute('data-theme', 'dark');
});

test('Dark stored before Automatic was the default stays Dark', async ({ page }) => {
	await page.evaluate(() => localStorage.setItem('cartula-settings-v1', JSON.stringify({ updates: 'auto', theme: 'dark', view: 'folders' })));
	await page.emulateMedia({ colorScheme: 'light' });
	await page.reload();
	await waitForApp(page);
	await expect(theme(page)).toHaveAttribute('data-theme', 'dark');
	await expect((await openSettings(page, 'Appearance')).getByRole('radio', { name: 'Dark' })).toBeChecked();
});

test('a color changed for one theme stays that theme’s; reset brings back the default', async ({ page }) => {
	await addNote(page).click();
	await page.keyboard.insertText('# Title');
	await page.getByRole('button', { name: 'Back' }).click();
	const settings = await openSettings(page, 'Appearance');
	await settings.getByRole('radio', { name: 'Dark' }).click();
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
	const s2 = await openSettings(page, 'Appearance');
	await s2.getByRole('radio', { name: 'Light' }).click();
	await s2.getByRole('button', { name: 'Close' }).click();
	await page.getByRole('option').first().click();
	await headingColor(page).toBe('rgb(0, 173, 0)');

	// back to dark, reset
	await page.getByRole('button', { name: 'Back' }).click();
	const s3 = await openSettings(page, 'Appearance');
	await s3.getByRole('radio', { name: 'Dark' }).click();
	await s3.getByRole('button', { name: 'Editor colors…' }).click();
	await dialog.getByRole('button', { name: 'Reset all dark colors' }).click();
	await expect(dialog.getByLabel('Heading 1', { exact: true })).toHaveValue('#00ff00');
	expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cartula-settings-v1')!).colors)).toEqual({ dark: {}, light: {} });
});
