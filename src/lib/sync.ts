/**
 * Syncing with the user's other devices: Keel's (`keel/sync`) with Cartula's format and names.
 *
 * The names are LITERAL: once released they're on the user's devices (pairings, last synced) and on
 * the wire (the QR code's prefix, the data channel): never change them.
 */
import { createSync, type Sync, type SyncNames, type SyncReport } from 'keel/sync';
import { notices } from 'keel/ui';
import { syncFormat, type CartulaData, type ChangeCounts, type ChangeSummary } from '../core';
import type { Workspace } from './workspace.svelte';
import { keelSettings } from './keel-settings';
import { updates } from './updates.svelte';

export const SYNC_NAMES: SyncNames = {
	appName: 'Cartula',
	codePrefix: 'CA1',
	channelLabel: 'cartula',
	storageKey: 'cartula-sync-v1',
	lockName: 'cartula-sync',
	lastSyncedKey: 'cartula-last-synced-v1',
};

export type CartulaSync = Sync<CartulaData, ChangeSummary>;

function counts(c: ChangeCounts, label: string): string | null {
	const parts = [c.added && `${c.added} added`, c.changed && `${c.changed} changed`, c.deleted && `${c.deleted} removed`].filter(Boolean);
	return parts.length ? `${label}: ${parts.join(', ')}.` : null;
}

/** What a sync brought in, e.g. "Synced with Desktop. Notes: 3 added, 1 changed." */
export function reportSync(report: SyncReport<ChangeSummary>): void {
	const lines = [counts(report.changes.notes, 'Notes'), counts(report.changes.folders, 'Folders')].filter(Boolean);
	if (report.conflicts) lines.push('Some notes were changed on both devices: where the same lines differ, the other version is kept as a “(conflict)” note.');
	notices.info(`Synced with ${report.peer.name}. ${lines.join(' ')}`);
}

/** The sync for where the app runs (the desktop app's, or a phone's or browser's) */
export function makeSync(workspace: Workspace): CartulaSync {
	// (Keel's change of a phone's Updates choice goes through `updates`, which tells the service worker)
	return createSync({ workspace, format: syncFormat, names: SYNC_NAMES, report: reportSync, settings: keelSettings.forSync(updates) });
}
