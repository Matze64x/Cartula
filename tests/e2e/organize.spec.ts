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
	// (by last edited: the folder on top; the notes' order depends on the second they were written in)
	expect((await rowNames(page))[0]).toBe('Box');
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
	await expect(page.getByRole('navigation', { name: 'Folder path' })).toHaveCount(0);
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

/** Drags a row by its handle to the middle (`at` 0.5) or an edge of another row (or the "up" row) */
async function drag(page: Page, name: string, to: string | 'up', at = 0.5) {
	const handle = page.getByRole('button', { name: `Drag ${name}`, exact: true });
	const target = to === 'up' ? page.locator('li.up') : page.getByRole('listbox', { name: 'x' }).or(page.locator('li.row').filter({ hasText: to }));
	const box = (await target.first().boundingBox())!;
	const y = box.y + box.height * at;
	await handle.evaluate(
		(el, y) => {
			const r = el.getBoundingClientRect();
			const ev = (t: string, cy: number) => new PointerEvent(t, { pointerType: 'touch', pointerId: 6, isPrimary: true, clientX: r.x + 10, clientY: cy, bubbles: true });
			el.dispatchEvent(ev('pointerdown', r.y + r.height / 2));
			el.dispatchEvent(ev('pointermove', (r.y + y) / 2));
			el.dispatchEvent(ev('pointermove', y));
			el.dispatchEvent(ev('pointerup', y));
		},
		y,
	);
}

const editNames = (page: Page) => page.getByRole('list', { name: 'Select notes and folders' }).locator('li.row .name').allTextContents();

test.describe('Edit mode', () => {
	test('select several: move them into a folder together, delete them together (with Undo)', async ({ page }) => {
		await newFolder(page, 'Box');
		await page.getByRole('button', { name: 'Back' }).click();
		await writeNote(page, 'one');
		await writeNote(page, 'two');
		await writeNote(page, 'three');
		await page.getByRole('button', { name: 'Edit' }).click();
		await page.getByRole('checkbox', { name: 'Select one' }).check();
		await page.getByRole('checkbox', { name: 'Select two' }).check();
		await expect(page.getByText('2 selected')).toBeVisible();
		await page.getByRole('button', { name: 'Move to…' }).click();
		await page.getByRole('dialog', { name: 'Move 2 items to' }).getByRole('button', { name: 'Box' }).click();
		await expect.poll(() => editNames(page)).toEqual(['Box', 'three']);

		await page.getByRole('checkbox', { name: 'Select Box' }).check();
		await page.getByRole('checkbox', { name: 'Select three' }).check();
		await page.getByRole('button', { name: 'Delete', exact: true }).click();
		await expect.poll(() => editNames(page)).toEqual([]);
		await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
		await expect.poll(() => editNames(page)).toEqual(['Box', 'three']);
		await page.getByRole('button', { name: 'Done' }).click();
		await expect(row(page, 'Box')).toContainText('2');
	});

	test('dragging a row onto a folder moves it in; the "up" row moves it out again', async ({ page }) => {
		await newFolder(page, 'Box');
		await page.getByRole('button', { name: 'Back' }).click();
		await writeNote(page, 'Loose');
		await page.getByRole('button', { name: 'Edit' }).click();
		await drag(page, 'Loose', 'Box');
		await expect.poll(() => editNames(page)).toEqual(['Box']);
		// (in Edit mode, a folder opens from the list as usual: Done, open it, Edit again)
		await page.getByRole('button', { name: 'Done' }).click();
		await row(page, 'Box').click();
		await page.getByRole('button', { name: 'Edit' }).click();
		await expect.poll(() => editNames(page)).toEqual(['Loose']);
		await drag(page, 'Loose', 'up');
		await expect.poll(() => editNames(page)).toEqual([]);
		await page.getByRole('button', { name: 'Done' }).click();
		await page.getByRole('button', { name: 'Back' }).click();
		await expect(row(page, 'Loose')).toBeVisible();
	});

	test('custom order: dragging between rows changes the order (kept after a reload)', async ({ page }) => {
		await writeNote(page, 'A');
		await writeNote(page, 'B');
		await writeNote(page, 'C');
		await sortBy(page, 'Custom');
		await page.getByRole('button', { name: 'Edit' }).click();
		// (written in the same second or not: start from the order shown)
		const [x, y, z] = (await editNames(page)) as [string, string, string];
		// the last above the first (the top edge of its row)
		await drag(page, z, x, 0.1);
		await expect.poll(() => editNames(page)).toEqual([z, x, y]);
		// the first below the last (its bottom edge)
		await drag(page, z, y, 0.9);
		await expect.poll(() => editNames(page)).toEqual([x, y, z]);
		await page.reload();
		await waitForApp(page);
		await expect.poll(() => rowNames(page)).toEqual([x, y, z]);
	});

	test('without the custom order, dragging between rows does nothing', async ({ page }) => {
		await writeNote(page, 'A');
		await writeNote(page, 'B');
		await page.getByRole('button', { name: 'Edit' }).click();
		const before = await editNames(page);
		await drag(page, before[1]!, before[0]!, 0.1);
		await page.waitForTimeout(300);
		expect(await editNames(page)).toEqual(before);
	});
});
