import { DEFAULT_SORTING, type SortBy, type Sorting } from '../core';
import { isThemeChoice, type ThemeChoice } from 'keel/ui';
import { NO_OVERRIDES, readOverrides, type ColorOverrides } from './theme';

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
	/** The list shows one folder at a time, or all folders as a tree */
	view: 'folders' | 'tree';
	/** The tree's open folders (ids) */
	expanded: readonly string[];
	/** Dark or light, or as the system is */
	theme: ThemeChoice;
	/** The editor's Markdown colors the user changed, per theme */
	colors: ColorOverrides;
}

const DEFAULTS: Values = { updates: 'auto', backupPath: null, keySlots: null, sorting: DEFAULT_SORTING, view: 'folders', expanded: [], theme: 'auto', colors: NO_OVERRIDES };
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
			view: raw.view === 'tree' ? 'tree' : 'folders',
			expanded: Array.isArray(raw.expanded) ? raw.expanded.filter((x): x is string => typeof x === 'string') : [],
			theme: isThemeChoice(raw.theme) ? raw.theme : DEFAULTS.theme,
			colors: readOverrides(raw.colors),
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

	get view(): 'folders' | 'tree' {
		return this.#values.view;
	}
	set view(view: 'folders' | 'tree') {
		this.#set({ view });
	}

	get expanded(): readonly string[] {
		return this.#values.expanded;
	}
	set expanded(expanded: readonly string[]) {
		this.#set({ expanded });
	}

	/** Opens or closes a folder in the tree */
	toggleExpanded(id: string) {
		const open = new Set(this.#values.expanded);
		if (open.has(id)) open.delete(id);
		else open.add(id);
		this.expanded = [...open];
	}

	get theme(): ThemeChoice {
		return this.#values.theme;
	}
	set theme(theme: ThemeChoice) {
		this.#set({ theme });
	}

	get colors(): ColorOverrides {
		return this.#values.colors;
	}
	set colors(colors: ColorOverrides) {
		this.#set({ colors });
	}

	#set(changes: Partial<Values>) {
		this.#values = { ...this.#values, ...changes };
		try {
			// only what changed: a default that was never chosen stays unstored (so a new default
			// applies, e.g. the theme's: Automatic instead of Dark, Keel 4cd7413)
			const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
			localStorage.setItem(KEY, JSON.stringify({ ...stored, ...changes }));
		} catch {
			// not stored; still applies until the page is closed
		}
	}
}

export const settings = new Settings();
