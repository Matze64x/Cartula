/**
 * The note editor (CodeMirror 6): the Markdown text itself, styled in place after the user's neovim
 * colors (onedark "darker" with treesitter Markdown, user 2026-12-02): headings 1–6 in green, pink,
 * cyan, red, purple, orange (with their #s), list markers red, *italic* yellow, **bold** red, `code`
 * orange, links light blue, [ ] red and [x] green. Everything stays the same size and font: what's
 * shown is exactly what's in the file.
 */
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdownKeymap, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, Language, LanguageSupport, syntaxHighlighting } from '@codemirror/language';
import { EditorState, Prec, type Extension } from '@codemirror/state';
import { Decoration, EditorView, keymap, MatchDecorator, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { styleTags, Tag, tags as t } from '@lezer/highlight';
import type { MarkdownParser } from '@lezer/markdown';

/** The markers that are colored on their own (in Markdown's styles they're one with the other marks) */
const listMark = Tag.define();
const taskMark = Tag.define();
const quoteMark = Tag.define();
const codeMark = Tag.define();

const COLORS = {
	h1: '#00ff00',
	h2: '#ff00ff',
	h3: '#00ffff',
	h4: '#ff0000',
	h5: '#bf68d9',
	h6: '#ff8800',
	list: '#ff0000',
	italic: '#ffff00',
	bold: '#ff0000',
	code: '#ff8800',
	link: '#32bfff',
	unchecked: '#ff0000',
	checked: '#00ff00',
	grey: '#666666',
	rule: '#bf68d9',
};

const highlight = HighlightStyle.define([
	{ tag: t.heading1, color: COLORS.h1, fontWeight: 'bold' },
	{ tag: t.heading2, color: COLORS.h2, fontWeight: 'bold' },
	{ tag: t.heading3, color: COLORS.h3, fontWeight: 'bold' },
	{ tag: t.heading4, color: COLORS.h4, fontWeight: 'bold' },
	{ tag: t.heading5, color: COLORS.h5, fontWeight: 'bold' },
	{ tag: t.heading6, color: COLORS.h6, fontWeight: 'bold' },
	{ tag: t.emphasis, color: COLORS.italic, fontStyle: 'italic' },
	{ tag: t.strong, color: COLORS.bold, fontWeight: 'bold' },
	{ tag: t.strikethrough, textDecoration: 'line-through' },
	{ tag: [t.monospace, codeMark], color: COLORS.code },
	{ tag: [t.link, t.url], color: COLORS.link },
	{ tag: listMark, color: COLORS.list },
	{ tag: taskMark, color: COLORS.unchecked },
	{ tag: [quoteMark, t.comment], color: COLORS.grey },
	{ tag: t.contentSeparator, color: COLORS.rule },
]);

/** A checked task's [x] in green (the parser has one node for [ ] and [x]) */
const checkedTasks = new MatchDecorator({
	regexp: /^(\s*(?:[-*+]|\d+[.)])\s+)(\[[xX]\])/gm,
	decorate: (add, from, _to, match) => {
		const start = from + match[1]!.length;
		add(start, start + 3, Decoration.mark({ class: 'cm-task-done' }));
	},
});

const checkedTasksPlugin = ViewPlugin.fromClass(
	class {
		decorations: DecorationSet;
		constructor(view: EditorView) {
			this.decorations = checkedTasks.createDeco(view);
		}
		update(update: ViewUpdate) {
			this.decorations = checkedTasks.updateDeco(update, this.decorations);
		}
	},
	{ decorations: (v) => v.decorations },
);

const theme = EditorView.theme(
	{
		'&': { color: '#ffffff', backgroundColor: 'transparent', height: '100%' },
		'&.cm-focused': { outline: 'none' },
		'.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.5', overflow: 'visible' },
		'.cm-content': { padding: '0.75rem 0 40vh', caretColor: '#ffffff' },
		'.cm-line': { padding: '0 max(1rem, env(safe-area-inset-left))' },
		'.cm-cursor, .cm-dropCursor': { borderLeftColor: '#ffffff', borderLeftWidth: '2px' },
		'&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: '#323641' },
		// (around the syntax highlighting's span, which would color it as an unchecked task)
		'.cm-task-done, .cm-task-done span': { color: COLORS.checked },
		'.cm-placeholder': { color: COLORS.grey },
	},
	{ dark: true },
);

/**
 * Markdown (with GitHub's tables, task lists, strikethrough), its markers retagged for coloring.
 * (Not `markdown()`: it brings HTML, CSS and JavaScript for embedded code, half a megabyte.)
 */
const language = new LanguageSupport(
	new Language(
		markdownLanguage.data,
		(markdownLanguage.parser as MarkdownParser).configure({
			props: [
				styleTags({
					ListMark: listMark,
					TaskMarker: taskMark,
					QuoteMark: quoteMark,
					CodeMark: codeMark,
				}),
			],
		}),
		[],
		'markdown',
	),
	// (Enter continues a list or quote, Backspace removes its marker)
	[Prec.high(keymap.of(markdownKeymap))],
);

/** Everything but the document: one per note (each keeps its own undo history) */
export function editorExtensions(onchange: (update: ViewUpdate) => void, extra: Extension[] = []): Extension[] {
	return [
		history(),
		language,
		syntaxHighlighting(highlight),
		checkedTasksPlugin,
		theme,
		EditorView.lineWrapping,
		EditorView.contentAttributes.of({ autocapitalize: 'sentences', autocorrect: 'on', spellcheck: 'true', 'aria-label': 'Note' }),
		keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
		EditorView.updateListener.of(onchange),
		...extra,
	];
}

export { EditorState, EditorView };
