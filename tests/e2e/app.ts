/** Helpers shared by the end-to-end tests. */
import { expect, test, type FileChooser, type Locator, type Page } from '@playwright/test';
import { makeProfile } from 'keel/test/playwright';

/** The floating + (the empty list has a "New note" button too) */
export const addNote = (page: Page) => page.locator('.adds').getByRole('button', { name: 'New note' });

/**
 * Picks `files` in the file chooser that `open` brings up (the app's hidden file input). Automated
 * Firefox now and then never finishes a file picker (the first stays counted as open, so a second
 * one in the same page never shows) and then ignores the page's next `input.click()`: there, once the
 * app did click the input, the files are set on it directly (as CashGuard's tests do). Anywhere else
 * a missing chooser fails.
 */
export async function chooseFile(page: Page, open: () => Promise<void>, files: Parameters<FileChooser['setFiles']>[0]) {
	const input = page.locator('input[type=file]');
	await input.evaluate((el) => {
		el.dataset['clicked'] = '';
		el.addEventListener('click', () => (el.dataset['clicked'] = 'yes'), { once: true });
	});
	const firefox = test.info().project.name === 'firefox';
	const chooser = page.waitForEvent('filechooser', firefox ? { timeout: 10_000 } : {}).catch(() => null);
	await open();
	const opened = await chooser;
	if (opened) return opened.setFiles(files);
	expect(firefox, 'no file chooser opened').toBe(true);
	await expect(input, 'the app opened no file chooser').toHaveAttribute('data-clicked', 'yes');
	await input.setInputFiles(files);
}

/** Keel's prompt for a profile, shown instead of the list while there's none (a new install) */
export const noProfile = (page: Page) => page.getByRole('region', { name: 'New profile' });

/**
 * Waits until the data is loaded: only then do shortcuts and the file actions work. A new install
 * has no profile (Keel 3141f9a+): by default it makes one (named `profile`, keel/test's makeProfile), so
 * the list is shown; `{ profile: false }` leaves it without (a device that only receives by syncing).
 */
export async function waitForApp(page: Page, { profile = 'Mine' as string | false } = {}) {
	await expect(addNote(page).or(noProfile(page))).toBeVisible();
	if (profile === false) return;
	if (await noProfile(page).isVisible()) await makeProfile(page, profile);
	await expect(addNote(page)).toBeVisible();
}

/** Only what's the dialog's own: Keel's notices move into the topmost open dialog */
export const own = (l: Locator) => l.and(l.page().locator(':not(.notices *)'));

/** The list of the shown folder */
export const list = (page: Page) => page.getByRole('listbox', { name: 'Folder contents' });
export const row = (page: Page, text: string) => list(page).getByRole('option').filter({ hasText: text });

/** The note editor's text area (CodeMirror) */
export const editor = (page: Page) => page.getByRole('textbox', { name: 'Note' });

/** Settings' panes (keel/settings: the dialog opens on a menu of them) */
export type SettingsPane = 'Appearance' | 'Keyboard' | 'Sync' | 'Data' | 'App';

/** Opens Settings and, given one, that pane */
export async function openSettings(page: Page, pane?: SettingsPane) {
	await page.getByRole('button', { name: 'Settings' }).click();
	const dialog = page.getByRole('dialog', { name: 'Settings' });
	await expect(dialog).toBeVisible();
	if (pane) await dialog.getByRole('button', { name: pane, exact: true }).click();
	return dialog;
}

/** In open Settings: back to the menu ("‹ Settings"), then another pane */
export async function switchPane(dialog: Locator, pane: SettingsPane) {
	await dialog.getByRole('button', { name: 'Settings', exact: true }).click();
	await dialog.getByRole('button', { name: pane, exact: true }).click();
}

/** Clicks one of the file actions, which are in Settings → Data (the dialog closes) */
export async function fileAction(page: Page, name: 'Import' | 'Export') {
	const dialog = await openSettings(page, 'Data');
	await dialog.getByRole('button', { name, exact: true }).click();
}

/** The stored working copy, as the app's dev hook gives it */
export function stored(page: Page) {
	return page.evaluate(() => (window as never as { __cartulaTest: { workspace: { data: unknown } } }).__cartulaTest.workspace.data) as Promise<{
		folders: { id: string; name: string; parent: string | null }[];
		notes: { id: string; folder: string | null; name: string | null; text: string }[];
	}>;
}

/** Writes a new note (+, type, back) and waits until it's saved */
export async function writeNote(page: Page, text: string) {
	await addNote(page).click();
	await expect(editor(page)).toBeFocused();
	await page.keyboard.insertText(text);
	await expect.poll(async () => (await stored(page)).notes.some((n) => n.text === text)).toBe(true);
	await page.getByRole('button', { name: 'Back' }).click();
}

/** Creates a folder with the "New folder" button and opens it */
export async function newFolder(page: Page, name: string) {
	await page.getByRole('button', { name: 'New folder', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'New folder' });
	await dialog.getByLabel('Name').fill(name);
	await dialog.getByRole('button', { name: 'Create' }).click();
	await expect(page.getByRole('navigation', { name: 'Folder path' }).locator('[aria-current=page]')).toHaveText(name);
}
