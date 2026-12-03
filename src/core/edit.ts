/**
 * Changes of the data, as pure functions. Invariants they keep (and the parser checks):
 * - ids are unique across folders and notes; lists are sorted by id;
 * - a folder's parent and a note's folder exist; no folder is inside itself;
 * - names are file names (`isName`); texts have `\n` line ends;
 * - `edited` never goes back (`stamp`), and only changes when something changed.
 * A change that changes nothing returns the same `data` object (no undo entry, nothing saved).
 */
import { compareIds, newId, type Id } from './ids';
import { isName, isStorableText, noteTitle, toName, UNTITLED, type CartulaData, type Folder, type Note } from './model';
import { mergeText } from './text-merge';
import { isUtcSeconds, type UtcSeconds } from './time';

export class EditError extends Error {}

function checkNow(now: UtcSeconds): void {
	if (!isUtcSeconds(now)) throw new EditError(`Invalid time ${now}`);
}

/** The time a changed record gets: now, or just after its previous change if the clock is behind that */
export function stamp(old: { edited: UtcSeconds } | undefined, now: UtcSeconds): UtcSeconds {
	if (!old || old.edited < now) return now;
	// (at the very end of the supported years: the same time; the merge then decides by content)
	const next = old.edited + 1;
	return isUtcSeconds(next) ? next : old.edited;
}

function checkName(name: string): void {
	if (!isName(name)) throw new EditError(`Invalid name ${JSON.stringify(name)}`);
}

/** Text as stored: `\n` line ends */
export function normalizeText(text: string): string {
	const normal = text.includes('\r') ? text.replace(/\r\n?/g, '\n') : text;
	if (!isStorableText(normal)) throw new EditError('The text contains an invalid character');
	return normal;
}

function ids(data: CartulaData): Set<string> {
	return new Set([...data.folders.map((f) => f.id), ...data.notes.map((n) => n.id)]);
}

/** Inserts into a list sorted by id */
function inserted<T extends { readonly id: Id }>(items: readonly T[], item: T): T[] {
	const at = items.findIndex((x) => compareIds(x.id, item.id) > 0);
	const copy = [...items];
	copy.splice(at < 0 ? items.length : at, 0, item);
	return copy;
}

export function findNote(data: CartulaData, id: Id): Note | undefined {
	return data.notes.find((n) => n.id === id);
}

export function findFolder(data: CartulaData, id: Id): Folder | undefined {
	return data.folders.find((f) => f.id === id);
}

function noteOrThrow(data: CartulaData, id: Id): Note {
	const note = findNote(data, id);
	if (!note) throw new EditError('The note was deleted meanwhile.');
	return note;
}

function folderOrThrow(data: CartulaData, id: Id): Folder {
	const folder = findFolder(data, id);
	if (!folder) throw new EditError('The folder was deleted meanwhile.');
	return folder;
}

function checkFolder(data: CartulaData, folder: Id | null): void {
	if (folder !== null) folderOrThrow(data, folder);
}

function replaceNote(data: CartulaData, note: Note): CartulaData {
	return { ...data, notes: data.notes.map((n) => (n.id === note.id ? note : n)) };
}

function replaceFolder(data: CartulaData, folder: Folder): CartulaData {
	return { ...data, folders: data.folders.map((f) => (f.id === folder.id ? folder : f)) };
}

// ------------------------------------------------------------------ notes

/** A new note (named after its first line until it gets a name) */
export function addNote(data: CartulaData, folder: Id | null, now: UtcSeconds, text = '', name: string | null = null): { data: CartulaData; id: Id } {
	checkNow(now);
	checkFolder(data, folder);
	if (name !== null) checkName(name);
	const id = newId(ids(data));
	const note: Note = { id, folder, position: null, name, text: normalizeText(text), created: now, edited: now };
	return { data: { ...data, notes: inserted(data.notes, note) }, id };
}

export function setNoteText(data: CartulaData, id: Id, text: string, now: UtcSeconds): CartulaData {
	checkNow(now);
	const note = noteOrThrow(data, id);
	const normal = normalizeText(text);
	if (note.text === normal) return data;
	return replaceNote(data, { ...note, text: normal, edited: stamp(note, now) });
}

/** null: named after its first line again */
export function renameNote(data: CartulaData, id: Id, name: string | null, now: UtcSeconds): CartulaData {
	checkNow(now);
	const note = noteOrThrow(data, id);
	if (name !== null) checkName(name);
	if (note.name === name) return data;
	return replaceNote(data, { ...note, name, edited: stamp(note, now) });
}

export function moveNote(data: CartulaData, id: Id, folder: Id | null, now: UtcSeconds): CartulaData {
	checkNow(now);
	const note = noteOrThrow(data, id);
	checkFolder(data, folder);
	if (note.folder === folder) return data;
	return replaceNote(data, { ...note, folder, position: null, edited: stamp(note, now) });
}

/**
 * Saves what was typed into a note (the editor's save): `text` was typed on top of `base`. If the
 * note changed meanwhile (a sync, another tab), the typing is merged into it line by line; where both
 * changed the same lines, the typed lines win and the other text is kept as a "(conflict)" note next
 * to it. A note that's gone (deleted elsewhere; or `id` null: a new note) is created again with
 * `text`, in `place` (its folder if that's still there, and its name).
 */
export function saveTyped(
	data: CartulaData,
	id: Id | null,
	base: string,
	text: string,
	now: UtcSeconds,
	place: { folder: Id | null; name: string | null },
): { data: CartulaData; id: Id; copy: Id | null } {
	const note = id === null ? undefined : findNote(data, id);
	if (!note) {
		const folder = place.folder !== null && findFolder(data, place.folder) ? place.folder : null;
		const r = addNote(data, folder, now, text, place.name);
		return { ...r, copy: null };
	}
	const normal = normalizeText(text);
	if (note.text === base || note.text === normal) return { data: setNoteText(data, note.id, normal, now), id: note.id, copy: null };
	const merged = mergeText(normalizeText(base), normal, note.text);
	let next = setNoteText(data, note.id, merged.text, now);
	if (!merged.conflict) return { data: next, id: note.id, copy: null };
	const r = addNote(next, note.folder, now, note.text, toName(`${noteTitle(note)} (conflict)`) ?? `${UNTITLED} (conflict)`);
	next = r.data;
	return { data: next, id: note.id, copy: r.id };
}

export function deleteNote(data: CartulaData, id: Id): CartulaData {
	if (!findNote(data, id)) return data;
	return { ...data, notes: data.notes.filter((n) => n.id !== id) };
}

// ------------------------------------------------------------------ folders

export function addFolder(data: CartulaData, parent: Id | null, name: string, now: UtcSeconds): { data: CartulaData; id: Id } {
	checkNow(now);
	checkFolder(data, parent);
	checkName(name);
	const id = newId(ids(data));
	return { data: { ...data, folders: inserted(data.folders, { id, name, parent, position: null, edited: now }) }, id };
}

export function renameFolder(data: CartulaData, id: Id, name: string, now: UtcSeconds): CartulaData {
	checkNow(now);
	const folder = folderOrThrow(data, id);
	checkName(name);
	if (folder.name === name) return data;
	return replaceFolder(data, { ...folder, name, edited: stamp(folder, now) });
}

/** Whether `folder` is `ancestor` or inside it */
export function isInside(data: CartulaData, folder: Id | null, ancestor: Id): boolean {
	const parents = new Map(data.folders.map((f) => [f.id, f.parent]));
	for (let at = folder, steps = 0; at !== null && at !== undefined && steps <= data.folders.length; at = parents.get(at) ?? null, steps++) {
		if (at === ancestor) return true;
	}
	return false;
}

export function moveFolder(data: CartulaData, id: Id, parent: Id | null, now: UtcSeconds): CartulaData {
	checkNow(now);
	const folder = folderOrThrow(data, id);
	checkFolder(data, parent);
	if (folder.parent === parent) return data;
	if (parent !== null && isInside(data, parent, id)) throw new EditError('A folder can’t be moved into itself.');
	return replaceFolder(data, { ...folder, parent, position: null, edited: stamp(folder, now) });
}

/** The folder and everything in it */
export function deleteFolder(data: CartulaData, id: Id): CartulaData {
	if (!findFolder(data, id)) return data;
	const gone = new Set(data.folders.filter((f) => isInside(data, f.id, id)).map((f) => f.id as string));
	return {
		folders: data.folders.filter((f) => !gone.has(f.id)),
		notes: data.notes.filter((n) => n.folder === null || !gone.has(n.folder)),
	};
}

/** The folders and notes directly in a folder (null: the top) */
export function contentsOf(data: CartulaData, folder: Id | null): { folders: Folder[]; notes: Note[] } {
	return { folders: data.folders.filter((f) => f.parent === folder), notes: data.notes.filter((n) => n.folder === folder) };
}

/** The path from the top to a folder (empty for the top) */
export function folderPath(data: CartulaData, folder: Id | null): Folder[] {
	const path: Folder[] = [];
	for (let at = folder; at !== null && path.length <= data.folders.length; ) {
		const f = findFolder(data, at);
		if (!f) break;
		path.unshift(f);
		at = f.parent;
	}
	return path;
}
