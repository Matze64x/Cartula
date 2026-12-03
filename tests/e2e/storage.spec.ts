/**
 * The data on the user's devices: stored under literal keys (each note its own record), and data
 * stored by an older version loads and is upgraded. Never change a key; add a test here for every
 * format change, seeding the old form.
 */
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { row, stored, waitForApp, writeNote } from './app';

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url)), 'utf8');

/** Writes `values` into idb-keyval's store (all apps share it) and returns everything in it */
function keyval(page: Page, values: Record<string, unknown> = {}) {
	return page.evaluate(async (values) => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open('keyval-store');
			request.onupgradeneeded = () => request.result.createObjectStore('keyval');
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		const transaction = db.transaction('keyval', 'readwrite');
		const store = transaction.objectStore('keyval');
		for (const [key, value] of Object.entries(values)) store.put(value, key);
		const all: Record<string, unknown> = {};
		await new Promise<void>((resolve) => {
			const cursor = store.openCursor();
			cursor.onsuccess = () => {
				if (!cursor.result) return resolve();
				all[String(cursor.result.key)] = cursor.result.value;
				cursor.result.continue();
			};
		});
		await new Promise((resolve) => (transaction.oncomplete = resolve));
		db.close();
		return all;
	}, values);
}

test('a note is stored under its own literal key, the rest under the head', async ({ page }) => {
	await page.goto('/');
	await waitForApp(page);
	await writeNote(page, 'Stored');
	const id = (await stored(page)).notes[0]!.id;
	const all = await keyval(page);
	expect(all[`cartula-note-v1:${id}`]).toContain('"text": "Stored"');
	expect(all['cartula-workspace-v1']).toMatchObject({ withoutNotes: expect.stringContaining('"version": 2'), fileName: null });
});

test('data stored by version 1 (before positions) loads, and is written as version 2 with the next change', async ({ page }) => {
	await page.goto('/');
	await waitForApp(page);
	const v1 = JSON.parse(fixture('example-v1.json')) as { folders: unknown[]; notes: { id: string }[] };
	const line = (record: unknown) => `{${Object.entries(record as object).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')}}`;
	const folders = v1.folders.length ? `[\n${v1.folders.map((f) => `\t\t${line(f)}`).join(',\n')}\n\t]` : '[]';
	await keyval(page, {
		'cartula-workspace-v1': { withoutNotes: `{\n\t"version": 1,\n\t"folders": ${folders},\n\t"notes": []\n}\n`, fileName: null, revision: 3 },
		...Object.fromEntries(v1.notes.map((n) => [`cartula-note-v1:${n.id}`, line(n)])),
	});
	await page.reload();
	await waitForApp(page);
	await expect(row(page, 'Shopping')).toBeVisible();
	await expect(row(page, 'Work')).toBeVisible();
	expect((await stored(page)).notes).toHaveLength(3);

	await writeNote(page, 'After the upgrade');
	const all = await keyval(page);
	expect(all['cartula-workspace-v1']).toMatchObject({ withoutNotes: expect.stringContaining('"version": 2') });
	expect(all['cartula-note-v1:2001']).toContain('"position": null');
});
