/**
 * The app's data: Keel's workspace (`keel/workspace`: the working copy in IndexedDB, undo/redo,
 * import/export, the desktop backup file, clearing, other tabs, the sync bases) with Cartula's
 * format and storage names. Each note is stored under its own key, so typing saves only that note.
 *
 * The storage keys and names are LITERAL: once released they're on the user's devices, so they never
 * change (`tests/e2e/import-export.spec.ts` seeds them).
 */
import { Workspace as KeelWorkspace, type ImportCandidate as KeelImportCandidate } from 'keel/workspace';
import { hashText } from 'keel/sync';
import {
	EMPTY_DATA,
	FORMAT_VERSION,
	noteToJson,
	nowUtcSeconds,
	parseCartula,
	planImport,
	serializeCartula,
	serializeWithoutNotes,
	withNotes,
	type CartulaData,
	type ImportPlan,
	type Note,
	type UtcSeconds,
} from '../core';
import { files } from './desktop';
import { settings } from './settings.svelte';

export type ImportCandidate = KeelImportCandidate<CartulaData, ImportPlan>;

export class Workspace extends KeelWorkspace<CartulaData, ImportPlan, UtcSeconds> {
	constructor() {
		super({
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
			now: nowUtcSeconds,
			defaultFileName: 'cartula.json',
			files,
			backupPath: { get: () => settings.backupPath, set: (path) => (settings.backupPath = path) },
		});
	}
}
