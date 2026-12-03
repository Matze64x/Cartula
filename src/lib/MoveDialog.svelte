<!--
	Picks where to move notes or folders: the list as the app shows it (one folder at a time, or the
	tree), notes included for orientation. One folder at a time: open folders, then "Move here". Tree: tap
	a folder to choose it (▸ opens it), or "Cartula" for the top. What's being moved (and what's inside a
	moved folder) can't be chosen.
-->
<script lang="ts">
	import { Modal } from 'keel/ui';
	import { findFolder, isInside, listRows, noteTitle, refOf, type CartulaData, type EntryRef, type Id, type Sorting } from '../core';
	import Breadcrumb from './Breadcrumb.svelte';

	let {
		data,
		what,
		start,
		moving,
		sorting,
		tree,
		expanded: initiallyExpanded,
		onmove,
		onclose,
	}: {
		data: CartulaData;
		/** e.g. "“Ideas”" or "3 items" */
		what: string;
		/** The folder to start in (where the moved things are) */
		start: Id | null;
		moving: readonly EntryRef[];
		sorting: Sorting;
		tree: boolean;
		/** The tree's open folders as the list has them (opened and closed here only for picking) */
		expanded: ReadonlySet<string>;
		onmove: (folder: Id | null) => void;
		onclose: () => void;
	} = $props();

	// (the dialog is made anew each time: what it starts with is enough)
	// svelte-ignore state_referenced_locally
	let at = $state<Id | null>(start);
	// svelte-ignore state_referenced_locally
	let open = $state<ReadonlySet<string>>(new Set(initiallyExpanded));
	// svelte-ignore state_referenced_locally
	let chosen = $state<Id | null>(start);

	const movingFolders = $derived(moving.filter((r) => r.kind === 'folder').map((r) => r.id));
	const movingKeys = $derived(new Set(moving.map((r) => `${r.kind}${r.id}`)));
	/** A folder being moved, or inside one: not a place to move to */
	const blocked = (id: Id) => movingFolders.some((m) => isInside(data, id, m));
	const rows = $derived(listRows(data, tree ? null : at, sorting, tree ? open : null));
	const target = $derived(tree ? chosen : at);
	const targetName = $derived(target === null ? 'Cartula' : (findFolder(data, target)?.name ?? 'Cartula'));

	function toggle(id: Id) {
		const next = new Set(open);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		open = next;
	}
</script>

<Modal title={`Move ${what} to`} {onclose}>
	{#if tree}
		<button type="button" class="row top" class:chosen={chosen === null} aria-pressed={chosen === null} onclick={() => (chosen = null)}>Cartula (the top)</button>
	{:else}
		<Breadcrumb {data} folder={at} onopen={(id) => (at = id)} />
		{#if at === null}<p class="where">Cartula (the top)</p>{/if}
	{/if}
	<ul class="rows" aria-label="Folders and notes">
		{#each rows as { entry: e, depth, open: isOpen } (`${e.kind}${refOf(e).id}`)}
			{@const id = refOf(e).id}
			<li style:--depth={depth} class:tree-guides={tree} style:--indent="0rem">
				{#if e.kind === 'folder'}
					{@const no = blocked(id)}
					<div class="row folder" class:chosen={tree && chosen === id}>
						{#if tree}
							<button type="button" class="chevron" class:open={isOpen} aria-label="{isOpen ? 'Close' : 'Open'} {e.folder.name}" onclick={() => toggle(id)}>▸</button>
						{/if}
						<button type="button" class="name" disabled={no} aria-pressed={tree ? chosen === id : undefined} onclick={() => (tree ? (chosen = id) : (at = id))}>
							<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8z" /></svg>
							{e.folder.name}{#if movingKeys.has(`folder${id}`)}<span class="muted"> (moving)</span>{/if}
						</button>
					</div>
				{:else}
					<div class="row note" class:moving={movingKeys.has(`note${id}`)}>{noteTitle(e.note)}</div>
				{/if}
			</li>
		{:else}
			<li class="empty">Empty</li>
		{/each}
	</ul>
	<div class="buttons">
		<button type="button" onclick={onclose}>Cancel</button>
		<button type="button" class="primary" disabled={target !== null && blocked(target)} onclick={() => onmove(target)}>Move to {targetName}</button>
	</div>
</Modal>

<style>
	.rows {
		list-style: none;
		margin: 0.25rem 0 0;
		padding: 0;
	}
	li {
		padding-left: calc(var(--depth, 0) * 1.25rem);
	}
	.row {
		display: flex;
		align-items: center;
		min-height: var(--tap);
		border-bottom: 1px solid var(--border);
	}
	.top {
		width: 100%;
		border: none;
		border-bottom: 1px solid var(--border);
		background: none;
		text-align: left;
		padding: 0 0.5rem;
		color: var(--text);
		font: inherit;
	}
	.where {
		margin: 0.25rem 0.5rem;
		color: var(--muted);
	}
	.chosen {
		background: var(--accent-soft);
	}
	.chevron {
		flex: none;
		border: none;
		background: none;
		padding: 0 0.4rem;
		min-height: var(--tap);
		color: var(--muted);
		transition: transform 0.1s;
	}
	.chevron.open {
		transform: rotate(90deg);
	}
	.name {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: var(--tap);
		border: none;
		background: none;
		text-align: left;
		padding: 0 0.5rem;
		color: var(--text);
		font: inherit;
		font-weight: 600;
	}
	.name:disabled {
		opacity: 0.45;
	}
	.icon {
		width: 1.2rem;
		height: 1.2rem;
		color: var(--accent);
		flex: none;
	}
	.note {
		padding: 0 0.5rem 0 2.2rem;
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.moving {
		font-style: italic;
	}
	.muted {
		color: var(--muted);
		font-weight: 400;
	}
	.empty {
		color: var(--muted);
		padding: 0.75rem 0.5rem;
	}
	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
		margin-top: 0.75rem;
		flex-wrap: wrap;
	}
</style>
