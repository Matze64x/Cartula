/**
 * What a folder shows, in which order: sorted by the last change, by name, or in the custom order the
 * user made by dragging (`moveEntry`). Platform-independent.
 *
 * Custom order: notes and folders without a position (new ones, moved in from elsewhere, all from
 * before positions existed) come first, latest changed first; then the positioned ones by position.
 * Moving one entry gives only it a new position between its new neighbors (so moves on two devices
 * merge), unless its neighbors have none yet: then the whole folder is numbered once.
 */
import { findFolder, findNote } from './edit';
import { compareIds, type Id } from './ids';
import { noteTitle, type CartulaData, type Folder, type Note } from './model';

export type Entry = { readonly kind: 'folder'; readonly folder: Folder } | { readonly kind: 'note'; readonly note: Note };
export type EntryRef = { readonly kind: 'folder' | 'note'; readonly id: Id };

export type SortBy = 'edited' | 'name' | 'custom';
export interface Sorting {
	readonly by: SortBy;
	/** Folders before the notes (else among them, by the same order) */
	readonly foldersFirst: boolean;
}

export const DEFAULT_SORTING: Sorting = { by: 'edited', foldersFirst: true };

export const refOf = (e: Entry): EntryRef => (e.kind === 'folder' ? { kind: 'folder', id: e.folder.id } : { kind: 'note', id: e.note.id });
const idOf = (e: Entry): Id => (e.kind === 'folder' ? e.folder.id : e.note.id);
const positionOf = (e: Entry): number | null => (e.kind === 'folder' ? e.folder.position : e.note.position);
export const entryName = (e: Entry): string => (e.kind === 'folder' ? e.folder.name : noteTitle(e.note));

const byName = (a: Entry, b: Entry) => entryName(a).localeCompare(entryName(b), undefined, { numeric: true, sensitivity: 'base' }) || compareIds(idOf(a), idOf(b));

/** When an entry last changed: a note's edit; a folder's own or that of a note right in it, the latest */
function changedOf(data: CartulaData, e: Entry): number {
	if (e.kind === 'note') return e.note.edited;
	let latest: number = e.folder.edited;
	for (const n of data.notes) if (n.folder === e.folder.id && n.edited > latest) latest = n.edited;
	return latest;
}

/** The entries directly in a folder (null: the top), in the order shown */
export function sortedContents(data: CartulaData, folder: Id | null, sorting: Sorting): Entry[] {
	const entries: Entry[] = [
		...data.folders.filter((f) => f.parent === folder).map((f): Entry => ({ kind: 'folder', folder: f })),
		...data.notes.filter((n) => n.folder === folder).map((n): Entry => ({ kind: 'note', note: n })),
	];
	const changed = new Map(entries.map((e) => [idOf(e) as string, changedOf(data, e)]));
	const latestFirst = (a: Entry, b: Entry) => changed.get(idOf(b))! - changed.get(idOf(a))! || compareIds(idOf(a), idOf(b));
	const custom = (a: Entry, b: Entry) => {
		const [pa, pb] = [positionOf(a), positionOf(b)];
		if (pa === null || pb === null) return pa === pb ? latestFirst(a, b) : pa === null ? -1 : 1;
		return pa - pb || compareIds(idOf(a), idOf(b));
	};
	const compare = { edited: latestFirst, name: byName, custom }[sorting.by];
	const kinds = (a: Entry, b: Entry) => (sorting.foldersFirst && a.kind !== b.kind ? (a.kind === 'folder' ? -1 : 1) : 0);
	return entries.sort((a, b) => kinds(a, b) || compare(a, b));
}

function withPosition(data: CartulaData, ref: EntryRef, position: number | null): CartulaData {
	if (ref.kind === 'folder') return { ...data, folders: data.folders.map((f) => (f.id === ref.id && f.position !== position ? { ...f, position } : f)) };
	return { ...data, notes: data.notes.map((n) => (n.id === ref.id && n.position !== position ? { ...n, position } : n)) };
}

/** Gives every entry of a folder a position, in the given order (1, 2, 3, …) */
function numbered(data: CartulaData, order: readonly Entry[]): CartulaData {
	return order.reduce((d, e, i) => withPosition(d, refOf(e), i + 1), data);
}

/**
 * Moves an entry within its folder's custom order, right before `before` (null: to the end). The order
 * is the custom one as shown with `sorting` (folders on top or not): with folders on top, a note can
 * only go among the notes and a folder among the folders. Nothing changes if it's there already.
 */
export function moveEntry(data: CartulaData, ref: EntryRef, before: EntryRef | null, sorting: Sorting): CartulaData {
	const entry = ref.kind === 'folder' ? findFolder(data, ref.id) : findNote(data, ref.id);
	if (!entry) return data;
	const container = ref.kind === 'folder' ? (entry as Folder).parent : (entry as Note).folder;
	const custom = { ...sorting, by: 'custom' as const };
	let order = sortedContents(data, container, custom);
	const same = (e: Entry, r: EntryRef | null) => r !== null && e.kind === r.kind && idOf(e) === r.id;
	const from = order.findIndex((e) => same(e, ref));
	const target = before === null ? order.length : order.findIndex((e) => same(e, before));
	if (from < 0 || target < 0 || target === from || target === from + 1) return data;
	const rest = order.filter((_, i) => i !== from);
	const at = rest.findIndex((e) => same(e, before));
	const index = at < 0 ? rest.length : at;
	const [prev, next] = [rest[index - 1], rest[index]];
	const [pp, np] = [prev ? positionOf(prev) : null, next ? positionOf(next) : null];
	// a place between the neighbors, if they have positions (and there's room between them)
	const ok = (prev === undefined || pp !== null) && (next === undefined || np !== null);
	if (ok) {
		const position = pp === null && np === null ? 1 : pp === null ? np! - 1 : np === null ? pp + 1 : (pp + np) / 2;
		if ((pp === null || position > pp) && (np === null || position < np)) return withPosition(data, ref, position);
	}
	// else the folder is numbered once, in the new order
	order = [...rest.slice(0, index), order[from]!, ...rest.slice(index)];
	return numbered(data, order);
}

/** A row of the list: an entry, how deep it is (0: directly in the shown folder), and whether it's an open folder */
export interface Row {
	readonly entry: Entry;
	readonly depth: number;
	readonly open: boolean;
}

/**
 * The rows the list shows: a folder's contents (`expanded` null), or, as a tree, also the contents of
 * the folders in `expanded`, below each of them, indented.
 */
export function listRows(data: CartulaData, folder: Id | null, sorting: Sorting, expanded: ReadonlySet<string> | null): Row[] {
	const rows: Row[] = [];
	const walk = (parent: Id | null, depth: number) => {
		for (const entry of sortedContents(data, parent, sorting)) {
			const open = entry.kind === 'folder' && expanded !== null && expanded.has(entry.folder.id);
			rows.push({ entry, depth, open });
			// (depth-limited: folders can't be inside themselves, but data being merged could be odd)
			if (open && entry.kind === 'folder' && depth < 64) walk(entry.folder.id, depth + 1);
		}
	};
	walk(folder, 0);
	return rows;
}

/**
 * Moves an entry one place up or down among its neighbors in the custom order (as shown with
 * `sorting`); nothing at either end, or past the other kind with folders on top.
 */
export function stepEntry(data: CartulaData, ref: EntryRef, by: -1 | 1, sorting: Sorting): CartulaData {
	const entry = ref.kind === 'folder' ? findFolder(data, ref.id) : findNote(data, ref.id);
	if (!entry) return data;
	const container = ref.kind === 'folder' ? (entry as Folder).parent : (entry as Note).folder;
	const order = sortedContents(data, container, { ...sorting, by: 'custom' });
	const from = order.findIndex((e) => e.kind === ref.kind && idOf(e) === ref.id);
	const to = from + by;
	const other = order[to];
	if (from < 0 || !other || (sorting.foldersFirst && other.kind !== ref.kind)) return data;
	// down: before the one after the next; up: before the previous
	const before = by < 0 ? other : order[to + 1];
	return moveEntry(data, ref, before ? refOf(before) : null, sorting);
}
