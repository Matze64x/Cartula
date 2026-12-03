<!--
	The note editor: one CodeMirror view, always in the page (iOS shows the keyboard only for an
	element focused right in the tap, so a new note must be focusable before it exists). Typing is
	saved 400 ms after it pauses, when another note opens and when the app goes to the background.
	A new note is created by its first save: leaving it empty creates nothing.

	Changes from elsewhere (sync, another tab): a save merges what was typed into the note as it is
	then (`saveTyped`: line by line, a "(conflict)" note where both changed the same lines). The
	editor takes the note's text over only while nothing typed is waiting to be saved.
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { Annotation, Prec, Transaction } from '@codemirror/state';
	import { keymap, type ViewUpdate } from '@codemirror/view';
	import { cursorCharLeft, cursorCharRight, cursorLineDown, cursorLineUp, indentLess, indentMore } from '@codemirror/commands';
	import type { KeyAction } from './keyboard/keys';
	import { attempt, showError } from 'keel/ui';
	import { findNote, saveTyped, titleFromText, UNTITLED, type CartulaData, type Id } from '../core';
	import { EditorState, EditorView, editorExtensions } from './editor/setup';
	import type { Workspace } from './workspace.svelte';

	let {
		workspace,
		active,
		onleave,
		onfocuschange,
		bottomInset = 0,
	}: {
		workspace: Workspace;
		/** Shown (else it waits, invisible, for the next note) */
		active: boolean;
		/** Escape was pressed, or the open note was deleted elsewhere */
		onleave: (reason: 'escape' | 'deleted') => void;
		/** The text got or lost the cursor (and with it, on a phone, the keyboard) */
		onfocuschange?: (focused: boolean) => void;
		/** What covers the bottom of the screen (the keyboard bar): the cursor is kept above it */
		bottomInset?: number;
	} = $props();

	const SAVE_DELAY_MS = 400;
	const RETRY_MS = 3000;

	/** Marks changes that came from elsewhere (nothing to save, not undoable) */
	const remote = Annotation.define<boolean>();

	let container: HTMLDivElement;
	let view: EditorView | undefined;

	/** One opened note (or new one): its saves run against what the editor knows of it */
	interface Session {
		/** The note (null: new, not saved yet); a note deleted elsewhere and saved again gets a new id */
		id: Id | null;
		/** Where it goes if it has to be created (again) */
		place: { folder: Id | null; name: string | null };
		/** The note's text as stored, as far as this editor knows: what typing is merged against */
		stored: string;
		/** Saves queued and not finished */
		saving: number;
		/** Anything was queued (a new note emptied again is still saved) */
		queued: boolean;
	}

	/** The open note's session (a plain object, changed in place by its saves) */
	let current: Session = { id: null, place: { folder: null, name: null }, stored: '', saving: 0, queued: false };
	/** `current.id`, for what's shown */
	let currentId = $state<Id | null>(null);
	/** Typed but not queued for saving yet */
	let pending = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	/** Saves run one after the other */
	let saving: Promise<void> = Promise.resolve();
	/** Each note's editor state (its undo history and cursor) while the app runs */
	const states = new Map<string, EditorState>();
	/** Typing whose save failed after its note was left: shown and saved again when it's opened */
	const unsaved = new Map<string, string>();
	/** The open note's beginning, for its title */
	let head = $state('');

	/** The open note (null: a new one, not saved yet) */
	export function openId(): Id | null {
		return currentId;
	}

	/** The open note's title, as typed (its name if it has one) */
	export function title(): string {
		const note = currentId === null ? undefined : findNote(workspace.data, currentId);
		return note?.name ?? titleFromText(head) ?? UNTITLED;
	}

	const extensions = () =>
		editorExtensions(onUpdate, [
			EditorView.updateListener.of((u) => {
				if (u.focusChanged) onfocuschange?.(u.view.hasFocus);
			}),
			EditorView.scrollMargins.of(() => ({ bottom: bottomInset })),
			Prec.high(
				keymap.of([
					{
						key: 'Escape',
						run: (v) => {
							if (!v.state.selection.main.empty) return false;
							onleave('escape');
							return true;
						},
					},
				]),
			),
		]);

	function readHead(state: EditorState) {
		head = state.doc.sliceString(0, Math.min(state.doc.length, 2000));
	}

	function schedule(ms: number) {
		clearTimeout(timer);
		timer = setTimeout(() => void save(), ms);
	}

	function onUpdate(update: ViewUpdate) {
		if (!update.docChanged) return;
		readHead(update.state);
		if (update.transactions.every((tr) => tr.annotation(remote))) return;
		pending = true;
		schedule(SAVE_DELAY_MS);
	}

	/** Replaces the text by the smallest change, so the cursor stays where it is */
	function replaceDoc(text: string) {
		if (!view) return;
		const old = view.state.doc.toString();
		if (old === text) return;
		let start = 0;
		while (start < old.length && start < text.length && old[start] === text[start]) start++;
		let endOld = old.length;
		let endNew = text.length;
		while (endOld > start && endNew > start && old[endOld - 1] === text[endNew - 1]) {
			endOld--;
			endNew--;
		}
		view.dispatch({
			changes: { from: start, to: endOld, insert: text.slice(start, endNew) },
			annotations: [remote.of(true), Transaction.addToHistory.of(false)],
		});
	}

	/** Queues saving what's typed (taken now; saved after the saves before it) */
	function save(): Promise<void> {
		clearTimeout(timer);
		if (!pending || !view) return saving;
		pending = false;
		const s = current;
		const text = view.state.doc.toString();
		if (s.id === null && !s.queued && text.trim() === '') return saving;
		s.queued = true;
		s.saving++;
		saving = saving.then(async () => {
			let result: ReturnType<typeof saveTyped> | null = null;
			const ok = await attempt(showError, () =>
				workspace.edit(
					s.id === null ? 'New note' : 'Edit note',
					(d, now) => {
						result = saveTyped(d, s.id, s.stored, text, now, s.place);
						return result.data;
					},
					{ undoable: false },
				),
			);
			s.saving--;
			if (ok && result) {
				const r: ReturnType<typeof saveTyped> = result;
				s.id = r.id;
				s.stored = findNote(workspace.data, r.id)?.text ?? text;
				if (s === current) currentId = s.id;
			} else if (s === current) {
				// (tried again in a moment, with what's typed by then)
				pending = true;
				schedule(RETRY_MS);
			} else if (s.id !== null) unsaved.set(s.id, text);
			if (s === current) reconcile(workspace.data);
		});
		return saving;
	}

	/** Saves what's typed and waits for it */
	export function flush(): Promise<void> {
		return save();
	}

	function stash() {
		if (view && current.id !== null) states.set(current.id, view.state);
	}

	function show(state: EditorState) {
		view!.setState(state);
		readHead(state);
	}

	/** Opens a note (`focus`: puts the cursor into it, where it was last); false: it's gone */
	export function open(id: Id, focus: boolean): boolean {
		void save();
		const note = findNote(workspace.data, id);
		if (!note || !view) return false;
		stash();
		current = { id, place: { folder: note.folder, name: note.name }, stored: note.text, saving: 0, queued: false };
		currentId = id;
		show(states.get(id) ?? EditorState.create({ doc: note.text, extensions: extensions() }));
		pending = false;
		const lost = unsaved.get(id);
		unsaved.delete(id);
		replaceDoc(lost ?? note.text);
		if (lost !== undefined) {
			pending = true;
			schedule(SAVE_DELAY_MS);
		}
		if (focus) view.focus();
		else view.contentDOM.blur();
		return true;
	}

	/** An empty new note in `folder`, with the cursor in it (call right in the tap: iOS shows the keyboard only then) */
	export function startNew(folder: Id | null) {
		void save();
		if (!view) return;
		stash();
		current = { id: null, place: { folder, name: null }, stored: '', saving: 0, queued: false };
		currentId = null;
		show(EditorState.create({ doc: '', extensions: extensions() }));
		pending = false;
		view.focus();
	}

	/** A key of the keyboard bar */
	export function runKey(action: KeyAction) {
		if (!view) return;
		if (action.kind === 'indent') indentMore(view);
		else if (action.kind === 'outdent') indentLess(view);
		else if (action.kind === 'step') ({ left: cursorCharLeft, right: cursorCharRight, up: cursorLineUp, down: cursorLineDown })[action.direction](view);
		else if (action.kind === 'text') view.dispatch(view.state.replaceSelection(action.text), { scrollIntoView: true, userEvent: 'input.type' });
	}

	/** Where the cursor key's drag started: the text cursor's middle, in page coordinates */
	let drag: { x: number; y: number } | null = null;

	/**
	 * The cursor key (keyboard bar): the text cursor follows the finger by as much as it moved, freely
	 * in both directions; the page scrolls along at the edges (page coordinates, so that doesn't add up).
	 */
	export function cursorDrag(phase: 'start' | 'move' | 'end', dx = 0, dy = 0) {
		if (!view) return;
		if (phase === 'end') return void (drag = null);
		if (phase === 'start') {
			const c = view.coordsAtPos(view.state.selection.main.head);
			drag = c ? { x: c.left + window.scrollX, y: (c.top + c.bottom) / 2 + window.scrollY } : null;
			return;
		}
		if (!drag) return;
		const pos = view.posAtCoords({ x: drag.x + dx - window.scrollX, y: drag.y + dy - window.scrollY }, false);
		if (pos === view.state.selection.main.head && view.state.selection.main.empty) return;
		view.dispatch({ selection: { anchor: pos }, scrollIntoView: true, userEvent: 'select.pointer' });
	}

	/** Takes the cursor out of the text, which closes a touch keyboard */
	export function hideKeyboard() {
		view?.contentDOM.blur();
	}

	/** Saves and lets go of the keyboard */
	export function close(): Promise<void> {
		const saved = save();
		stash();
		view?.contentDOM.blur();
		return saved;
	}

	/** The open note changed elsewhere: shown, unless typing waits to be saved (its save merges) */
	function reconcile(data: CartulaData) {
		const s = current;
		if (!active || s.id === null || !view || pending || s.saving > 0) return;
		const note = findNote(data, s.id);
		if (!note) return onleave('deleted');
		s.stored = note.text;
		s.place = { folder: note.folder, name: note.name };
		replaceDoc(note.text);
	}

	$effect(() => {
		const data = workspace.data;
		untrack(() => reconcile(data));
	});

	onMount(() => {
		view = new EditorView({ parent: container, state: EditorState.create({ doc: '', extensions: extensions() }) });
		const hidden = () => {
			if (document.visibilityState === 'hidden') void save();
		};
		document.addEventListener('visibilitychange', hidden);
		window.addEventListener('pagehide', hidden);
		return () => {
			document.removeEventListener('visibilitychange', hidden);
			window.removeEventListener('pagehide', hidden);
			view?.destroy();
		};
	});
</script>

<div class="editor" class:active bind:this={container}></div>

<style>
	.editor {
		min-height: calc(100dvh - 4rem);
		font-size: 1rem;
	}
	/* waiting for the next note: invisible, but still focusable (see the top) */
	.editor:not(.active) {
		position: fixed;
		top: 0;
		left: 0;
		width: 100%;
		height: 1px;
		min-height: 0;
		overflow: hidden;
		opacity: 0;
		pointer-events: none;
	}
	/* (text in a note can be selected and copied, unlike the rest of the app) */
	.editor :global(.cm-content) {
		-webkit-user-select: text;
		user-select: text;
		-webkit-touch-callout: default;
	}
</style>
