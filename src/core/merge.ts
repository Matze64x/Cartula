/**
 * Merging two versions of the data (sync between devices: three-way against the version both last
 * agreed on; import: without one). Platform-independent.
 *
 * - Folders and notes by id. Added on one side: kept. Deleted on one side: deleted, unless the other
 *   side changed it meanwhile (then it stays).
 * - A record changed on both sides merges field by field: a field changed on one side takes that
 *   side's value; changed on both, the later edit wins (a conflict).
 * - A note's text merges line by line (`mergeText`). Where both changed the same lines, the merged
 *   note keeps one side's lines and the other side's whole text becomes a new note next to it,
 *   "<title> (conflict)": nothing typed is ever lost. Without a base (import), differing texts are
 *   such a conflict.
 * - Afterwards: a folder that was deleted on one side but still holds something from the other is
 *   restored, and folders moved into each other on two devices are cut loose (moved to the top).
 *
 * The result only depends on the inputs (a conflict copy's id comes from the note's content), so
 * merging again gives the same data.
 */
import { deepEqual } from './equal';
import { compareIds, type Id } from './ids';
import { noteTitle, toName, UNTITLED, type CartulaData, type Folder, type Note } from './model';
import { mergeText } from './text-merge';

export interface MergeResult {
	readonly data: CartulaData;
	/** Fields both sides changed differently (the later edit won), per record */
	readonly conflicts: readonly Id[];
	/** Notes added as conflict copies (another side's text) */
	readonly copies: readonly Id[];
}

type Side = 'ours' | 'theirs';

interface Stamped {
	readonly edited: number;
}

/** The side whose edit is later (equal times: ours, which every round treats the same way) */
function later<T extends Stamped>(ours: T, theirs: T): Side {
	return theirs.edited > ours.edited ? 'theirs' : 'ours';
}

class Merger {
	readonly conflicts = new Set<Id>();
	readonly copies: Note[] = [];
	readonly taken: Set<string>;

	constructor(
		readonly ours: CartulaData,
		readonly theirs: CartulaData,
		base: CartulaData | null,
	) {
		this.taken = new Set([ours, theirs, base ?? ours].flatMap((d) => [...d.folders.map((f) => f.id), ...d.notes.map((n) => n.id)]));
	}

	/** A field: whichever side changed it, or the later one if both did */
	field<T>(id: Id, b: T | undefined, o: T, t: T, winner: Side, hasBase: boolean): T {
		if (deepEqual(o, t)) return o;
		if (hasBase && deepEqual(b, o)) return t;
		if (hasBase && deepEqual(b, t)) return o;
		this.conflicts.add(id);
		return winner === 'ours' ? o : t;
	}

	folder(b: Folder | undefined, o: Folder, t: Folder): Folder {
		if (deepEqual(o, t)) return o;
		if (b && deepEqual(b, o)) return t;
		if (b && deepEqual(b, t)) return o;
		const w = later(o, t);
		return {
			id: o.id,
			name: this.field(o.id, b?.name, o.name, t.name, w, !!b),
			parent: this.field(o.id, b?.parent, o.parent, t.parent, w, !!b),
			position: this.field(o.id, b?.position, o.position, t.position, w, !!b),
			edited: Math.max(o.edited, t.edited) as Folder['edited'],
		};
	}

	note(b: Note | undefined, o: Note, t: Note): Note {
		if (deepEqual(o, t)) return o;
		if (b && deepEqual(b, o)) return t;
		if (b && deepEqual(b, t)) return o;
		const w = later(o, t);
		let text: string;
		if (b) {
			const merged = mergeText(b.text, o.text, t.text);
			text = merged.text;
			if (merged.conflict) this.copy(o.folder === t.folder ? o.folder : null, t);
		} else if (o.text === t.text) text = o.text;
		else {
			// (no base: the later text is the note, the other one a copy)
			const [main, other] = w === 'ours' ? [o, t] : [t, o];
			text = main.text;
			this.copy(null, other);
		}
		return {
			id: o.id,
			folder: this.field(o.id, b?.folder, o.folder, t.folder, w, !!b),
			position: this.field(o.id, b?.position, o.position, t.position, w, !!b),
			name: this.field(o.id, b?.name, o.name, t.name, w, !!b),
			text,
			created: Math.min(o.created, t.created) as Note['created'],
			edited: Math.max(o.edited, t.edited) as Note['edited'],
		};
	}

	/** Keeps `other`'s text as a new note (in `folder`, or where `other` is if null); */
	copy(folder: Id | null, other: Note): void {
		const id = copyId(other, this.taken);
		if (id === null) return; // the same copy exists already
		this.taken.add(id);
		const name = toName(`${noteTitle(other)} (conflict)`) ?? `${UNTITLED} (conflict)`;
		this.copies.push({ id, folder: folder ?? other.folder, position: null, name, text: other.text, created: other.edited, edited: other.edited });
	}
}

/** 64-bit FNV-1a of a note's id and text, as an id (null: that id is taken, i.e. the copy exists) */
function copyId(note: Note, taken: ReadonlySet<string>): Id | null {
	let hash = 0xcbf29ce484222325n;
	const mask = (1n << 64n) - 1n;
	for (const char of `${note.id}\n${note.text}`) {
		hash ^= BigInt(char.codePointAt(0)!);
		hash = (hash * 0x100000001b3n) & mask;
	}
	if (hash === 0n) hash = 1n;
	const id = hash.toString() as Id;
	return taken.has(id) ? null : id;
}

function byIdMap<T extends { readonly id: Id }>(items: readonly T[]): Map<string, T> {
	return new Map(items.map((x) => [x.id, x]));
}

/** Records by id: added and changed kept, deleted dropped unless changed on the other side */
function mergeRecords<T extends { readonly id: Id }>(base: readonly T[] | null, ours: readonly T[], theirs: readonly T[], both: (b: T | undefined, o: T, t: T) => T): T[] {
	const b = byIdMap(base ?? []);
	const o = byIdMap(ours);
	const t = byIdMap(theirs);
	const result: T[] = [];
	for (const id of new Set([...o.keys(), ...t.keys()])) {
		const [bo, oo, to] = [b.get(id), o.get(id), t.get(id)];
		if (oo && to) result.push(both(bo, oo, to));
		else {
			const only = (oo ?? to)!;
			// (in the base and unchanged on the side that still has it: the other side deleted it)
			if (base === null || !bo || !deepEqual(bo, only)) result.push(only);
		}
	}
	return result;
}

const byId = <T extends { readonly id: Id }>(a: T, b: T) => compareIds(a.id, b.id);

export function merge(base: CartulaData | null, ours: CartulaData, theirs: CartulaData): MergeResult {
	if (ours === theirs || deepEqual(ours, theirs)) return { data: ours, conflicts: [], copies: [] };
	const m = new Merger(ours, theirs, base);
	let folders = mergeRecords(base?.folders ?? null, ours.folders, theirs.folders, (b, o, t) => m.folder(b, o, t));
	const notes = [...mergeRecords(base?.notes ?? null, ours.notes, theirs.notes, (b, o, t) => m.note(b, o, t)), ...m.copies];

	// folders still needed (a note or folder in them) that one side deleted come back
	const present = byIdMap(folders);
	const restore = (id: Id | null) => {
		while (id !== null && !present.has(id)) {
			const f = ours.folders.find((x) => x.id === id) ?? theirs.folders.find((x) => x.id === id);
			if (!f) return;
			present.set(id, f);
			id = f.parent;
		}
	};
	notes.forEach((n) => restore(n.folder));
	folders.forEach((f) => restore(f.parent));
	folders = [...present.values()];

	// folders moved into each other on two devices: the cycle is cut where its smallest id is
	folders = cutCycles(folders);
	const notesFinal = notes.map((n) => (n.folder !== null && !present.has(n.folder) ? { ...n, folder: null, position: null } : n));

	return {
		data: { folders: folders.sort(byId), notes: notesFinal.sort(byId) },
		conflicts: [...m.conflicts],
		copies: m.copies.map((c) => c.id),
	};
}

function cutCycles(folders: Folder[]): Folder[] {
	const byIdNow = byIdMap(folders);
	for (const start of folders) {
		const seen: Folder[] = [];
		for (let at: Folder | undefined = byIdNow.get(start.id); at; at = at.parent === null ? undefined : byIdNow.get(at.parent)) {
			if (seen.includes(at)) {
				const cycle = seen.slice(seen.indexOf(at));
				const cut = cycle.reduce((a, b) => (compareIds(a.id, b.id) <= 0 ? a : b));
				byIdNow.set(cut.id, { ...cut, parent: null, position: null });
				break;
			}
			seen.push(at);
		}
	}
	// (a parent that isn't there: to the top)
	return [...byIdNow.values()].map((f) => (f.parent !== null && !byIdNow.has(f.parent) ? { ...f, parent: null, position: null } : f));
}
