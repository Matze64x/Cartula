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
	await page.getByRole('button', { name: 'Sort and view' }).click();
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
	const picker = page.getByRole('dialog', { name: /^Move/ });
	// (the picker shows the list, notes too; a folder opens, then "Move to …")
	await expect(picker.getByText('Named', { exact: true })).toBeVisible();
	await picker.getByRole('button', { name: 'Target' }).click();
	await picker.getByRole('button', { name: 'Move to Target' }).click();
	await expect(row(page, 'Named')).toHaveCount(0);
	await expect(row(page, 'Target')).toContainText('1');

	await row(page, 'Target').getByRole('button', { name: 'Actions for Target' }).click();
	await page.getByRole('dialog', { name: 'Target' }).getByRole('button', { name: 'Delete folder' }).click();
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

const editNames = (page: Page) => page.getByRole('list', { name: 'Select notes and folders' }).locator('li.row .name').allTextContents();

test.describe('Edit mode', () => {
	test('select several: move them into a folder together, delete them together (with Undo)', async ({ page }) => {
		await newFolder(page, 'Box');
		await page.getByRole('button', { name: 'Back' }).click();
		await writeNote(page, 'one');
		await writeNote(page, 'two');
		await writeNote(page, 'three');
		// (edit mode lists by last change, in whole seconds: the move must come a second after "three",
		// else the two tie and their random ids decide)
		await page.waitForTimeout(1100);
		await page.getByRole('button', { name: 'Edit' }).click();
		await page.getByRole('checkbox', { name: 'Select one' }).check();
		await page.getByRole('checkbox', { name: 'Select two' }).check();
		await expect(page.getByText('2 selected')).toBeVisible();
		await page.getByRole('button', { name: 'Move to…' }).click();
		const picker = page.getByRole('dialog', { name: 'Move 2 items to' });
		await picker.getByRole('button', { name: 'Box' }).click();
		await picker.getByRole('button', { name: 'Move to Box' }).click();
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

	test('↑ and ↓ move a row a place, into and out of an open folder; the list is then in that order (kept after a reload)', async ({ page }) => {
		await newFolder(page, 'Box');
		await page.getByRole('button', { name: 'Back' }).click();
		await writeNote(page, 'A');
		await writeNote(page, 'B');
		await page.getByRole('button', { name: 'Edit' }).click();
		await expect(page.getByText('↑ ↓ change it and sort the list this way')).toBeVisible();
		// (written in the same second or not: start from the order shown)
		const [x, y, z] = (await editNames(page)) as [string, string, string];
		await expect(page.getByRole('button', { name: `Move ${x} up` })).toBeDisabled();
		await expect(page.getByRole('button', { name: `Move ${z} down` })).toBeDisabled();
		await page.getByRole('button', { name: `Move ${z} up` }).click();
		await expect.poll(() => editNames(page)).toEqual([x, z, y]);
		await expect(page.getByRole('status')).toContainText('your own order');
		await expect(page.getByText('↑ ↓ change it and sort the list this way')).toHaveCount(0);

		// a note goes into an open folder (and on, out of it again)
		await page.getByRole('button', { name: 'Done' }).click();
		await page.getByRole('button', { name: 'Edit' }).click();
		await page.getByRole('button', { name: 'Open Box' }).click();
		// (a note right next to the folder: one step takes it in)
		const order = await editNames(page);
		const box = order.indexOf('Box');
		const note = order[box + 1] ?? order[box - 1]!;
		const from = order.indexOf(note);
		await page.getByRole('button', { name: `Move ${note} ${from > box ? 'up' : 'down'}` }).click();
		await expect.poll(async () => (await stored(page)).notes.find((n) => n.text === note)?.folder).toBe((await stored(page)).folders[0]!.id);
		await expect(page.locator('li.row').filter({ has: page.getByText(note, { exact: true }) })).toHaveAttribute('style', /--depth: 1/);
		const inside = page.getByRole('button', { name: `Move ${note} ${from > box ? 'down' : 'up'}` });
		await inside.click();
		await expect.poll(async () => (await stored(page)).notes.find((n) => n.text === note)?.folder).toBeNull();

		const shown = await editNames(page);
		await page.reload();
		await waitForApp(page);
		await expect.poll(() => rowNames(page)).toEqual(shown);
	});
});

test.describe('tree view', () => {
	test('all folders inline: a tap opens or closes a folder (remembered); new notes and folders go into a folder from its menu', async ({ page }) => {
		await newFolder(page, 'Outer');
		await newFolder(page, 'Inner');
		await writeNote(page, 'Deep note');
		await page.getByRole('navigation', { name: 'Folder path' }).getByRole('button', { name: 'Cartula' }).click();
		await page.getByRole('button', { name: 'Sort and view' }).click();
		await page.getByRole('dialog', { name: 'Notes' }).getByRole('radio', { name: 'Tree' }).click();
		await page.getByRole('dialog', { name: 'Notes' }).getByRole('button', { name: 'Close' }).click();
		expect(await rowNames(page)).toEqual(['Outer']);
		await row(page, 'Outer').click();
		await row(page, 'Inner').click();
		expect(await rowNames(page)).toEqual(['Outer', 'Inner', 'Deep note']);
		// (no path: the tree starts at the top)
		await expect(page.getByRole('navigation', { name: 'Folder path' })).toHaveCount(0);
		await page.reload();
		await waitForApp(page);
		expect(await rowNames(page)).toEqual(['Outer', 'Inner', 'Deep note']);

		await row(page, 'Outer').getByRole('button', { name: 'Actions for Outer' }).click();
		await page.getByRole('dialog', { name: 'Outer' }).getByRole('button', { name: 'New note in it' }).click();
		await page.keyboard.insertText('Fresh');
		await expect.poll(async () => (await stored(page)).notes.find((n) => n.text === 'Fresh')?.folder).toBe((await stored(page)).folders.find((f) => f.name === 'Outer')!.id);
		await page.getByRole('button', { name: 'Back' }).click();

		await row(page, 'Outer').click();
		expect(await rowNames(page)).toEqual(['Outer']);
	});

	test('Move to… shows the tree: choose a folder (or the top)', async ({ page }) => {
		await newFolder(page, 'Outer');
		await newFolder(page, 'Inner');
		await page.getByRole('navigation', { name: 'Folder path' }).getByRole('button', { name: 'Cartula' }).click();
		await writeNote(page, 'Mover');
		await page.getByRole('button', { name: 'Sort and view' }).click();
		await page.getByRole('dialog', { name: 'Notes' }).getByRole('radio', { name: 'Tree' }).click();
		await page.getByRole('dialog', { name: 'Notes' }).getByRole('button', { name: 'Close' }).click();
		await row(page, 'Mover').getByRole('button', { name: 'Actions for Mover' }).click();
		await page.getByRole('dialog', { name: 'Mover' }).getByRole('button', { name: 'Move to…' }).click();
		const picker = page.getByRole('dialog', { name: /^Move/ });
		await picker.getByRole('button', { name: 'Open Outer' }).click();
		await picker.getByRole('button', { name: 'Inner', exact: true }).click();
		await picker.getByRole('button', { name: 'Move to Inner' }).click();
		await expect.poll(async () => (await stored(page)).notes[0]!.folder).toBe((await stored(page)).folders.find((f) => f.name === 'Inner')!.id);
	});
});

test('a row’s menu is a small card on a phone too, not the whole screen', async ({ page }) => {
	await writeNote(page, 'Small');
	await row(page, 'Small').getByRole('button', { name: 'Actions for Small' }).click();
	const menu = page.getByRole('dialog', { name: 'Small' });
	await expect(menu).toBeVisible();
	const box = (await menu.boundingBox())!;
	const viewport = page.viewportSize()!;
	expect(box.width).toBeLessThan(viewport.width);
	expect(box.height).toBeLessThan(viewport.height / 2);
});
