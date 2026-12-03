/** Organizing the list: sorting, a row's menu (⋯, long press, right click), the add buttons. */
import { expect, test, type Page } from '@playwright/test';
import { list, newFolder, row, stored, waitForApp, writeNote } from './app';

test.beforeEach(async ({ page }) => {
	await page.goto('/');
	await waitForApp(page);
});

const rows = (page: Page) => list(page).getByRole('option');
const rowNames = (page: Page) => rows(page).locator('.name').allTextContents();

async function sortBy(page: Page, by: 'Last edited' | 'Name' | 'Custom', foldersFirst?: boolean) {
	await page.getByRole('button', { name: 'Folder actions' }).click();
	const menu = page.getByRole('dialog', { name: 'Notes' });
	await menu.getByRole('radio', { name: by }).click();
	if (foldersFirst !== undefined) await menu.getByRole('switch', { name: 'Folders on top' }).setChecked(foldersFirst);
	await menu.getByRole('button', { name: 'Close' }).click();
}

test('sorting: by last edited (default, folders on top), by name, folders among the notes; per device', async ({ page }) => {
	await writeNote(page, 'banana');
	await writeNote(page, 'Apple');
	await page.getByRole('button', { name: 'New folder' }).click();
	await page.getByRole('dialog', { name: 'New folder' }).getByLabel('Name').fill('Box');
	await page.getByRole('dialog', { name: 'New folder' }).getByRole('button', { name: 'Create' }).click();
	await page.getByRole('button', { name: 'Back' }).click();
	expect(await rowNames(page)).toEqual(['Box', 'Apple', 'banana']);
	await sortBy(page, 'Name');
	expect(await rowNames(page)).toEqual(['Box', 'Apple', 'banana']);
	await sortBy(page, 'Name', false);
	expect(await rowNames(page)).toEqual(['Apple', 'banana', 'Box']);
	await page.reload();
	await waitForApp(page);
	expect(await rowNames(page)).toEqual(['Apple', 'banana', 'Box']);
});

test('a row’s ⋯: rename, move and delete (with Undo) right from the list', async ({ page }) => {
	await newFolder(page, 'Target');
	await page.getByRole('button', { name: 'Back' }).click();
	await writeNote(page, 'Loose note');
	await row(page, 'Loose note').getByRole('button', { name: 'Actions for Loose note' }).click();
	await page.getByRole('dialog', { name: 'Loose note' }).getByRole('button', { name: 'Rename…' }).click();
	await page.getByRole('dialog', { name: 'Rename note' }).getByLabel('Name').fill('Named');
	await page.getByRole('dialog', { name: 'Rename note' }).getByRole('button', { name: 'Rename' }).click();
	await expect(row(page, 'Named')).toBeVisible();
	// (the ⋯ doesn't open the note)
	await expect(list(page)).toBeVisible();

	await row(page, 'Named').getByRole('button', { name: 'Actions for Named' }).click();
	await page.getByRole('dialog', { name: 'Named' }).getByRole('button', { name: 'Move to…' }).click();
	await page.getByRole('dialog', { name: /^Move/ }).getByRole('button', { name: 'Target' }).click();
	await expect(row(page, 'Named')).toHaveCount(0);
	await expect(row(page, 'Target')).toContainText('1');

	await row(page, 'Target').getByRole('button', { name: 'Actions for Target' }).click();
	await page.getByRole('dialog', { name: 'Target' }).getByRole('button', { name: 'Delete folder' }).click();
	await page.getByRole('dialog', { name: 'Delete folder?' }).getByRole('button', { name: 'Delete' }).click();
	await expect(rows(page)).toHaveCount(0);
	// (still at the top)
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cartula');
	await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
	await expect(row(page, 'Target')).toBeVisible();
	expect((await stored(page)).notes.map((n) => n.name)).toEqual(['Named']);
});

test('a long press (touch) or a right click (mouse) opens a row’s menu, not the row', async ({ page, hasTouch }) => {
	await writeNote(page, 'Hold me');
	if (hasTouch) {
		await row(page, 'Hold me').locator('.row').evaluate(async (el) => {
			const r = el.getBoundingClientRect();
			const ev = (type: string) => new PointerEvent(type, { pointerType: 'touch', pointerId: 9, isPrimary: true, clientX: r.x + 30, clientY: r.y + 10, bubbles: true });
			el.dispatchEvent(ev('pointerdown'));
			await new Promise((resolve) => setTimeout(resolve, 700));
			el.dispatchEvent(ev('pointerup'));
			el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		});
	} else await row(page, 'Hold me').click({ button: 'right' });
	await expect(page.getByRole('dialog', { name: 'Hold me' })).toBeVisible();
	await page.getByRole('dialog', { name: 'Hold me' }).getByRole('button', { name: 'Delete' }).click();
	await expect(rows(page)).toHaveCount(0);
	await expect(list(page)).toBeVisible();
});
