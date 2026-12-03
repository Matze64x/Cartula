import { DEFAULT_SORTING, type SortBy, type Sorting } from '../core';

/**
 * Per-device preferences (not part of the data). Kept in localStorage, which can be unavailable
 * (private windows, blocked storage): then the defaults apply and changes last until the page is
 * closed. Other tabs pick up changes through the `storage` event.
 */
const KEY = 'cartula-settings-v1';

interface Values {
	/** Installed web app: new versions automatically, or only when the user taps "Update" */
	updates: 'auto' | 'ask';
	/** Desktop app: the file the data is backed up to, or null for none */
	backupPath: string | null;
	/** The touch keyboard's bar: each slot as written in the settings (`parseSlot`), or null for the defaults */
	keySlots: readonly string[] | null;
	/** How folders show their contents (one choice for all folders) */
	sorting: Sorting;
}

const DEFAULTS: Values = { updates: 'auto', backupPath: null, keySlots: null, sorting: DEFAULT_SORTING };
const SORT_BY: readonly SortBy[] = ['edited', 'name', 'custom'];

function load(): Values {
	try {
		const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Values>;
		return {
			updates: raw.updates === 'ask' ? 'ask' : 'auto',
			backupPath: typeof raw.backupPath === 'string' && raw.backupPath !== '' ? raw.backupPath : null,
			keySlots: Array.isArray(raw.keySlots) && raw.keySlots.every((x) => typeof x === 'string') ? raw.keySlots : null,
			sorting: {
				by: SORT_BY.includes(raw.sorting?.by as SortBy) ? raw.sorting!.by : DEFAULT_SORTING.by,
				foldersFirst: typeof raw.sorting?.foldersFirst === 'boolean' ? raw.sorting.foldersFirst : DEFAULT_SORTING.foldersFirst,
			},
		};
	} catch {
		return { ...DEFAULTS };
	}
}

class Settings {
	#values = $state.raw<Values>(load());

	constructor() {
		if (typeof window !== 'undefined') window.addEventListener('storage', (e) => e.key === KEY && (this.#values = load()));
	}

	get updates(): 'auto' | 'ask' {
		return this.#values.updates;
	}
	set updates(updates: 'auto' | 'ask') {
		this.#set({ updates });
	}

	get backupPath(): string | null {
		return this.#values.backupPath;
	}
	set backupPath(backupPath: string | null) {
		this.#set({ backupPath });
	}

	get keySlots(): readonly string[] | null {
		return this.#values.keySlots;
	}
	set keySlots(keySlots: readonly string[] | null) {
		this.#set({ keySlots });
	}

	get sorting(): Sorting {
		return this.#values.sorting;
	}
	set sorting(sorting: Sorting) {
		this.#set({ sorting });
	}

	#set(changes: Partial<Values>) {
		this.#values = { ...this.#values, ...changes };
		try {
			// (keeps what isn't a value here any more)
			const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
			localStorage.setItem(KEY, JSON.stringify({ ...stored, ...this.#values }));
		} catch {
			// not stored; still applies until the page is closed
		}
	}
}

export const settings = new Settings();
