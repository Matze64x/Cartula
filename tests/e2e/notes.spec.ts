/** Writing, reading and organizing notes. */
import { expect, test } from '@playwright/test';
import { editor, list, newFolder, row, stored, waitForApp, writeNote, addNote } from './app';

test.beforeEach(async ({ page }) => {
	await page.goto('/');
	await waitForApp(page);
});

test('+ opens an empty note with the cursor in it; what is typed is saved and named after its first line', async ({ page }) => {
	await addNote(page).click();
	await expect(editor(page)).toBeFocused();
	await page.keyboard.type('# Groceries\nmilk');
	await expect(page.getByRole('heading', { level: 2 })).toHaveText('Groceries');
	await expect.poll(async () => (await stored(page)).notes.map((n) => n.text)).toEqual(['# Groceries\nmilk']);

	await page.getByRole('button', { name: 'Back' }).click();
	await expect(row(page, 'Groceries')).toContainText('milk');
	// saved for good
	await page.reload();
	await waitForApp(page);
	await row(page, 'Groceries').click();
	await expect(editor(page)).toHaveText('# Groceriesmilk');
});

test('a new note left empty is not created', async ({ page }) => {
	await addNote(page).click();
	await expect(editor(page)).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(list(page)).toBeVisible();
	await expect(list(page).getByRole('option')).toHaveCount(0);
	expect((await stored(page)).notes).toEqual([]);
});

test('typing right after leaving is saved (when leaving, not only after the pause)', async ({ page }) => {
	await addNote(page).click();
	await page.keyboard.type('Quick');
	await page.keyboard.press('Escape');
	await expect.poll(async () => (await stored(page)).notes.map((n) => n.text)).toEqual(['Quick']);
	await row(page, 'Quick').click();
	await editor(page).click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type(' and more');
	await page.keyboard.press('Escape');
	await expect.poll(async () => (await stored(page)).notes.map((n) => n.text)).toEqual(['Quick and more']);
	expect((await stored(page)).notes).toHaveLength(1);
});

test('folders: new notes go into the shown one; back goes up', async ({ page }) => {
	await newFolder(page, 'Work');
	await writeNote(page, 'Inside work');
	await expect(row(page, 'Inside work')).toBeVisible();
	await page.getByRole('button', { name: 'Back' }).click();
	await expect(page.getByRole('navigation', { name: 'Folder path' })).toHaveCount(0);
	await expect(row(page, 'Work')).toContainText('1');
	await expect(row(page, 'Inside work')).toHaveCount(0);
	const data = await stored(page);
	expect(data.notes[0]!.folder).toBe(data.folders[0]!.id);
});

test('search finds notes in every folder by their text', async ({ page }) => {
	await writeNote(page, 'Top note\nabout apples');
	await newFolder(page, 'Deep');
	await writeNote(page, 'Deep note\nmore apples here');
	await writeNote(page, 'Pears only');
	await page.getByRole('button', { name: 'Back' }).click();
	await page.getByRole('searchbox', { name: 'Search all notes' }).fill('APPLES');
	const results = page.getByRole('listbox', { name: 'Search results' }).getByRole('option');
	await expect(results).toHaveCount(2);
	await expect(results.filter({ hasText: 'Deep note' })).toContainText('Deep');
});

test('rename, move and delete a note (with undo)', async ({ page }) => {
	await newFolder(page, 'Archive');
	await page.getByRole('button', { name: 'Back' }).click();
	await writeNote(page, 'Some thoughts');
	await row(page, 'Some thoughts').click();

	await page.getByRole('button', { name: 'Note actions' }).click();
	await page.getByRole('button', { name: 'Rename…' }).click();
	const rename = page.getByRole('dialog', { name: 'Rename note' });
	await rename.getByLabel('Name').fill('Thoughts: 2026/12');
	await expect(rename).toContainText('Saved as “Thoughts. 2026-12”');
	await rename.getByRole('button', { name: 'Rename' }).click();
	await expect(page.getByRole('heading', { level: 2 })).toHaveText('Thoughts. 2026-12');

	await page.getByRole('button', { name: 'Note actions' }).click();
	await page.getByRole('button', { name: 'Move to…' }).click();
	const picker = page.getByRole('dialog', { name: /^Move/ });
	await picker.getByRole('button', { name: 'Archive' }).click();
	await picker.getByRole('button', { name: 'Move to Archive' }).click();
	await expect.poll(async () => (await stored(page)).notes[0]!.folder).toBe((await stored(page)).folders[0]!.id);

	await page.getByRole('button', { name: 'Note actions' }).click();
	await page.getByRole('button', { name: 'Delete' }).click();
	await expect(list(page)).toBeVisible();
	await expect.poll(async () => (await stored(page)).notes).toEqual([]);
	// (deleted here: not "on another device")
	await expect(page.getByRole('status')).toContainText('Deleted “Thoughts. 2026-12”.');
	await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
	await expect.poll(async () => (await stored(page)).notes.map((n) => n.name)).toEqual(['Thoughts. 2026-12']);
});

test('deleting a folder with notes: at once, and can be undone', async ({ page }) => {
	await newFolder(page, 'Old');
	await writeNote(page, 'Old note');
	await page.getByRole('button', { name: 'Sort and view' }).click();
	await page.getByRole('button', { name: 'Delete folder' }).click();
	await expect(page.getByRole('navigation', { name: 'Folder path' })).toHaveCount(0);
	expect(await stored(page)).toEqual({ folders: [], notes: [] });
	await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
	await expect(row(page, 'Old')).toBeVisible();
});

test('Markdown is styled in place, after the neovim colors', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'dark' });
	await addNote(page).click();
	await page.keyboard.insertText('# One\n## Two\n- [ ] open\n- [x] done\n*it* **bold** `code`');
	// (the highlighting comes a moment after the text: wait for it)
	const color = (text: string) => expect.poll(() => editor(page).getByText(text, { exact: true }).first().evaluate((el) => getComputedStyle(el).color));
	await color('# One').toBe('rgb(0, 255, 0)');
	await color('## Two').toBe('rgb(255, 0, 255)');
	await color('[ ]').toBe('rgb(255, 0, 0)');
	await color('[x]').toBe('rgb(0, 255, 0)');
	await color('*it*').toBe('rgb(255, 255, 0)');
	await color('**bold**').toBe('rgb(255, 0, 0)');
	await color('`code`').toBe('rgb(255, 136, 0)');
});

test('a change from elsewhere merges into the open note', async ({ page }) => {
	await writeNote(page, 'line one\nline two');
	await row(page, 'line one').click();
	await editor(page).click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('\nline three');
	// another device changed the first line meanwhile (as a sync would)
	await page.evaluate(() => {
		const { workspace } = (window as never as { __cartulaTest: { workspace: { data: { notes: { id: string }[] }; edit(l: string, f: (d: unknown, now: number) => unknown, o: object): Promise<void> } } }).__cartulaTest;
		const id = workspace.data.notes[0]!.id;
		return workspace.edit('remote', (d: unknown) => {
			const data = d as { notes: { id: string; text: string }[] };
			return { ...data, notes: data.notes.map((n) => (n.id === id ? { ...n, text: n.text.replace('line one', 'LINE ONE') } : n)) };
		}, { undoable: false });
	});
	await expect.poll(async () => (await stored(page)).notes[0]!.text).toBe('LINE ONE\nline two\nline three');
	await expect(editor(page)).toHaveText('LINE ONEline twoline three');
});

test('the note and folder menus close with their ×', async ({ page }) => {
	await writeNote(page, 'Some note');
	await row(page, 'Some note').click();
	await page.getByRole('button', { name: 'Note actions' }).click();
	const menu = page.getByRole('dialog', { name: 'Note' });
	await menu.getByRole('button', { name: 'Close' }).click();
	await expect(menu).toBeHidden();
	await page.getByRole('button', { name: 'Back' }).click();
	await page.getByRole('button', { name: 'Sort and view' }).click();
	await page.getByRole('dialog', { name: 'Notes' }).getByRole('button', { name: 'Close' }).click();
	await expect(page.getByRole('dialog', { name: 'Notes' })).toBeHidden();
});

test('the path below the search: back one folder, or straight to any folder on the way', async ({ page }) => {
	await newFolder(page, 'Outer');
	await newFolder(page, 'Inner');
	const path = page.getByRole('navigation', { name: 'Folder path' });
	await expect(path).toHaveText(/Cartula\s*›\s*Outer\s*›\s*Inner/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cartula');
	await path.getByRole('button', { name: 'Back' }).click();
	await expect(path.locator('[aria-current=page]')).toHaveText('Outer');
	await newFolder(page, 'Second');
	await path.getByRole('button', { name: 'Cartula' }).click();
	await expect(path).toHaveCount(0);
	await expect(row(page, 'Outer')).toBeVisible();
});

test('Enter continues a list (an empty item ends it), Backspace removes a marker', async ({ page }) => {
	await addNote(page).click();
	await expect(editor(page)).toBeFocused();
	// (the second Enter on the empty item takes its marker away instead of adding a line)
	await page.keyboard.type('Shopping\n- milk\nbread\n\nDone');
	await expect.poll(async () => (await stored(page)).notes[0]?.text).toBe('Shopping\n- milk\n- bread\nDone');
	await page.keyboard.press('Enter');
	await page.keyboard.type('1. one\n');
	await page.keyboard.press('Backspace');
	await page.keyboard.type('x');
	await expect.poll(async () => (await stored(page)).notes[0]?.text).toBe('Shopping\n- milk\n- bread\nDone\n1. one\nx');
});
