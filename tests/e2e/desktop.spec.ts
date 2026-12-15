/**
 * The desktop app's files (import, export, the backup file), run in a normal browser against a
 * fake Tauri backend: an in-memory "disk" (kept in sessionStorage, so it survives reloads like a
 * real disk), file dialogs that return a configured path, and a window whose closing the test
 * requests like the user would. Matches @tauri-apps/api 2.x's IPC (invoke, transformCallback,
 * plugin:event|listen, plugin:dialog|open/save/message, plugin:window|destroy).
 */
import { expect, test, type Page } from '@playwright/test';
import { editor, fileAction, switchPane, list, openSettings, row, stored, waitForApp, writeNote, addNote } from './app';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FIXTURE = readFileSync(fileURLToPath(new URL('../fixtures/example.json', import.meta.url)), 'utf8');
const FILE = '/home/user/Sync/cartula.json';
const BACKUP = '/home/user/Backups/cartula-backup.json';

interface Fake {
	disk: Record<string, string>;
	writes: string[];
	dialogPath: string | null;
	/** How many file dialogs were shown */
	dialogs: number;
	failWrites: boolean;
	destroyed: boolean;
	/** The answer to the next "replace?" question */
	replace: boolean;
	asked: string[];
	/** keel-settings.json (null: none yet), and what the app wrote to it */
	keelSettings: string | null;
	keelSettingsWrites: string[];
	/** An installed copy that updates itself (Settings → App then has the Updates choice) */
	updater: boolean;
	fire(event: string): void;
	save(): void;
}

async function installFakeTauri(page: Page) {
	await page.addInitScript(
		({ file, content }) => {
			const stored = sessionStorage.getItem('fake');
			const callbacks: Record<number, (payload: unknown) => void> = {};
			const listeners = new Map<number, string>();
			let nextId = 1;
			const fake = {
				disk: { [file]: content } as Record<string, string>,
				writes: [] as string[],
				dialogPath: file as string | null,
				dialogs: 0,
				failWrites: false,
				destroyed: false,
				replace: true,
				asked: [] as string[],
				keelSettings: null as string | null,
				keelSettingsWrites: [] as string[],
				updater: false,
				...(stored ? JSON.parse(stored) : {}),
				fire: (event: string) => listeners.forEach((name, id) => name === event && callbacks[id]?.({ event, id, payload: null })),
				save: () => sessionStorage.setItem('fake', JSON.stringify(fake)),
			};
			const commands: Record<string, (args: Record<string, unknown>) => unknown> = {
				'plugin:dialog|open': () => (fake.dialogs++, fake.save(), fake.dialogPath),
				'plugin:dialog|save': () => (fake.dialogs++, fake.save(), fake.dialogPath),
				// `ask` (Yes/No buttons)
				'plugin:dialog|message': ({ message }) => {
					fake.asked.push(message as string);
					fake.save();
					return fake.replace ? 'Yes' : 'No';
				},
				file_exists: ({ path }) => fake.disk[path as string] !== undefined,
				read_file: ({ path }) => {
					const text = fake.disk[path as string];
					if (text === undefined) throw `Can't read ${path}: No such file or directory`;
					return text;
				},
				write_file: ({ path, contents }) => {
					if (fake.failWrites) throw `Can't write ${path}: No space left on device`;
					fake.disk[path as string] = contents as string;
					fake.writes.push(path as string);
					fake.save();
				},
				keel_settings_read: () => fake.keelSettings,
				keel_settings_write: ({ text }) => {
					fake.keelSettings = text as string;
					fake.keelSettingsWrites.push(text as string);
					fake.save();
				},
				updater_status: () => {
					if (!fake.updater) throw 'unknown command updater_status';
					return { mode: 'installed', version: '2026.1211.1', problem: null };
				},
				updater_check: () => null,
				updater_install_on_exit: () => undefined,
				data_location: () => ['/home/me/Cartula-data', true],
				'plugin:event|listen': ({ event, handler }) => (listeners.set(handler as number, event as string), handler),
				'plugin:event|unlisten': ({ eventId }) => void listeners.delete(eventId as number),
				'plugin:window|destroy': () => {
					fake.destroyed = true;
					fake.save();
				},
			};
			Object.assign(window, {
				fake,
				__TAURI_INTERNALS__: {
					metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
					invoke: async (cmd: string, args: Record<string, unknown>) => {
						const command = commands[cmd];
						if (!command) throw `unknown command ${cmd}`;
						return command(args);
					},
					transformCallback: (callback: (payload: unknown) => void) => {
						const id = nextId++;
						callbacks[id] = callback;
						return id;
					},
				},
				__TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => undefined },
			});
		},
		{ file: FILE, content: FIXTURE },
	);
}

/** Runs `change` on the fake (in the page) and saves it */
async function onFake(page: Page, change: string, arg: unknown = null) {
	await page.evaluate(
		({ change, arg }) => {
			const fake = (window as unknown as { fake: Fake }).fake;
			new Function('fake', 'arg', change)(fake, arg);
			fake.save();
		},
		{ change, arg },
	);
}
const fakeState = (page: Page) => page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { fake: Fake }).fake)) as Fake);
/** How many notes a file on the fake disk has (null: no such file) */
const notesIn = async (page: Page, path: string) => {
	const text = (await fakeState(page)).disk[path];
	return text === undefined ? null : (JSON.parse(text) as { notes: unknown[] }).notes.length;
};
/** How many notes the app has */
const notes = async (page: Page) => (await stored(page)).notes.length;

async function importFile(page: Page) {
	await fileAction(page, 'Import');
	const dialog = page.getByRole('dialog', { name: 'Import “cartula.json”' });
	await dialog.getByRole('button', { name: 'Import' }).click();
	await expect(dialog).toBeHidden();
	await expect(row(page, 'Shopping')).toBeVisible();
	await expect.poll(() => notes(page)).toBe(3);
}

/** The shown profile's backup file: the chosen path with its data set id (Keel 51ff5f3+) */
async function backupFile(page: Page) {
	const id = await page.evaluate(() => (window as never as { __cartulaTest: { workspace: { dataset: { id: string } | null } } }).__cartulaTest.workspace.dataset?.id);
	return BACKUP.replace(/\.json$/, ` (${id!.slice(0, 12)}).json`);
}

/** Chooses BACKUP as the backup file; returns the shown profile's file */
async function chooseBackup(page: Page) {
	await onFake(page, 'fake.dialogPath = arg', BACKUP);
	await openSettings(page, 'Data');
	await page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: 'Choose…' }).click();
	const file = await backupFile(page);
	await expect(page.getByRole('dialog', { name: 'Settings' })).toContainText(file);
	await page.keyboard.press('Escape');
	return file;
}


test.skip(({ hasTouch }) => hasTouch === true, 'the desktop app');

test.beforeEach(async ({ page }) => {
	await installFakeTauri(page);
	await page.goto('/');
	await waitForApp(page);
});

test('Keel’s settings: the first start with them writes keel-settings.json from the app’s stored settings', async ({ page }) => {
	// as an older version left it: the choices only in the app's settings, no keel-settings.json
	await onFake(page, 'fake.keelSettings = null; fake.keelSettingsWrites = []; fake.updater = true');
	await page.evaluate((backup) => localStorage.setItem('cartula-settings-v1', JSON.stringify({ updates: 'ask', backupPath: backup })), BACKUP);
	await page.reload();
	await waitForApp(page);
	await expect.poll(async () => (await fakeState(page)).keelSettingsWrites).toEqual([JSON.stringify({ updates: 'ask', backupPath: BACKUP })]);
	const settings = await openSettings(page, 'App');
	await expect(settings.getByRole('radiogroup', { name: 'Updates' }).getByRole('radio', { name: 'Manual' })).toBeChecked();
	await switchPane(settings, 'Data');
	await expect(settings).toContainText(await backupFile(page));
});

test('Keel’s settings: what Keel changed in keel-settings.json while the app was closed wins', async ({ page }) => {
	await page.evaluate((backup) => localStorage.setItem('cartula-settings-v1', JSON.stringify({ updates: 'auto', backupPath: backup })), BACKUP);
	await onFake(page, 'fake.keelSettings = arg; fake.keelSettingsWrites = []; fake.updater = true', JSON.stringify({ updates: 'ask', backupPath: null }));
	await page.reload();
	await waitForApp(page);
	const settings = await openSettings(page, 'Data');
	await expect(settings.getByRole('button', { name: 'Choose…' })).toBeVisible();
	await expect(settings).not.toContainText(BACKUP);
	await switchPane(settings, 'App');
	await expect(settings.getByRole('radiogroup', { name: 'Updates' }).getByRole('radio', { name: 'Manual' })).toBeChecked();
	// and the app's own settings follow
	expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cartula-settings-v1')!) as unknown)).toMatchObject({ updates: 'ask' });
	expect((await fakeState(page)).keelSettingsWrites).toEqual([]);

	// a change here goes to the file
	await settings.getByRole('radiogroup', { name: 'Updates' }).getByRole('radio', { name: 'Automatic' }).click();
	await expect.poll(async () => JSON.parse((await fakeState(page)).keelSettings!) as unknown).toEqual({ updates: 'auto', backupPath: null });
});

test('import with a preview, and export where the user chooses', async ({ page }) => {
	await importFile(page);
	await expect(page.getByRole('button', { name: 'Undo import' })).toBeVisible();
	await page.keyboard.press('Escape');

	await writeNote(page, 'Added on the desktop');
	await onFake(page, 'fake.dialogPath = arg', '/home/user/export');
	await fileAction(page, 'Export');
	await expect(page.getByRole('status')).toContainText('Exported.');
	// the extension is added
	expect(await notesIn(page, '/home/user/export.json')).toBe(4);
});

test('after an import, "Imported." offers Undo import; dismissed, the import stays (also after a restart)', async ({ page }) => {
	await importFile(page);
	const banner = page.getByRole('status').filter({ hasText: 'Imported.' });
	await banner.getByRole('button', { name: 'Undo import' }).click();
	await expect.poll(() => notes(page)).toBe(0);
	await expect(banner).toHaveCount(0);

	await importFile(page);
	await banner.getByRole('button', { name: 'Dismiss' }).click();
	await expect(banner).toHaveCount(0);
	await page.reload();
	await waitForApp(page);
	await expect(row(page, 'Shopping')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Undo import' })).toHaveCount(0);
});

test('a canceled dialog changes nothing', async ({ page }) => {
	await onFake(page, 'fake.dialogPath = null');
	await fileAction(page, 'Import');
	await fileAction(page, 'Export');
	// (both dialogs were shown and answered, and nothing followed)
	await expect.poll(async () => (await fakeState(page)).dialogs).toBe(2);
	await expect(page.getByRole('dialog')).toBeHidden();
	expect((await fakeState(page)).writes).toEqual([]);
});

test('the backup file: written when chosen, after changes, and when the window closes', async ({ page }) => {
	await importFile(page);
	const backup = await chooseBackup(page);
	// written right away
	expect(await notesIn(page, backup)).toBe(3);

	// a few seconds after a change
	await writeNote(page, 'First');
	expect(await notesIn(page, backup)).toBe(3);
	await expect.poll(() => notesIn(page, backup), { timeout: 8000 }).toBe(4);

	// closing writes a pending backup at once, then closes the window
	await writeNote(page, 'Second');
	await page.evaluate(() => (window as unknown as { fake: Fake }).fake.fire('tauri://close-requested'));
	await expect.poll(async () => (await fakeState(page)).destroyed).toBe(true);
	expect(await notesIn(page, backup)).toBe(5);
	// the original file was only read
	expect((await fakeState(page)).writes.filter((p) => p === FILE)).toEqual([]);
});

test('a failing backup shows, and the next change tries again', async ({ page }) => {
	await importFile(page);
	const backup = await chooseBackup(page);
	await onFake(page, 'fake.failWrites = true');
	await writeNote(page, 'Not backed up yet');
	await expect(page.getByRole('alert')).toContainText("The backup file couldn't be written: Can't write", { timeout: 8000 });

	// it stays until dismissed or fixed
	await page.waitForTimeout(6500);
	await expect(page.getByRole('alert')).toBeVisible();
	await page.getByRole('alert').getByRole('button', { name: 'Dismiss' }).click();
	await expect(page.getByRole('alert')).toBeHidden();
	await writeNote(page, 'Still not backed up');
	await expect(page.getByRole('alert')).toBeVisible({ timeout: 8000 });

	await onFake(page, 'fake.failWrites = false');
	await writeNote(page, 'Backed up again');
	await expect(page.getByRole('alert')).toBeHidden({ timeout: 8000 });
	expect(await notesIn(page, backup)).toBe(6);
});

test('changes made before restarting are backed up after the restart', async ({ page }) => {
	await importFile(page);
	const backup = await chooseBackup(page);
	await onFake(page, 'fake.failWrites = true');
	await writeNote(page, 'Typed, then the app was gone');
	await onFake(page, 'fake.failWrites = false');
	await page.reload();
	await expect.poll(() => notesIn(page, backup), { timeout: 8000 }).toBe(4);
});

test('deleting the only profile leaves the backup file as it was', async ({ page }) => {
	// (waits on purpose: the backup is written seconds after a change)
	test.slow();
	await importFile(page);
	const backup = await chooseBackup(page);
	expect(await notesIn(page, backup)).toBe(3);
	await openSettings(page, 'Data');
	await page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: 'Delete…' }).click();
	const confirm = page.getByRole('dialog', { name: /^Delete / });
	await expect(confirm).toContainText('Its backup file stays');
	await confirm.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(list(page).getByRole('option')).toHaveCount(0);
	// not even after a while, on closing, or after a restart
	await page.waitForTimeout(3500);
	await page.reload();
	await waitForApp(page);
	await page.waitForTimeout(3500);
	expect(await notesIn(page, backup)).toBe(3);
	// the next change is backed up as usual, into the new profile's file
	await writeNote(page, 'Starting over');
	const next = await backupFile(page);
	expect(next).not.toBe(backup);
	await expect.poll(() => notesIn(page, next), { timeout: 8000 }).toBe(1);
	expect(await notesIn(page, backup)).toBe(3);
});

test('the backup can be turned off', async ({ page }) => {
	await importFile(page);
	await chooseBackup(page);
	const settings = await openSettings(page, 'Data');
	await settings.getByRole('button', { name: 'Turn off' }).click();
	await expect(settings.getByRole('button', { name: 'Choose…' })).toBeVisible();
	await page.keyboard.press('Escape');
	const writes = (await fakeState(page)).writes.length;
	await writeNote(page, 'Not backed up');
	// (the backup would be written 3 s after the change)
	await page.waitForTimeout(4500);
	expect((await fakeState(page)).writes.length).toBe(writes);
});

test('the settings say where the app keeps its data', async ({ page }) => {
	await openSettings(page, 'Data');
	await expect(page.getByRole('dialog')).toContainText('Data folder (portable)');
	await expect(page.getByRole('dialog')).toContainText('/home/me/Cartula-data');
});

test('a backup is no export: importing the exported file later keeps the changes made since', async ({ page }) => {
	await importFile(page);
	const backup = await chooseBackup(page);
	await writeNote(page, 'Exported to the phone');
	await onFake(page, 'fake.dialogPath = arg', '/home/user/Sync/phone.json');
	await fileAction(page, 'Export');
	await expect(page.getByRole('status')).toContainText('Exported.');

	await writeNote(page, 'Only on the desktop');
	await expect.poll(() => notesIn(page, backup), { timeout: 8000 }).toBe(5);
	// the phone's file comes back unchanged
	await fileAction(page, 'Import');
	const dialog = page.getByRole('dialog', { name: 'Import “phone.json”' });
	await expect(dialog).toContainText('Nothing new');
	await dialog.getByRole('button', { name: 'Import' }).click();
	await expect(dialog).toBeHidden();
	expect(await notes(page)).toBe(5);
});

test('closing right after typing (before the note is saved) backs it up', async ({ page }) => {
	await importFile(page);
	const backup = await chooseBackup(page);
	await addNote(page).click();
	await expect(editor(page)).toBeFocused();
	await page.keyboard.insertText('Saved while closing');
	await page.evaluate(() => (window as unknown as { fake: Fake }).fake.fire('tauri://close-requested'));
	await expect.poll(async () => (await fakeState(page)).destroyed).toBe(true);
	expect(await notesIn(page, backup)).toBe(4);
});

test('a name typed without .json still asks before replacing that file', async ({ page }) => {
	await importFile(page);
	await onFake(page, 'fake.disk["/home/user/Sync/phone.json"] = "keep me"; fake.dialogPath = "/home/user/Sync/phone"; fake.replace = false');
	await fileAction(page, 'Export');
	await expect.poll(async () => (await fakeState(page)).asked).toEqual(['phone.json already exists. Replace it?']);
	expect((await fakeState(page)).disk['/home/user/Sync/phone.json']).toBe('keep me');

	await onFake(page, 'fake.replace = true');
	await fileAction(page, 'Export');
	await expect.poll(() => notesIn(page, '/home/user/Sync/phone.json')).toBe(3);
});
