/** Data is always in a profile (Keel 3141f9a+): without one, Keel's NoProfile stands in for the list. */
import { expect, test } from '@playwright/test';
import { makeProfile } from 'keel/test/playwright';
import { addNote, list, noProfile, openSettings, row, waitForApp, writeNote } from './app';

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
