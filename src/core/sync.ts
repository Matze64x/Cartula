/**
 * Importing a file and syncing between devices, platform-independent.
 *
 * An import only adds: what the app doesn't have is added, what it has merges (without a base, a
 * differing text becomes a conflict copy). Deletions never carry over. Syncing (which does carry
 * deletions) keeps a merge base per device instead.
 */
import type { SyncFormat } from 'keel/sync/types';
import { deepEqual } from './equal';
import { FORMAT_VERSION, parseCartula, serializeCartula } from './format';
import { merge, type MergeResult } from './merge';
import { EMPTY_DATA, type CartulaData } from './model';

export interface ChangeCounts {
	readonly added: number;
	readonly changed: number;
	readonly deleted: number;
}

export interface ChangeSummary {
	readonly notes: ChangeCounts;
	readonly folders: ChangeCounts;
}

function count<T extends { readonly id: string }>(before: readonly T[], after: readonly T[]): ChangeCounts {
	const b = new Map(before.map((x) => [x.id, x]));
	const a = new Map(after.map((x) => [x.id, x]));
	return {
		added: [...a.keys()].filter((k) => !b.has(k)).length,
		changed: [...a].filter(([k, r]) => b.has(k) && b.get(k) !== r && !deepEqual(b.get(k), r)).length,
		deleted: [...b.keys()].filter((k) => !a.has(k)).length,
	};
}

/** What changed from `before` to `after`, counted per record. */
export function summarizeChanges(before: CartulaData | null, after: CartulaData): ChangeSummary {
	const b = before ?? EMPTY_DATA;
	return { notes: count(b.notes, after.notes), folders: count(b.folders, after.folders) };
}

export function totalChanges(s: ChangeSummary): number {
	return s.notes.added + s.notes.changed + s.notes.deleted + s.folders.added + s.folders.changed + s.folders.deleted;
}

export interface ImportPlan {
	readonly merge: MergeResult;
	/** What the import changes in the working copy (nothing is ever deleted) */
	readonly changes: ChangeSummary;
	/** The working copy after applying the import */
	readonly next: CartulaData;
}

/** Plans importing a file's content (`theirs`) into the working copy; nothing is applied yet. */
export function planImport(working: CartulaData, theirs: CartulaData): ImportPlan {
	const result = merge(null, working, theirs);
	return { merge: result, changes: summarizeChanges(working, result.data), next: result.data };
}

/**
 * The data format as sync between devices needs it (keel/sync's `SyncFormat`; here, not in
 * `lib/sync.ts`, so Node-side tests can use it). The version is sent in `hello`: synced devices must
 * have the same.
 */
export const syncFormat = {
	version: FORMAT_VERSION,
	parse: parseCartula,
	serialize: serializeCartula,
	merge: (base: CartulaData | null, ours: CartulaData, theirs: CartulaData) => {
		const r = merge(base, ours, theirs);
		return { data: r.data, conflicts: r.conflicts.length + r.copies.length };
	},
	summarize: summarizeChanges,
	total: totalChanges,
} satisfies SyncFormat<CartulaData, ChangeSummary>;
