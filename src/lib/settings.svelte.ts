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
}

const DEFAULTS: Values = { updates: 'auto', backupPath: null };

function load(): Values {
	try {
		const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Values>;
		return {
			updates: raw.updates === 'ask' ? 'ask' : 'auto',
			backupPath: typeof raw.backupPath === 'string' && raw.backupPath !== '' ? raw.backupPath : null,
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
