/**
 * The note editor (CodeMirror 6): the Markdown text itself, styled in place after the user's neovim
 * colors (onedark "darker" with treesitter Markdown, user 2026-12-02; light theme and the user's own
 * colors: lib/theme.ts): headings 1–6, list markers, *italic*, **bold**, `code`, links, [ ] and [x]. Everything stays the same size and font: what's
 * shown is exactly what's in the file.
 */
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { defineLanguageFacet, HighlightStyle, Language, LanguageSupport, syntaxHighlighting } from '@codemirror/language';
import { EditorState, Prec, type Extension } from '@codemirror/state';
import { Decoration, EditorView, keymap, MatchDecorator, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { styleTags, Tag, tags as t } from '@lezer/highlight';
import { Emoji, GFM, parser, Subscript, Superscript } from '@lezer/markdown';
import { oncePerPress } from './ios-keys';
import { markupKeymap } from './markdown-keys';

/** The markers that are colored on their own (in Markdown's styles they're one with the other marks) */
const listMark = Tag.define();
const taskMark = Tag.define();
const quoteMark = Tag.define();
const codeMark = Tag.define();

/** The colors are CSS variables (lib/theme.ts sets them for the theme and the user's choices) */
const md = (role: string) => `var(--md-${role})`;

const highlight = HighlightStyle.define([
	{ tag: t.heading1, color: md('h1'), fontWeight: 'bold' },
	{ tag: t.heading2, color: md('h2'), fontWeight: 'bold' },
	{ tag: t.heading3, color: md('h3'), fontWeight: 'bold' },
	{ tag: t.heading4, color: md('h4'), fontWeight: 'bold' },
	{ tag: t.heading5, color: md('h5'), fontWeight: 'bold' },
	{ tag: t.heading6, color: md('h6'), fontWeight: 'bold' },
	{ tag: t.emphasis, color: md('italic'), fontStyle: 'italic' },
	{ tag: t.strong, color: md('bold'), fontWeight: 'bold' },
	{ tag: t.strikethrough, textDecoration: 'line-through' },
	{ tag: [t.monospace, codeMark], color: md('code') },
	{ tag: [t.link, t.url], color: md('link') },
	{ tag: listMark, color: md('list') },
	{ tag: taskMark, color: md('taskOpen') },
	{ tag: [quoteMark, t.comment], color: md('quote') },
	{ tag: t.contentSeparator, color: md('rule') },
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
		'&': { color: 'var(--text)', backgroundColor: 'transparent', height: '100%' },
		'&.cm-focused': { outline: 'none' },
		'.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.5', overflow: 'visible' },
		'.cm-content': { padding: '0.75rem 0 40vh', caretColor: 'var(--text)' },
		'.cm-line': { padding: '0 max(1rem, env(safe-area-inset-left))' },
		'.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--text)', borderLeftWidth: '2px' },
		'&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'var(--editor-selection)' },
		// (around the syntax highlighting's span, which would color it as an unchecked task)
		'.cm-task-done, .cm-task-done span': { color: md('taskDone') },
		'.cm-placeholder': { color: 'var(--muted)' },
	},
	// (no `dark`: the colors come from the page's theme)
);

/**
 * Markdown (with GitHub's tables, task lists, strikethrough; and sub-/superscript and emoji, as
 * lang-markdown had it), straight from the Lezer parser, its markers retagged for coloring. (No
 * @codemirror/lang-markdown: its `markdown()` brings HTML, CSS and JavaScript for embedded code.)
 */
const language = new LanguageSupport(
	new Language(
		defineLanguageFacet(),
		parser.configure([
			GFM,
			Subscript,
			Superscript,
			Emoji,
			{
				props: [
					styleTags({
						ListMark: listMark,
						TaskMarker: taskMark,
						QuoteMark: quoteMark,
						CodeMark: codeMark,
					}),
				],
			},
		]),
		[],
		'markdown',
	),
	// (Enter continues a list or quote, Backspace removes its markup: markdown-keys.ts)
	[Prec.high(keymap.of(markupKeymap))],
);

/** Everything but the document: one per note (each keeps its own undo history) */
export function editorExtensions(onchange: (update: ViewUpdate) => void, extra: Extension[] = []): Extension[] {
	return [
		history(),
		language,
		syntaxHighlighting(highlight),
		checkedTasksPlugin,
		oncePerPress,
		theme,
		EditorView.lineWrapping,
		EditorView.contentAttributes.of({ autocapitalize: 'sentences', autocorrect: 'on', spellcheck: 'true', 'aria-label': 'Note' }),
		keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
		EditorView.updateListener.of(onchange),
		...extra,
	];
}

export { EditorState, EditorView, language as markdownSupport };
