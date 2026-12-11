/**
 * Keel's settings (keel/settings `KeelSettings`): the Updates choice and the desktop backup file,
 * which Keel's desktop app shows and changes for every app (on desktop in `keel-settings.json`, a
 * phone's over sync). Cartula's own settings keep `updates` and `backupPath` as the mirror a start
 * reads and as the upgrade path.
 */
import { KeelSettings } from 'keel/settings';
import { settings } from './settings.svelte';

export const keelSettings = new KeelSettings({
	own: {
		get: () => ({ updates: settings.updates, backupPath: settings.backupPath }),
		set: (v) => {
			settings.updates = v.updates;
			settings.backupPath = v.backupPath;
		},
	},
});
