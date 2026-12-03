/** Helpers shared by the end-to-end tests. */
import { expect, type Locator, type Page } from '@playwright/test';

/** The floating + (the empty list has a "New note" button too) */
export const addNote = (page: Page) => page.locator('.adds').getByRole('button', { name: 'New note' });

/** Waits until the data is loaded: only then do shortcuts and the file actions work */
export async function waitForApp(page: Page) {
	await expect(addNote(page)).toBeVisible();
}

/** Only what's the dialog's own: Keel's notices move into the topmost open dialog */
export const own = (l: Locator) => l.and(l.page().locator(':not(.notices *)'));

/** The list of the shown folder */
export const list = (page: Page) => page.getByRole('listbox', { name: 'Folder contents' });
export const row = (page: Page, text: string) => list(page).getByRole('option').filter({ hasText: text });

/** The note editor's text area (CodeMirror) */
export const editor = (page: Page) => page.getByRole('textbox', { name: 'Note' });

export async function openSettings(page: Page) {
	await page.getByRole('button', { name: 'Settings' }).click();
	const dialog = page.getByRole('dialog', { name: 'Settings' });
	await expect(dialog).toBeVisible();
	return dialog;
}

/** Clicks one of the file actions, which are in the settings (the dialog closes) */
export async function fileAction(page: Page, name: 'Import' | 'Export' | 'Undo import') {
	const dialog = await openSettings(page);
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
