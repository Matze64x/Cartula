/**
 * The file format (JSON), used for storage, export/import and sync: one record per line, sorted by
 * id, so equal data gives equal text.
 *
 * ```json
 * {
 * 	"version": 2,
 * 	"folders": [
 * 		{"id": "12", "name": "Work", "parent": null, "position": null, "edited": "2026-12-02T10:00:00Z"}
 * 	],
 * 	"notes": [
 * 		{"id": "34", "folder": "12", "position": 1, "name": null, "created": "…", "edited": "…", "text": "# Ideas\n…"}
 * 	]
 * }
 * ```
 */
import { compareIds, parseId, type Id } from './ids';
import { isName, isStorableText, type CartulaData, type Folder, type Note } from './model';
import { formatTimestamp, MAX_YEAR, MIN_YEAR, parseTimestamp, type UtcSeconds } from './time';

export const FORMAT_VERSION = 2;
/** Older versions that are still read (1: no positions; read as null) */
const READABLE_VERSIONS: readonly number[] = [1, FORMAT_VERSION];

export interface Issue {
	/** Location in the file, e.g. `notes[3].name` */
	readonly path: string;
	readonly message: string;
}

export type ParseResult =
	| { readonly ok: true; readonly data: CartulaData; readonly warnings: readonly Issue[] }
	| { readonly ok: false; readonly errors: readonly Issue[]; readonly warnings: readonly Issue[] };

const FOLDER_KEYS = ['id', 'name', 'parent', 'position', 'edited'];
const NOTE_KEYS = ['id', 'folder', 'position', 'name', 'created', 'edited', 'text'];
const TIMESTAMP_FORMAT = `timestamp (expected YYYY-MM-DDTHH:MM:SSZ, years ${MIN_YEAR}–${MAX_YEAR})`;
const NAME_RULES = 'Must be a file name: not empty, no white space at the ends, none of / \\ : * ? " < > |, not ending with a dot';

type JsonObject = { readonly [key: string]: unknown };

function isObject(value: unknown): value is JsonObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function join(path: string, key: string): string {
	return path ? `${path}.${key}` : key;
}

class Parser {
	readonly errors: Issue[] = [];
	readonly warnings: Issue[] = [];

	error(path: string, message: string): null {
		this.errors.push({ path, message });
		return null;
	}

	object(value: unknown, path: string, knownKeys: readonly string[]): JsonObject | null {
		if (!isObject(value)) return this.error(path, 'Must be an object');
		for (const key of Object.keys(value)) {
			if (!knownKeys.includes(key)) this.warnings.push({ path: join(path, key), message: 'Unknown key, it will be dropped on save' });
		}
		return value;
	}

	string(object: JsonObject, key: string, path: string): string | null {
		const value = object[key];
		if (typeof value === 'string') {
			if (!isStorableText(value)) return this.error(join(path, key), 'Must not contain an invalid character (a lone surrogate escape)');
			return value;
		}
		return this.error(join(path, key), value === undefined ? 'Missing' : 'Must be a string');
	}

	array(object: JsonObject, key: string, path: string): readonly unknown[] | null {
		const value = object[key];
		if (Array.isArray(value)) return value;
		return this.error(join(path, key), value === undefined ? 'Missing' : 'Must be an array');
	}

	id(object: JsonObject, key: string, path: string): Id | null {
		const text = this.string(object, key, path);
		if (text === null) return null;
		return parseId(text) ?? this.error(join(path, key), 'Must be an id (a whole number from 0 to 2^64 − 1, as a string)');
	}

	/** An id or null */
	optionalId(object: JsonObject, key: string, path: string): Id | null | undefined {
		if (object[key] === null) return null;
		return this.id(object, key, path) ?? undefined;
	}

	name(object: JsonObject, key: string, path: string): string | null {
		const text = this.string(object, key, path);
		if (text !== null && !isName(text)) return this.error(join(path, key), NAME_RULES);
		return text;
	}

	/** A position (a finite number) or null; version 1 had none */
	position(object: JsonObject, path: string): number | null | undefined {
		if (this.v1) return null;
		const value = object['position'];
		if (value === null) return null;
		if (typeof value === 'number' && Number.isFinite(value)) return value;
		this.error(join(path, 'position'), value === undefined ? 'Missing' : 'Must be a number or null');
		return undefined;
	}

	/** The file is version 1 (no positions) */
	v1 = false;

	timestamp(object: JsonObject, key: string, path: string): UtcSeconds | null {
		const text = this.string(object, key, path);
		if (text === null) return null;
		return parseTimestamp(text) ?? this.error(join(path, key), `Must be a ${TIMESTAMP_FORMAT}`);
	}

	folder(value: unknown, path: string): Folder | null {
		const o = this.object(value, path, FOLDER_KEYS);
		if (!o) return null;
		const id = this.id(o, 'id', path);
		const name = this.name(o, 'name', path);
		const parent = this.optionalId(o, 'parent', path);
		const position = this.position(o, path);
		const edited = this.timestamp(o, 'edited', path);
		if (id === null || name === null || parent === undefined || position === undefined || edited === null) return null;
		return { id, name, parent, position, edited };
	}

	note(value: unknown, path: string): Note | null {
		const o = this.object(value, path, NOTE_KEYS);
		if (!o) return null;
		const id = this.id(o, 'id', path);
		const folder = this.optionalId(o, 'folder', path);
		const position = this.position(o, path);
		const name = o['name'] === null ? null : this.name(o, 'name', path);
		const created = this.timestamp(o, 'created', path);
		const edited = this.timestamp(o, 'edited', path);
		const text = this.string(o, 'text', path);
		if (id === null || folder === undefined || position === undefined || (name === null && o['name'] !== null) || created === null || edited === null || text === null) return null;
		if (text.includes('\r')) return this.error(join(path, 'text'), 'Line ends must be \\n');
		if (edited < created) return this.error(join(path, 'edited'), 'Must not be before `created`');
		return { id, folder, position, name, created, edited, text };
	}
}

const byId = <T extends { readonly id: Id }>(a: T, b: T) => compareIds(a.id, b.id);

/** Reads the file format; errors and warnings point to where in the file they are. */
export function parseCartula(content: string): ParseResult {
	let root: unknown;
	try {
		// (a byte order mark, as some Windows editors write)
		root = JSON.parse(content.replace(/^﻿/, ''));
	} catch (e) {
		return { ok: false, errors: [{ path: '', message: `Not valid JSON: ${(e as Error).message}` }], warnings: [] };
	}
	const p = new Parser();
	const failed = (): ParseResult => ({ ok: false, errors: p.errors, warnings: p.warnings });
	const o = p.object(root, '', ['version', 'folders', 'notes']);
	if (!o) return failed();
	const version = o['version'];
	if (typeof version !== 'number' || !READABLE_VERSIONS.includes(version)) {
		p.error(
			'version',
			typeof version === 'number' && Number.isInteger(version) && version > FORMAT_VERSION
				? `The file was written by a newer version of Cartula (format ${version}). Update the app (restart it) to open it.`
				: `Unsupported version ${JSON.stringify(version)}, expected ${FORMAT_VERSION}`,
		);
		return failed();
	}
	p.v1 = version === 1;
	const folderValues = p.array(o, 'folders', '') ?? [];
	const noteValues = p.array(o, 'notes', '') ?? [];
	const folders = folderValues.map((v, i) => p.folder(v, `folders[${i}]`));
	const notes = noteValues.map((v, i) => p.note(v, `notes[${i}]`));
	if (p.errors.length) return failed();

	const ids = new Set<string>();
	const checkUnique = (id: Id, path: string) => {
		if (ids.has(id)) p.error(path, `Duplicate id ${id}`);
		ids.add(id);
	};
	folders.forEach((f, i) => checkUnique(f!.id, `folders[${i}].id`));
	notes.forEach((n, i) => checkUnique(n!.id, `notes[${i}].id`));
	const folderIds = new Set(folders.map((f) => f!.id as string));
	const parentOf = new Map(folders.map((f) => [f!.id as string, f!.parent]));
	folders.forEach((f, i) => {
		if (f!.parent === null) return;
		if (!folderIds.has(f!.parent)) return void p.error(`folders[${i}].parent`, `No folder with id ${f!.parent}`);
		// (a folder inside itself, through its parents)
		let at: Id | null | undefined = f!.parent;
		for (let steps = 0; at != null; steps++, at = parentOf.get(at)) {
			if (at === f!.id || steps > folders.length) return void p.error(`folders[${i}].parent`, 'Folders must not be inside themselves');
		}
	});
	notes.forEach((n, i) => {
		if (n!.folder !== null && !folderIds.has(n!.folder)) p.error(`notes[${i}].folder`, `No folder with id ${n!.folder}`);
	});
	if (p.errors.length) return failed();
	return {
		ok: true,
		data: { folders: sortedBy(folders as Folder[], byId), notes: sortedBy(notes as Note[], byId) },
		warnings: p.warnings,
	};
}

/** Sorted by `compare`: as given if it already is (the data's lists always are), else a sorted copy */
function sortedBy<T>(items: readonly T[], compare: (a: T, b: T) => number): readonly T[] {
	for (let i = 1; i < items.length; i++) if (compare(items[i - 1]!, items[i]!) > 0) return [...items].sort(compare);
	return items;
}

/** A record on one line, with a space after colons and commas for readability */
function line(value: JsonObject): string {
	return `{${Object.entries(value)
		.map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`)
		.join(', ')}}`;
}

function list(lines: readonly string[]): string {
	return lines.length === 0 ? '[]' : `[\n${lines.map((l) => `\t\t${l}`).join(',\n')}\n\t]`;
}

// writing the data again only formats what changed (a note's text is most of the file)
const folderLines = new WeakMap<Folder, string>();
const noteLines = new WeakMap<Note, string>();

function folderToJson(f: Folder): string {
	let text = folderLines.get(f);
	if (text === undefined) folderLines.set(f, (text = line({ id: f.id, name: f.name, parent: f.parent, position: f.position, edited: formatTimestamp(f.edited) })));
	return text;
}

/** A note's line in the file (the records layout stores each note under its own key) */
export function noteToJson(n: Note): string {
	let text = noteLines.get(n);
	if (text === undefined) {
		text = line({ id: n.id, folder: n.folder, position: n.position, name: n.name, created: formatTimestamp(n.created), edited: formatTimestamp(n.edited), text: n.text });
		noteLines.set(n, text);
	}
	return text;
}

const NO_NOTES = '\n\t"notes": []\n';

/** The file text without the notes (`"notes": []`): what storage keeps apart from the notes' lines */
export function serializeWithoutNotes(data: CartulaData): string {
	const folders = sortedBy(data.folders, byId).map(folderToJson);
	return `{\n\t"version": ${FORMAT_VERSION},\n\t"folders": ${list(folders)},${NO_NOTES}}\n`;
}

/**
 * Puts notes' lines (`noteToJson`) into text from `serializeWithoutNotes`. (Records are on one line,
 * so the top-level empty notes list is the only match.) Other text is returned as it is, for the
 * parser to report.
 */
export function withNotes(withoutNotes: string, noteLines: readonly string[]): string {
	// (a function: a string replacement would expand $&, $' and $$ inside the notes' text)
	return withoutNotes.replace(NO_NOTES, () => `\n\t"notes": ${list(noteLines)}\n`);
}

/** Serializes the data (sorted, so equal data gives equal text), with a final newline. */
export function serializeCartula(data: CartulaData): string {
	return withNotes(serializeWithoutNotes(data), sortedBy(data.notes, byId).map(noteToJson));
}
