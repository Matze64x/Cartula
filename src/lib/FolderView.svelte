<!--
	A folder's contents (the top's at the start), sorted as chosen (this device's `settings.sorting`).
	A tap opens a note or folder; its ⋯ button, a long press (touch) or a right click opens its menu
	(`onaction`). The search field finds notes in all folders by their title and text.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { EmptyState, SelectableList, touchFirst } from 'keel/ui';
	import { folderPath, listRows, noteTitle, type CartulaData, type EntryRef, type Folder, type Id, type Note, type Sorting } from '../core';
	import { formatWhen, snippet } from './display';
	import Breadcrumb from './Breadcrumb.svelte';

	let {
		data,
		folder,
		sorting,
		expanded,
		active,
		onopenfolder,
		onopennote,
		onnewnote,
		onaction,
		ontoggle,
		tools,
	}: {
		data: CartulaData;
		/** null: the top */
		folder: Id | null;
		sorting: Sorting;
		/** All folders as a tree, these open (else one folder at a time) */
		expanded: ReadonlySet<string> | null;
		active: boolean;
		onopenfolder: (id: Id | null) => void;
		onopennote: (id: Id) => void;
		/** The empty list's button: a new note in the shown folder */
		onnewnote: () => void;
		/** A row's menu (rename, move, delete) */
		onaction: (ref: EntryRef) => void;
		/** Tree: a folder's row was tapped (open or close it) */
		ontoggle: (id: Id) => void;
		/** Buttons to the right of the search field (sort and view, Edit) */
		tools?: Snippet;
	} = $props();

	type Item = ({ kind: 'folder'; folder: Folder; count: number; open: boolean } | { kind: 'note'; note: Note; title: string; path: string | null }) & { depth: number };

	const LONG_PRESS_MS = 500;

	let query = $state('');
	let selected = $state<string | null>(null);
	let list = $state<SelectableList<Item, string>>();

	const latestFirst = (a: Item, b: Item) => (a.kind === 'note' && b.kind === 'note' ? b.note.edited - a.note.edited : 0);

	const items = $derived.by((): Item[] => {
		const q = query.trim().toLowerCase();
		if (q) {
			return data.notes
				.map((note) => ({ kind: 'note' as const, note, title: noteTitle(note), path: pathName(note.folder), depth: 0 }))
				.filter((i) => i.title.toLowerCase().includes(q) || i.note.text.toLowerCase().includes(q))
				.sort(latestFirst);
		}
		return listRows(data, expanded ? null : folder, sorting, expanded).map(({ entry: e, depth, open }): Item =>
			e.kind === 'folder' ? { kind: 'folder', folder: e.folder, count: countIn(e.folder.id), open, depth } : { kind: 'note', note: e.note, title: noteTitle(e.note), path: null, depth },
		);
	});

	function countIn(id: Id): number {
		return data.notes.reduce((n, note) => n + (note.folder === id ? 1 : 0), 0) + data.folders.reduce((n, f) => n + (f.parent === id ? 1 : 0), 0);
	}

	function pathName(id: Id | null): string | null {
		return id === null ? null : folderPath(data, id).map((f) => f.name).join(' / ');
	}

	const key = (i: Item) => (i.kind === 'folder' ? `f${i.folder.id}` : `n${i.note.id}`);
	const refOf = (i: Item): EntryRef => (i.kind === 'folder' ? { kind: 'folder', id: i.folder.id } : { kind: 'note', id: i.note.id });

	/** A long press opened the menu: the tap that ends it doesn't open the row too */
	let menuOpened = false;

	function open(i: Item) {
		if (menuOpened) return void (menuOpened = false);
		if (i.kind === 'folder') {
			query = '';
			if (expanded) ontoggle(i.folder.id);
			else onopenfolder(i.folder.id);
		} else onopennote(i.note.id);
	}

	// ------------------------------------------------------------------ long press (touch)

	let hold: { timer: ReturnType<typeof setTimeout>; x: number; y: number; pointer: number } | null = null;

	function holdStart(e: PointerEvent, i: Item) {
		if (e.pointerType === 'mouse') return;
		holdEnd();
		menuOpened = false;
		const timer = setTimeout(() => {
			hold = null;
			menuOpened = true;
			navigator.vibrate?.(15);
			onaction(refOf(i));
		}, LONG_PRESS_MS);
		hold = { timer, x: e.clientX, y: e.clientY, pointer: e.pointerId };
	}

	function holdMove(e: PointerEvent) {
		// (scrolling: not a long press)
		if (hold && e.pointerId === hold.pointer && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) holdEnd();
	}

	function holdEnd() {
		if (hold) clearTimeout(hold.timer);
		hold = null;
	}

	function menuButton(e: MouseEvent, i: Item) {
		// (not the row's click: that would open it)
		e.stopPropagation();
		// (on a phone the menu's closing mustn't give the focus back to it: it would stay lit up)
		if (touchFirst && e.currentTarget instanceof HTMLElement) e.currentTarget.blur();
		onaction(refOf(i));
	}

	/** Back to how the folder starts: no search */
	export function reset() {
		query = '';
		selected = null;
	}

	export function focusList() {
		list?.focus();
	}
</script>

<div class="search">
	<input type="search" placeholder="Search all notes" aria-label="Search all notes" bind:value={query} autocomplete="off" />
	{@render tools?.()}
</div>
{#if !query.trim() && !expanded}<Breadcrumb {data} {folder} onopen={onopenfolder} />{/if}

<SelectableList
	bind:this={list}
	{items}
	{key}
	bind:selected
	label={query.trim() ? 'Search results' : 'Folder contents'}
	{active}
	group="Notes"
	itemName="note or folder"
	onopen={open}
	showSelection={!touchFirst}
>
	{#snippet row(i)}
		<div
			class="row"
			class:tree-guides={!!expanded}
			style:--depth={i.depth}
			role="presentation"
			onpointerdown={(e) => holdStart(e, i)}
			onpointermove={holdMove}
			onpointerup={holdEnd}
			onpointercancel={holdEnd}
			oncontextmenu={(e) => {
				e.preventDefault();
				holdEnd();
				onaction(refOf(i));
			}}
		>
			{#if i.kind === 'folder'}
				<div class="main folder">
					{#if expanded}<span class="chevron" class:open={i.open} aria-hidden="true">▸</span>{/if}
					<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8z" /></svg>
					<span class="name">{i.folder.name}</span>
					<span class="meta">{i.count}</span>
				</div>
			{:else}
				<div class="main note">
					<div class="line">
						<span class="name">{i.title}</span>
						<span class="meta">{formatWhen(i.note.edited)}</span>
					</div>
					{#if i.path}<div class="path">{i.path}</div>{/if}
					{#if snippet(i.note.text, i.note.name === null)}<div class="snippet">{snippet(i.note.text, i.note.name === null)}</div>{/if}
				</div>
			{/if}
			<button type="button" class="more" tabindex="-1" aria-label="Actions for {i.kind === 'folder' ? i.folder.name : i.title}" onclick={(e) => menuButton(e, i)}>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4m6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4m6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4" /></svg>
			</button>
		</div>
	{/snippet}
	{#snippet empty()}
		{#if query.trim()}<p class="empty">No note has this.</p>
		{:else}<EmptyState text={folder === null ? 'No notes yet.' : 'This folder is empty.'} action="New note" onaction={onnewnote} />{/if}
	{/snippet}
</SelectableList>

<style>
	.search {
		padding: 0.75rem max(1rem, env(safe-area-inset-right)) 0.5rem max(1rem, env(safe-area-inset-left));
	}
	.search {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.search input {
		flex: 1;
		min-width: 0;
	}
	.row {
		display: flex;
		align-items: center;
		min-height: var(--tap);
	}
	.main {
		flex: 1;
		min-width: 0;
		padding: 0.6rem 0 0.6rem calc(1rem + var(--depth, 0) * 1.25rem);
	}
	.chevron {
		width: 0.8rem;
		color: var(--muted);
		transition: transform 0.1s;
	}
	.chevron.open {
		transform: rotate(90deg);
	}
	.more {
		flex: none;
		align-self: stretch;
		min-width: var(--tap);
		padding: 0;
		border: none;
		background: none;
		color: var(--muted);
		display: grid;
		place-items: center;
	}
	@media (hover: hover) {
		.more:hover {
			color: var(--text);
		}
	}
	.more svg {
		width: 1.2rem;
		height: 1.2rem;
	}
	.folder {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	.icon {
		width: 1.2rem;
		height: 1.2rem;
		color: var(--accent);
		flex: none;
	}
	.line {
		display: flex;
		align-items: baseline;
		gap: 0.75rem;
	}
	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 600;
	}
	.meta,
	.path {
		color: var(--muted);
		font-size: 0.85rem;
		flex: none;
	}
	.snippet {
		color: var(--muted);
		font-size: 0.9rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		margin-top: 0.15rem;
	}
	.empty {
		color: var(--muted);
		padding: 1rem;
		text-align: center;
	}
</style>
