/**
 * Cartula's merge logic for Keel's desktop app (`keel/module`), which syncs the data in Cartula's
 * place while it's closed: the data format, the stored keys, the sync format and names. Bundled on
 * its own into keel-module.js (vite.config.ts), so plain TypeScript only: the core and `hashText`,
 * no Svelte, DOM or Tauri. The app's Workspace (lib/workspace.svelte.ts), DesktopFiles
 * (lib/desktop.ts) and sync (lib/sync.ts) take their options from here.
 *
 * The keys and names are LITERAL: once released they're on the user's devices (stored data,
 * pairings) and on the wire (the QR code's prefix, the data channel): never change them
 * (`tests/e2e/storage.spec.ts` seeds them).
 */
import { defineKeelModule } from 'keel/module';
import { hashText } from 'keel/sync/core';
import {
	EMPTY_DATA,
	FORMAT_VERSION,
	noteToJson,
	parseCartula,
	planImport,
	serializeCartula,
	serializeWithoutNotes,
	syncFormat,
	withNotes,
	type CartulaData,
	type ChangeCounts,
	type ChangeSummary,
	type ImportPlan,
	type Note,
} from './core';

function counts(c: ChangeCounts, label: string): string | null {
	const parts = [c.added && `${c.added} added`, c.changed && `${c.changed} changed`, c.deleted && `${c.deleted} removed`].filter(Boolean);
	return parts.length ? `${label}: ${parts.join(', ')}.` : null;
}

/** What a sync round brought in, e.g. "Notes: 3 added, 1 changed." */
export function describeChanges(changes: ChangeSummary): string {
	return [counts(changes.notes, 'Notes'), counts(changes.folders, 'Folders')].filter((l): l is string => l !== null).join(' ');
}

export default defineKeelModule<CartulaData, ImportPlan, ChangeSummary>({
	keelModule: 1,
	workspace: {
		format: {
			empty: EMPTY_DATA,
			parse: parseCartula,
			serialize: serializeCartula,
			planImport,
			// (clearing would lose data a newer version wrote: updating the app helps)
			isNewer: (errors) => errors[0]?.path === 'version' && errors[0].message.includes('newer version'),
			// (no data, e.g. just cleared: the backup keeps the last data instead)
			isEmpty: (d) => d.notes.length + d.folders.length === 0,
		},
		// each note is stored under its own key, so typing saves only that note
		storage: {
			layout: 'records',
			headKey: 'cartula-workspace-v1',
			headTextField: 'withoutNotes',
			recordPrefix: 'cartula-note-v1:',
			beforeImportKey: 'cartula-before-import-v1',
			records: (d) => d.notes,
			recordText: (note) => noteToJson(note as Note),
			textWithoutRecords: serializeWithoutNotes,
			textWithRecords: withNotes,
			isCurrentFormat: (text) => text.startsWith(`{\n\t"version": ${FORMAT_VERSION},`),
		},
		basePrefix: 'cartula-base-v1:',
		channel: 'cartula-workspace',
		hash: hashText,
		defaultFileName: 'cartula.json',
	},
	files: { fileTypeName: 'Cartula file', backupFileName: 'cartula-backup.json' },
	sync: {
		format: syncFormat,
		names: {
			appName: 'Cartula',
			codePrefix: 'CA1',
			channelLabel: 'cartula',
			storageKey: 'cartula-sync-v1',
			lockName: 'cartula-sync',
			lastSyncedKey: 'cartula-last-synced-v1',
		},
	},
	describe: describeChanges,
});
