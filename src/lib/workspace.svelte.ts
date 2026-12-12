/**
 * The app's data: Keel's workspace (`keel/workspace`: the working copy in IndexedDB, or files in
 * the desktop app; undo/redo, import/export, the desktop backup file, clearing, other tabs, the sync
 * bases) with Cartula's format and storage names from `keel-module.ts`.
 */
import { Workspace as KeelWorkspace, type ImportCandidate as KeelImportCandidate } from 'keel/workspace';
import { nowUtcSeconds, type CartulaData, type ImportPlan, type UtcSeconds } from '../core';
import keelModule from '../keel-module';
import { files } from './desktop';
import { keelSettings } from './keel-settings';

export type ImportCandidate = KeelImportCandidate<CartulaData, ImportPlan>;

export class Workspace extends KeelWorkspace<CartulaData, ImportPlan, UtcSeconds> {
	constructor() {
		// (the format, keys and names are keel-module.ts's, which Keel's desktop app uses too)
		super({ ...keelModule.workspace, now: nowUtcSeconds, files, backupPath: keelSettings.backupPathSetting });
	}
}
