/** Data is always in a profile (Keel 3141f9a+): without one, Keel's NoProfile stands in for the list. */
import { expect, test, type Page } from '@playwright/test';
import { makeProfile } from 'keel/test/playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { addNote, fileAction, list, noProfile, openSettings, row, waitForApp, writeNote } from './app';

const FIXTURE = readFileSync(fileURLToPath(new URL('../fixtures/example.json', import.meta.url)));

interface TestWorkspace {
	dataset: { id: string; name: string } | null;
	profiles: { pid: string; current: boolean; dataset: { name: string } | null }[];
	createProfile(name: string): Promise<string>;
	switchProfile(pid: string): Promise<void>;
}
const dataset = (page: Page) => page.evaluate(() => (window as never as { __cartulaTest: { workspace: TestWorkspace } }).__cartulaTest.workspace.dataset);
/** The profiles' names, the shown one marked */
const names = (page: Page) => page.evaluate(() => (window as never as { __cartulaTest: { workspace: TestWorkspace } }).__cartulaTest.workspace.profiles.map((p) => `${p.dataset?.name}${p.current ? ' (shown)' : ''}`));

/** Picks a file named `name` (the example's notes) for Import; returns the dialog */
async function chooseImport(page: Page, name: string) {
	const chooser = page.waitForEvent('filechooser');
	await fileAction(page, 'Import');
	await (await chooser).setFiles({ name, mimeType: 'application/json', buffer: FIXTURE });
	return page.getByRole('dialog', { name: `Import “${name}”` });
}

test('a new install asks for a profile first; nothing can be added until there is one', async ({ page }) => {
	await page.goto('/');
	await waitForApp(page, { profile: false });
	await expect(noProfile(page)).toBeVisible();
	await expect(list(page)).toBeHidden();
	await expect(addNote(page)).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'New folder', exact: true })).toHaveCount(0);
	// (the shortcut for a new note does nothing either)
	await page.locator('body').click();
	await page.keyboard.press('n');
	await expect(noProfile(page)).toBeVisible();
	await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);

	await makeProfile(page, 'Notes');
	await expect(list(page)).toBeVisible();
	await writeNote(page, 'First');
	await expect(row(page, 'First')).toBeVisible();
});

test('deleting the last profile in Edit mode: back to the prompt, and a new profile starts out of Edit mode', async ({ page }) => {
	await page.goto('/');
	await waitForApp(page);
	await writeNote(page, 'Soon gone');
	await page.getByRole('button', { name: 'Edit' }).click();
	await expect(page.getByText('Select notes and folders')).toBeVisible();

	const settings = await openSettings(page, 'Data');
	await settings.getByRole('button', { name: 'Delete…' }).click();
	await page.getByRole('dialog', { name: 'Delete “Mine”?' }).getByRole('button', { name: 'Delete', exact: true }).click();
	await page.keyboard.press('Escape');
	await expect(noProfile(page)).toBeVisible();
	await expect(page.getByText('Select notes and folders')).toBeHidden();

	await makeProfile(page, 'Fresh');
	await expect(list(page)).toBeVisible();
	await expect(row(page, 'Soon gone')).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();
	await expect(addNote(page)).toBeVisible();
});

test('a profile’s backup file (named by its data set id) imports into that profile; one of a deleted profile into a new one', async ({ page }) => {
	await page.goto('/');
	await waitForApp(page);
	const mine = (await dataset(page))!.id.slice(0, 12);
	await page.evaluate(async () => {
		const w = (window as never as { __cartulaTest: { workspace: TestWorkspace } }).__cartulaTest.workspace;
		await w.switchProfile(await w.createProfile('Other'));
	});
	await expect.poll(() => names(page)).toEqual(['Mine', 'Other (shown)']);

	let dialog = await chooseImport(page, `cartula-backup (${mine}).json`);
	await expect(dialog).toContainText('Into “Mine”');
	await dialog.getByRole('button', { name: 'Import' }).click();
	await expect(row(page, 'Shopping')).toBeVisible();
	await expect.poll(() => names(page)).toEqual(['Mine (shown)', 'Other']);

	dialog = await chooseImport(page, 'cartula-backup (aaaaaaaaaaaa).json');
	await expect(dialog).toContainText('Into a new profile “Imported”');
	await dialog.getByRole('button', { name: 'Import' }).click();
	await expect(row(page, 'Shopping')).toBeVisible();
	await expect.poll(() => names(page)).toEqual(['Mine', 'Other', 'Imported (shown)']);

	// (an export goes into the profile shown, without saying so)
	dialog = await chooseImport(page, 'cartula.json');
	await expect(dialog).toContainText('Nothing new');
	await expect(dialog).not.toContainText('Into');
});
