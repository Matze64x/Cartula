/**
 * The phone side end to end, over a real WebRTC connection: the desktop app's endpoint runs as a
 * test program (`src-tauri/examples/sync_endpoint.rs`, built with `cargo build --example
 * sync_endpoint`), the PC's side of the sync runs here in the test (keel/sync's `PeerSession` is plain
 * TypeScript), and the browser is the phone: it pairs through Settings and syncs.
 * Firefox on the host only (`npm run test:phone-sync`): the other tests run in Docker, where the
 * endpoint program can't run. Skipped if the program isn't built (e.g. in CI, which doesn't build
 * the desktop app).
 */
import { expect, test, type Page } from '@playwright/test';
import { noProfile, openSettings, row, stored, waitForApp, writeNote } from './app';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';
import type { PeerSession as Session, StoredBase, SyncMessage } from 'keel/sync/core';
import { addNote, parseCartula, syncFormat, type CartulaData, type ChangeSummary, type UtcSeconds } from '../../src/core';

// (keel/sync is TypeScript in node_modules: Node loads it only through Vite)
const { PeerSession } = (await runnerImport<typeof import('keel/sync/core')>('keel/sync/core')).module;
/** How many notes the app has */
const notes = async (page: Page) => (await stored(page)).notes.length;

/** Changes the phone's stored sync state (keel/sync's StoredSync under `cartula-sync-v1`) and returns it as it was */
const editSyncState = (page: Page, edit: 'none' | 'strip-addresses') =>
	page.evaluate(async (edit) => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open('keyval-store');
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		const store = db.transaction('keyval', 'readwrite').objectStore('keyval');
		const state = await new Promise<{ pairings: Record<string, unknown>[] }>((resolve) => (store.get('cartula-sync-v1').onsuccess = (e) => resolve((e.target as IDBRequest).result)));
		const before = structuredClone(state);
		if (edit === 'strip-addresses') {
			for (const p of state.pairings) {
				delete p['addresses'];
				delete p['waitingAddress'];
			}
			await new Promise((resolve) => (store.put(state, 'cartula-sync-v1').onsuccess = resolve));
		}
		db.close();
		return before;
	}, edit);

const ENDPOINT = fileURLToPath(new URL('../../src-tauri/target/debug/examples/sync_endpoint', import.meta.url));
const FIXTURE = fileURLToPath(new URL('../fixtures/example.json', import.meta.url));

/** The PC: the endpoint program plus the sync's PC side with an in-memory store */
class Pc {
	readonly process: ChildProcessWithoutNullStreams;
	readonly code: Promise<string>;
	working: CartulaData;
	readonly bases = new Map<string, StoredBase<CartulaData>>();
	readonly sessions = new Map<number, Session<CartulaData, ChangeSummary>>();
	readonly paired: string[] = [];
	readonly errors: string[] = [];
	readonly dir = mkdtempSync(join(tmpdir(), 'cartula-e2e-'));
	/** The PC's device id, from its pairing code */
	pcId = '';

	constructor(data: CartulaData) {
		this.working = data;
		this.process = spawn(ENDPOINT, [this.dir]);
		const lines = createInterface({ input: this.process.stdout });
		let first: (line: string) => void;
		this.code = new Promise((resolve) => (first = resolve));
		let gotCode = false;
		lines.on('line', (line) => {
			if (!gotCode) {
				gotCode = true;
				this.pcId = line.split('|')[7]!;
				return first(line);
			}
			const event = JSON.parse(line) as { event: string; conn: number; phoneId: string; phoneName: string; text: string };
			if (event.event === 'paired') this.paired.push(event.phoneName);
			if (event.event === 'connected') this.#connected(event.conn, event.phoneId);
			if (event.event === 'message') this.sessions.get(event.conn)?.receive(JSON.parse(event.text) as SyncMessage);
			if (event.event === 'closed') this.sessions.delete(event.conn);
		});
	}

	#connected(conn: number, phoneId: string) {
		const store = {
			current: () => this.working,
			transact: async <T,>(peer: string, change: (w: CartulaData, b: StoredBase<CartulaData> | null) => { working: CartulaData; base: StoredBase<CartulaData> | null; value: T }) => {
				const before = this.working;
				const r = change(this.working, this.bases.get(peer) ?? null);
				this.working = r.working;
				if (r.base) this.bases.set(peer, r.base);
				if (r.working !== before) for (const [c, s] of this.sessions) if (c !== conn) s.localChanged();
				return r.value;
			},
		};
		const session = new PeerSession({
			format: syncFormat,
			appName: 'Cartula',
			self: { id: this.pcId, name: 'Test PC', kind: 'pc' },
			merger: true,
			store,
			peerId: phoneId,
			send: (message) => this.process.stdin.write(`${JSON.stringify({ cmd: 'send', conn, text: JSON.stringify(message) })}\n`),
			onFailed: (e) => this.errors.push(e.message),
		});
		this.sessions.set(conn, session);
		session.start();
	}

	/** An edit on the PC: passed on to connected phones */
	edit(change: (data: CartulaData) => CartulaData) {
		this.working = change(this.working);
		for (const s of this.sessions.values()) s.localChanged();
	}

	stop() {
		this.process.kill();
		rmSync(this.dir, { recursive: true, force: true });
	}
}

test.skip(({ browserName }) => browserName !== 'firefox' || Boolean(process.env['CARTULA_IN_CONTAINER']), 'the endpoint program runs on the host only (npm run test:phone-sync)');
test.skip(() => !existsSync(ENDPOINT), 'the endpoint program isn’t built (cargo build --example sync_endpoint)');

test('a phone pairs with a PC by its code, syncs both ways, and reconnects by itself after a restart', async ({ page }) => {
	const parsed = parseCartula(readFileSync(FIXTURE, 'utf8'));
	if (!parsed.ok) throw new Error('fixture');
	const pc = new Pc(parsed.data);
	try {
		const code = await pc.code;

		await page.goto('/');
		// a new phone: no profile until the PC's data arrives
		await waitForApp(page, { profile: false });
		await expect(noProfile(page)).toBeVisible();
		// networking is off at every start
		const syncSwitch = page.getByRole('switch', { name: 'Sync' });
		const syncState = page.locator('header .sync');
		const dialog = page.getByRole('dialog', { name: 'Settings' });
		await expect(syncState).toHaveText('Sync off');
		await openSettings(page, 'Sync');
		await expect(dialog.getByRole('button', { name: 'Pair with a PC' })).toBeDisabled();
		await dialog.getByRole('button', { name: 'Close', exact: true }).click();
		await syncSwitch.check();
		await expect(syncState).toHaveText('Not paired');
		await openSettings(page, 'Sync');
		await expect(dialog).toContainText('No PCs paired.');
		await dialog.getByText('Enter the code instead').click();
		await dialog.getByLabel('Pairing code').fill(code);
		await dialog.getByRole('button', { name: 'Pair', exact: true }).click();
		await expect(dialog.getByRole('status').or(dialog.getByRole('alert')).filter({ hasText: 'Paired with' })).toContainText('Paired with Test PC', { timeout: 20_000 });
		await expect(dialog.getByText('connected', { exact: true })).toBeVisible();
		await dialog.getByRole('button', { name: 'Close', exact: true }).click();

		// the PC's data arrives
		await expect(row(page, 'Shopping')).toBeVisible();
		await expect.poll(() => notes(page)).toBe(3);
		await expect(syncState).toHaveText('1 connected');
		expect(pc.paired).toHaveLength(1);

		// a new note on the phone reaches the PC
		await writeNote(page, 'Added on the phone');
		await expect.poll(() => pc.working.notes.some((n) => n.text === 'Added on the phone')).toBe(true);

		// one on the PC reaches the phone
		pc.edit((d) => addNote(d, null, 2_000_000_000 as UtcSeconds, 'Added on the PC').data);
		await expect(row(page, 'Added on the PC')).toBeVisible();
		await expect.poll(() => notes(page)).toBe(5);

		// after a restart syncing is off; turned on, the phone reconnects with its token, and syncs;
		// its pairing as stored before 2026-12-13 (`ip` and `port` only, no `addresses`) still works
		const known = (await editSyncState(page, 'strip-addresses')).pairings[0]!;
		expect(known['addresses']).toEqual([expect.objectContaining({ address: `${known['ip']}:${known['port']}` })]);
		await page.reload();
		await waitForApp(page);
		await expect(syncState).toHaveText('Sync off');
		await syncSwitch.check();
		await expect(syncState).toHaveText('1 connected', { timeout: 15_000 });
		pc.edit((d) => addNote(d, null, 2_000_000_001 as UtcSeconds, 'Added while the phone restarted').data);
		await expect(row(page, 'Added while the phone restarted')).toBeVisible();
		await expect.poll(() => notes(page)).toBe(6);
		expect(pc.paired).toHaveLength(1);
		await expect.poll(async () => (await editSyncState(page, 'none')).pairings[0]!['addresses']).toEqual([expect.objectContaining({ address: `${known['ip']}:${known['port']}` })]);
		const details = await openSettings(page, 'Sync');
		await details.getByRole('button', { name: 'Details' }).click();
		await expect(details.getByLabel('Address 1')).toHaveValue(known['ip'] as string);
		await details.getByRole('button', { name: 'Close', exact: true }).click();

		// turned off: the connection ends, and the phone stays off
		await syncSwitch.uncheck();
		await expect.poll(() => pc.sessions.size).toBe(0);
		await expect(syncState).toHaveText('Sync off');
		await page.waitForTimeout(1500);
		expect(pc.sessions.size).toBe(0);
		expect(pc.errors).toEqual([]);
	} finally {
		pc.stop();
	}
});
