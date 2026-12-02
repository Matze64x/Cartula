<!--
	A folder's contents (the top's at the start): its folders (by name), then its notes (the latest
	changed first). A tap opens one. The search field finds notes in all folders by their title and text.
-->
<script lang="ts">
	import { SelectableList, touchFirst } from 'keel/ui';
	import { contentsOf, folderPath, noteTitle, type CartulaData, type Folder, type Id, type Note } from '../core';
	import { formatWhen, snippet } from './display';

	let {
		data,
		folder,
		active,
		onopenfolder,
		onopennote,
	}: {
		data: CartulaData;
		/** null: the top */
		folder: Id | null;
		active: boolean;
		onopenfolder: (id: Id) => void;
		onopennote: (id: Id) => void;
	} = $props();

	type Item = { kind: 'folder'; folder: Folder; count: number } | { kind: 'note'; note: Note; title: string; path: string | null };

	let query = $state('');
	let selected = $state<string | null>(null);
	let list = $state<SelectableList<Item, string>>();

	const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
	const latestFirst = (a: Item, b: Item) => (a.kind === 'note' && b.kind === 'note' ? b.note.edited - a.note.edited : 0);

	const items = $derived.by((): Item[] => {
		const q = query.trim().toLowerCase();
		if (q) {
			return data.notes
				.map((note) => ({ kind: 'note' as const, note, title: noteTitle(note), path: pathName(note.folder) }))
				.filter((i) => i.title.toLowerCase().includes(q) || i.note.text.toLowerCase().includes(q))
				.sort(latestFirst);
		}
		const { folders, notes } = contentsOf(data, folder);
		return [
			...folders.sort((a, b) => byName(a.name, b.name)).map((f) => ({ kind: 'folder' as const, folder: f, count: countIn(f.id) })),
			...notes.map((note) => ({ kind: 'note' as const, note, title: noteTitle(note), path: null })).sort(latestFirst),
		];
	});

	function countIn(id: Id): number {
		return data.notes.reduce((n, note) => n + (note.folder === id ? 1 : 0), 0) + data.folders.reduce((n, f) => n + (f.parent === id ? 1 : 0), 0);
	}

	function pathName(id: Id | null): string | null {
		return id === null ? null : folderPath(data, id).map((f) => f.name).join(' / ');
	}

	const key = (i: Item) => (i.kind === 'folder' ? `f${i.folder.id}` : `n${i.note.id}`);

	function open(i: Item) {
		if (i.kind === 'folder') {
			query = '';
			onopenfolder(i.folder.id);
		} else onopennote(i.note.id);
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
</div>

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
		{#if i.kind === 'folder'}
			<div class="row folder">
				<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8z" /></svg>
				<span class="name">{i.folder.name}</span>
				<span class="meta">{i.count}</span>
			</div>
		{:else}
			<div class="row note">
				<div class="line">
					<span class="name">{i.title}</span>
					<span class="meta">{formatWhen(i.note.edited)}</span>
				</div>
				{#if i.path}<div class="path">{i.path}</div>{/if}
				{#if snippet(i.note.text, i.note.name === null)}<div class="snippet">{snippet(i.note.text, i.note.name === null)}</div>{/if}
			</div>
		{/if}
	{/snippet}
	{#snippet empty()}
		<p class="empty">{query.trim() ? 'No note has this.' : folder === null ? 'No notes yet. Tap + to write one.' : 'This folder is empty.'}</p>
	{/snippet}
</SelectableList>

<style>
	.search {
		padding: 0.75rem max(1rem, env(safe-area-inset-right)) 0.5rem max(1rem, env(safe-area-inset-left));
	}
	.search input {
		width: 100%;
	}
	.row {
		padding: 0.6rem 1rem;
		min-height: var(--tap);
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
