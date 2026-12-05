/**
 * Enter and Backspace for Markdown's list items and quotes (our own, instead of lang-markdown's
 * keymap; Keel dependency task 2026-12-05). Line-based: a line's leading markup is its indent, quote
 * markers ("> "), then a list marker ("- ", "* ", "+ ", "1. ", "1) ") with an optional task box
 * ("[ ] ", "[x] ").
 *
 * - Enter in an item or a quote: a new line with the same markup (the next number, an open task box).
 *   On an item or a quote line with nothing after its markup: the markup goes instead (the list or
 *   quote ends there).
 * - Backspace right after a line's markup: removes its last part (the list marker with its task box,
 *   else the last quote marker); the indent stays.
 *
 * Only for one cursor and outside code blocks; else the keys do what they always do.
 */
import { syntaxTree } from '@codemirror/language';
import type { EditorState, StateCommand } from '@codemirror/state';

export interface Markup {
	/** spaces and tabs before everything */
	readonly indent: string;
	/** quote markers, e.g. "> " or "> > " */
	readonly quote: string;
	/** the list marker with what follows it up to the text, e.g. "- ", "12. ", "- [x] "; '' for none */
	readonly item: string;
	/** for an ordered item: its number and delimiter */
	readonly number: { readonly value: number; readonly delimiter: '.' | ')' } | null;
	/** the bullet character of an unordered item */
	readonly bullet: string | null;
	/** the space after the marker (kept for the next item), and whether there's a task box */
	readonly gap: string;
	readonly task: boolean;
}

const MARKUP = /^([ \t]*)((?:>[ \t]?)*)(?:(?:([-*+])|(\d{1,9})([.)]))([ \t]+)(\[[ xX]\][ \t]+)?)?/;

/** The markup at the start of a line (null: none) */
export function markupOf(line: string): Markup | null {
	const m = MARKUP.exec(line)!;
	const [, indent = '', quote = '', bullet, digits, delimiter, gap = '', task] = m;
	const listed = bullet !== undefined || digits !== undefined;
	// (a bullet without a space after it, e.g. "-x" or "**bold**", is text)
	if (!listed && quote === '') return null;
	// (an item marker needs text or the end of the line after its gap: "-  " is fine, "-" alone isn't)
	return {
		indent,
		quote,
		item: listed ? m[0].slice(indent.length + quote.length) : '',
		number: digits !== undefined ? { value: Number(digits), delimiter: delimiter as '.' | ')' } : null,
		bullet: bullet ?? null,
		gap,
		task: task !== undefined,
	};
}

const length = (m: Markup) => m.indent.length + m.quote.length + m.item.length;

/** The markup a new line after this one gets */
export function continued(m: Markup): string {
	const quote = m.quote === '' || /[ \t]$/.test(m.quote) ? m.quote : `${m.quote} `;
	if (m.item === '') return m.indent + quote;
	// (an ordered item's following number keeps the text lined up: "9. " → "10. " and the gap shrinks if it can)
	const marker = m.number ? `${m.number.value + 1}${m.number.delimiter}` : m.bullet!;
	const width = m.number ? `${m.number.value}${m.number.delimiter}`.length : 1;
	const gap = marker.length > width && m.gap.length > 1 ? m.gap.slice(marker.length - width) || ' ' : m.gap;
	return m.indent + quote + marker + gap + (m.task ? '[ ] ' : '');
}

/** In a fenced or indented code block (where "- " is just text) */
function inCode(state: EditorState, pos: number): boolean {
	for (let node: { name: string; parent: unknown } | null = syntaxTree(state).resolveInner(pos, -1); node; node = node.parent as typeof node) if (node.name === 'FencedCode' || node.name === 'CodeBlock') return true;
	return false;
}

/** The cursor, when there's one and nothing is selected */
function cursor(state: EditorState): number | null {
	const { ranges } = state.selection;
	return ranges.length === 1 && ranges[0]!.empty ? ranges[0]!.head : null;
}

/** Enter: continues a list item or quote, or ends it on an empty one */
export const continueMarkup: StateCommand = ({ state, dispatch }) => {
	const pos = cursor(state);
	if (pos === null || inCode(state, pos)) return false;
	const line = state.doc.lineAt(pos);
	const m = markupOf(line.text);
	if (!m || pos < line.from + length(m)) return false;
	if (line.text.slice(length(m)).trim() === '') {
		// nothing after the markup: it goes (the list or quote ends; the indent stays)
		dispatch(state.update({ changes: { from: line.from + m.indent.length, to: line.to }, selection: { anchor: line.from + m.indent.length }, scrollIntoView: true, userEvent: 'delete' }));
		return true;
	}
	const insert = state.lineBreak + continued(m);
	dispatch(state.update({ changes: { from: pos, insert }, selection: { anchor: pos + insert.length }, scrollIntoView: true, userEvent: 'input' }));
	return true;
};

/** Backspace right after a line's markup: removes its list marker (with the task box), else its last quote marker */
export const removeMarkup: StateCommand = ({ state, dispatch }) => {
	const pos = cursor(state);
	if (pos === null || inCode(state, pos)) return false;
	const line = state.doc.lineAt(pos);
	const m = markupOf(line.text);
	if (!m || pos !== line.from + length(m)) return false;
	let from: number;
	if (m.item !== '') from = pos - m.item.length;
	else {
		const last = /(>[ \t]?)$/.exec(m.quote)!;
		from = pos - last[1]!.length;
	}
	dispatch(state.update({ changes: { from, to: pos }, selection: { anchor: from }, scrollIntoView: true, userEvent: 'delete' }));
	return true;
};

export const markupKeymap = [
	{ key: 'Enter', run: continueMarkup },
	{ key: 'Backspace', run: removeMarkup },
];
