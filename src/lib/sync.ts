/**
 * Syncing with the user's other devices: Keel's (`keel/sync`) with Cartula's format and names.
 *
 * The format and names are `keel-module.ts`'s, which Keel's desktop app uses too.
 */
import { createSync, type Sync, type SyncNames, type SyncReport } from 'keel/sync';
import { notices } from 'keel/ui';
import type { CartulaData, ChangeSummary } from '../core';
import keelModule, { describeChanges } from '../keel-module';
import type { Workspace } from './workspace.svelte';
import { keelSettings } from './keel-settings';
import { updates } from './updates.svelte';

export const SYNC_NAMES: SyncNames = keelModule.sync.names;

export type CartulaSync = Sync<CartulaData, ChangeSummary>;

/** What a sync brought in, e.g. "Synced with Desktop. Notes: 3 added, 1 changed." */
export function reportSync(report: SyncReport<ChangeSummary>): void {
	const lines = [describeChanges(report.changes)];
	if (report.conflicts) lines.push('Some notes were changed on both devices: where the same lines differ, the other version is kept as a “(conflict)” note.');
	notices.info(`Synced with ${report.peer.name}. ${lines.filter(Boolean).join(' ')}`);
}

/** The sync for where the app runs (the desktop app's, or a phone's or browser's) */
export function makeSync(workspace: Workspace): CartulaSync {
	// (Keel's change of a phone's Updates choice goes through `updates`, which tells the service worker)
	return createSync({ workspace, format: keelModule.sync.format, names: SYNC_NAMES, report: reportSync, settings: keelSettings.forSync(updates) });
}
