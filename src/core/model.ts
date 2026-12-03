/**
 * Cartula's data: Markdown notes in folders. Platform-independent (no DOM, no Node).
 *
 * Folders and notes have ids, so renaming or moving one changes only its own record (and merges
 * with an edit of its contents on another device). The data is immutable: a change makes new objects
 * and keeps the unchanged ones.
 */
import type { Id } from './ids';
import type { UtcSeconds } from './time';

export interface Folder {
	readonly id: Id;
	/** A file system name: see `isName` */
	readonly name: string;
	/** null: at the top */
	readonly parent: Id | null;
	/** Its place in its folder's custom order (null: none yet; see `sortedContents`) */
	readonly position: number | null;
	readonly edited: UtcSeconds;
}

export interface Note {
	readonly id: Id;
	/** null: at the top */
	readonly folder: Id | null;
	/** Its place in its folder's custom order (null: none yet; see `sortedContents`) */
	readonly position: number | null;
	/** The file name without `.md` (see `isName`), or null: named after its first line (`noteTitle`) */
	readonly name: string | null;
	/** Markdown, as typed (line ends `\n`) */
	readonly text: string;
	readonly created: UtcSeconds;
	/** The last change of the note's text, name or folder (never goes back, see `stamp` in edit.ts; not its position) */
	readonly edited: UtcSeconds;
}

export interface CartulaData {
	/** Sorted by id (`compareIds`) */
	readonly folders: readonly Folder[];
	/** Sorted by id (`compareIds`) */
	readonly notes: readonly Note[];
}

export const EMPTY_DATA: CartulaData = Object.freeze({ folders: Object.freeze([]), notes: Object.freeze([]) });

/** The longest name (in UTF-16 units): file systems allow 255 bytes, `.md` and UTF-8 need some of them */
export const MAX_NAME_LENGTH = 120;

/** Text that can be stored as UTF-8 (no lone surrogate halves) */
export function isStorableText(text: string): boolean {
	return !LONE_SURROGATE.test(text);
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/**
 * A folder's or note's name, usable as a file name on every system: not empty, no white space at the
 * ends, no control characters, none of / \ : * ? " < > |, not ending with a dot, not . or ..
 */
export function isName(name: string): boolean {
	return (
		name.length > 0 &&
		name.length <= MAX_NAME_LENGTH &&
		name === name.trim() &&
		isStorableText(name) &&
		!/[\u0000-\u001f\u007f/\\:*?"<>|]/.test(name) &&
		!name.endsWith('.')
	);
}

/**
 * Typed text as a name: the forbidden characters replaced by similar ones or dropped, white space
 * collapsed, shortened. null: nothing usable is left.
 */
export function toName(text: string): string | null {
	let name = text
		.replace(/[\u0000-\u001f\u007f]+/g, ' ')
		.replace(/[/\\|]/g, '-')
		.replace(/:/g, '.')
		.replace(/[*?"<>]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	if (name.length > MAX_NAME_LENGTH) name = name.slice(0, MAX_NAME_LENGTH).trim();
	// (a cut surrogate pair)
	if (!isStorableText(name)) name = name.slice(0, -1);
	name = name.replace(/[.\s]+$/, '');
	return isName(name) ? name : null;
}

export const UNTITLED = 'Untitled';

/**
 * A note's title: its name, or else its first line with text (without a heading's #s and the
 * Markdown around words), or "Untitled".
 */
export function noteTitle(note: Pick<Note, 'name' | 'text'>): string {
	return note.name ?? titleFromText(note.text) ?? UNTITLED;
}

/** A line of Markdown as plain text: without a heading's #s, list and quote markers, link targets and emphasis marks */
export function plainLine(line: string): string {
	return line
		.replace(/^\s{0,3}#{1,6}(?:\s+|$)/, '')
		.replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, '')
		.replace(/^\s*>\s?/, '')
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/[*_`~]+/g, '')
		.trim();
}

/** The name a note's first line with text gives (null: none) */
export function titleFromText(text: string): string | null {
	for (const line of text.split('\n', 50)) {
		const name = toName(plainLine(line));
		if (name) return name;
	}
	return null;
}
