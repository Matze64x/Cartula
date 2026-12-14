/**
 * Syncing two devices with the app's real storage: two browser contexts (each its own IndexedDB,
 * like two devices) whose sync managers are connected through the test runner instead of the
 * network. Uses the dev-only `__cartulaTest` hook (see `App.svelte`).
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { editor, fileAction, noProfile, openSettings, row, stored, waitForApp, writeNote } from './app';

const FIXTURE = fileURLToPath(new URL('../fixtures/example.json', import.meta.url));

interface Device {
	page: Page;
	id: string;
	kind: 'pc' | 'phone';
}

/** Opens a device; a new install, so it makes a profile named `profile` (false: none, it only receives) */
async function openDevice(context: BrowserContext, id: string, kind: 'pc' | 'phone', profile: string | false = 'Mine'): Promise<Device> {
	const page = await context.newPage();
	await page.goto('/');
	await waitForApp(page, { profile });
	return { page, id, kind };
}

/** Bridges already set up (they survive reloads) */
const bridged = new WeakSet<Page>();

/** Connects two devices' sync managers; messages go through the test runner (in order). */
async function connect(a: Device, b: Device) {
	const links: [Device, Device][] = [
		[a, b],
		[b, a],
	];
	for (const [from, to] of links) {
		if (bridged.has(from.page)) continue;
		bridged.add(from.page);
		await from.page.exposeBinding(`__sendTo_${to.id}`, async (_source, text: string) => {
			await to.page.evaluate(([peer, text]) => (window as never as { __receive: Record<string, (t: string) => void> }).__receive[peer]!(text), [from.id, text] as const);
		});
	}
	// a mailbox per connection first: messages arriving before the session is attached wait there
	for (const [self, peer] of links) {
		await self.page.evaluate((peer) => {
			const w = window as never as { __receive?: Record<string, (t: string) => void>; __inbox?: Record<string, string[]> };
			const inbox: string[] = ((w.__inbox ??= {})[peer] = []);
			(w.__receive ??= {})[peer] = (text) => void inbox.push(text);
		}, peer.id);
	}
	for (const [self, peer] of links) {
		await self.page.evaluate(
			({ self, peer }) => {
				const w = window as never as {
					__cartulaTest: { workspace: unknown; format: unknown; names: unknown; SyncManager: new (...args: unknown[]) => { attach(c: unknown, phone: boolean): { receive(t: string): void; closed(): void } }; notices: { info(t: string): void } };
					__receive?: Record<string, (t: string) => void>;
					__inbox?: Record<string, string[]>;
					__managers?: unknown[];
				} & Record<string, (t: string) => Promise<void>>;
				const { workspace, format, names, SyncManager, notices } = w.__cartulaTest;
				const report = (r: { peer: { name: string } }) => notices.info(`Synced with ${r.peer.name}.`);
				const manager = new SyncManager({ workspace, format, names, report }, () => ({ id: self.id, name: self.id, kind: self.kind }));
				// messages are passed on one after the other, in order
				let chain = Promise.resolve();
				const connection = {
					peerId: peer.id,
					send: (text: string) => void (chain = chain.then(() => w[`__sendTo_${peer.id}`]!(text))),
					close: () => undefined,
				};
				(w.__managers ??= []).push(manager);
				const handlers = manager.attach(connection, peer.kind === 'phone');
				(w.__receive ??= {})[peer.id] = handlers.receive;
				for (const text of w.__inbox![peer.id]!.splice(0)) handlers.receive(text);
			},
			{ self: { id: self.id, kind: self.kind }, peer: { id: peer.id, kind: peer.kind } },
		);
	}
}

async function importFixture(page: Page) {
	const chooser = page.waitForEvent('filechooser');
	await fileAction(page, 'Import');
	await (await chooser).setFiles(FIXTURE);
	await page.getByRole('dialog').getByRole('button', { name: 'Import' }).click();
	await expect(row(page, 'Shopping')).toBeVisible();
}

/** The sync manager's unrelated data set for a device, if any */
const unrelated = (page: Page, peer: string) =>
	page.evaluate((peer) => (window as never as { __managers: { unrelated: Record<string, unknown> }[] }).__managers.at(-1)!.unrelated[peer] ?? null, peer);

/** The workspace's data set */
const dataset = (page: Page) => page.evaluate(() => (window as never as { __cartulaTest: { workspace: { dataset: { id: string; name: string } | null } } }).__cartulaTest.workspace.dataset);

const texts = async (page: Page) => (await stored(page)).notes.map((n) => n.text).sort();

/** Restarts both (they're apart until connected again) */
async function restart(...devices: Device[]) {
	for (const d of devices) {
		await d.page.reload();
		await waitForApp(d.page);
	}
}

/** Replaces a note's text by typing it */
async function retype(page: Page, title: string, text: string) {
	await row(page, title).click();
	// (a tapped note opens without the keyboard on touch screens: tap into the text; with an
	// iPhone's user agent the editor takes Ctrl+A as a Mac's "line start")
	await editor(page).click();
	await editor(page).selectText();
	await page.keyboard.insertText(text);
	await expect.poll(async () => (await stored(page)).notes.some((n) => n.text === text)).toBe(true);
	await page.getByRole('button', { name: 'Back' }).click();
}

test('two devices sync notes and folders both ways, and keep their base across restarts', async ({ browser }) => {
	const pcContext = await browser.newContext();
	const phoneContext = await browser.newContext();
	const pc = await openDevice(pcContext, 'pc-1', 'pc');
	const phone = await openDevice(phoneContext, 'phone-1', 'phone', false);

	await importFixture(pc.page);
	// (a new device: its blank data set becomes the PC's)
	await connect(pc, phone);
	await expect(row(phone.page, 'Shopping')).toBeVisible();
	await expect(row(phone.page, 'Work')).toBeVisible();
	await expect(phone.page.getByRole('status')).toContainText('Synced with pc-1');
	// one data set now
	await expect.poll(async () => (await dataset(phone.page))?.id).toBe((await dataset(pc.page))!.id);

	// a note written on the phone reaches the PC
	await writeNote(phone.page, 'From the phone');
	await expect(row(pc.page, 'From the phone')).toBeVisible();

	// typing on the phone reaches the PC, also into the open note there
	await row(pc.page, 'From the phone').click();
	await retype(phone.page, 'From the phone', 'From the phone\nand more');
	await expect(editor(pc.page)).toHaveText('From the phoneand more');
	await pc.page.getByRole('button', { name: 'Back' }).click();

	// apart, both change the same note: different lines merge, and a deletion carries over
	await restart(pc, phone);
	await retype(pc.page, 'Shopping', '# Shopping\n\n- [ ] milk\n- [x] bread\n- [ ] eggs\n');
	await retype(phone.page, 'Shopping', '# Groceries\n\n- [ ] milk\n- [x] bread\n');
	await row(phone.page, 'From the phone').click();
	await phone.page.getByRole('button', { name: 'Note actions' }).click();
	await phone.page.getByRole('button', { name: 'Delete' }).click();
	await connect(pc, phone);
	const merged = '# Groceries\n\n- [ ] milk\n- [x] bread\n- [ ] eggs\n';
	await expect.poll(() => texts(pc.page)).toContain(merged);
	await expect.poll(() => texts(phone.page)).toEqual(await texts(pc.page));
	await expect(row(pc.page, 'From the phone')).toHaveCount(0);

	// apart, both change the same line: the other version is kept as a conflict copy, on both
	await restart(pc, phone);
	await retype(pc.page, 'Groceries', '# Groceries\n\n- [ ] oat milk\n- [x] bread\n- [ ] eggs\n');
	await retype(phone.page, 'Groceries', '# Groceries\n\n- [ ] soy milk\n- [x] bread\n- [ ] eggs\n');
	await connect(pc, phone);
	await expect(row(pc.page, 'Groceries (conflict)')).toBeVisible();
	await expect.poll(() => texts(phone.page)).toEqual(await texts(pc.page));
	expect((await texts(pc.page)).filter((t) => t.includes('milk'))).toHaveLength(2);

	await pcContext.close();
	await phoneContext.close();
});

test('deleting the only profile on one device deletes it everywhere: the next sync empties the other device too', async ({ browser }) => {
	const pcContext = await browser.newContext();
	const phoneContext = await browser.newContext();
	const pc = await openDevice(pcContext, 'pc-1', 'pc');
	const phone = await openDevice(phoneContext, 'phone-1', 'phone', false);
	await importFixture(pc.page);
	await connect(pc, phone);
	await expect(row(phone.page, 'Shopping')).toBeVisible();

	await restart(pc, phone);
	const settings = await openSettings(phone.page, 'Data');
	await settings.getByRole('button', { name: 'Delete…' }).click();
	const ask = phone.page.getByRole('dialog', { name: 'Delete “Mine”?' });
	await expect(ask).toContainText('Deletes it on this device and on every device it syncs with.');
	await ask.getByRole('button', { name: 'Delete', exact: true }).click();
	// (the last one: the app asks for a new profile)
	await expect(noProfile(phone.page)).toBeVisible();

	// connected again: the PC deletes it too, nothing comes back
	await connect(pc, phone);
	await expect(noProfile(pc.page)).toBeVisible();
	await expect(noProfile(phone.page)).toBeVisible();

	await pcContext.close();
	await phoneContext.close();
});

test('two devices with unrelated data: each gets the other’s as a profile of its own, nothing merged', async ({ browser }) => {
	const pcContext = await browser.newContext();
	const phoneContext = await browser.newContext();
	const pc = await openDevice(pcContext, 'pc-1', 'pc');
	const phone = await openDevice(phoneContext, 'phone-1', 'phone', 'Pocket');
	await importFixture(pc.page);
	await writeNote(phone.page, 'From the phone');
	await connect(pc, phone);

	const names = (page: Page) => page.evaluate(() => (window as never as { __cartulaTest: { workspace: { profiles: { dataset: { name: string } | null; current: boolean }[] } } }).__cartulaTest.workspace.profiles.map((p) => `${p.dataset?.name}${p.current ? ' (shown)' : ''}`));
	await expect.poll(() => names(pc.page)).toEqual(['Mine (shown)', 'Pocket']);
	await expect.poll(() => names(phone.page)).toEqual(['Pocket (shown)', 'Mine']);
	expect(await unrelated(pc.page, 'phone-1')).toBe(null);
	expect(await texts(pc.page)).toHaveLength(3);
	expect(await texts(phone.page)).toEqual(['From the phone']);

	// the other's profile, shown: its data arrived
	const settings = await openSettings(phone.page, 'Data');
	await settings.getByRole('list', { name: 'Profiles' }).getByRole('button', { name: 'Show Mine' }).click();
	await expect(row(phone.page, 'Shopping')).toBeVisible();
	await expect.poll(() => texts(phone.page)).toEqual(await texts(pc.page));

	await pcContext.close();
	await phoneContext.close();
});

test('two devices that synced before data sets existed keep syncing without asking, and get one', async ({ browser }) => {
	const pcContext = await browser.newContext();
	const phoneContext = await browser.newContext();
	const pc = await openDevice(pcContext, 'pc-1', 'pc');
	const phone = await openDevice(phoneContext, 'phone-1', 'phone', false);
	await importFixture(pc.page);
	await connect(pc, phone);
	await expect(row(phone.page, 'Shopping')).toBeVisible();

	// as an older version stored it: the workspace without a data set, the bases kept
	for (const d of [pc, phone]) {
		await d.page.evaluate(async () => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open('keyval-store');
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			const store = db.transaction('keyval', 'readwrite').objectStore('keyval');
			const head = await new Promise<Record<string, unknown>>((resolve) => (store.get('cartula-workspace-v1').onsuccess = (e) => resolve((e.target as IDBRequest).result)));
			if (!('dataset' in head)) throw new Error('no data set stored');
			delete head['dataset'];
			await new Promise((resolve) => (store.put(head, 'cartula-workspace-v1').onsuccess = resolve));
			db.close();
		});
	}
	await restart(pc, phone);
	expect(await dataset(pc.page)).toBe(null);
	expect(await dataset(phone.page)).toBe(null);

	// both have data, and both changed it: they synced before, so they merge without asking
	await writeNote(pc.page, 'New on the PC');
	await writeNote(phone.page, 'New on the phone');
	await connect(pc, phone);
	await expect(row(pc.page, 'New on the phone')).toBeVisible();
	await expect(row(phone.page, 'New on the PC')).toBeVisible();
	await expect.poll(() => texts(phone.page)).toEqual(await texts(pc.page));
	expect(await unrelated(pc.page, 'phone-1')).toBe(null);
	// and from now on they have one data set, also after a restart
	await expect.poll(async () => (await dataset(phone.page))?.id).toBe((await dataset(pc.page))?.id);
	const id = (await dataset(pc.page))!.id;
	await restart(pc, phone);
	expect((await dataset(pc.page))?.id).toBe(id);
	expect((await dataset(phone.page))?.id).toBe(id);

	await pcContext.close();
	await phoneContext.close();
});
