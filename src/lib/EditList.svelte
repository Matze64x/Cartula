<!--
	The list in Edit mode: a tap selects a row (App moves or deletes the selection together). It's shown
	in the custom order with the folders among the notes, as a tree (in folders view, of the shown folder,
	with folders opened only here): a row's ↑ ↓ move it like a line in an outline, past its neighbors and
	into and out of open folders (core `stepTarget`). The moved row stays under the finger: the page
	scrolls by as much as the row moved.
	(Dragging was dropped, user 2026-12-03: it felt bad on the phone.)
-->
<script lang="ts" module>
	import type { EntryRef } from '../core';

	/** A row's key in the selection */
	export const keyOf = (r: EntryRef) => `${r.kind === 'folder' ? 'f' : 'n'}${r.id}`;
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import { ARRANGED, listRows, noteTitle, refOf, stepTarget, type CartulaData, type Entry, type Id, type Sorting } from '../core';

	let {
		data,
		folder,
		sorting,
		expanded,
		selected = $bindable(),
		onstep,
		ontoggle,
	}: {
		data: CartulaData;
		folder: Id | null;
		sorting: Sorting;
		/** Tree view: these folders open (null: one folder at a time, its folders opened here) */
		expanded: ReadonlySet<string> | null;
		/** The selected rows' keys (`keyOf`) */
		selected: ReadonlySet<string>;
		/** ↑ (-1) or ↓ (1) (`stepEntry` below the shown root with these folders open); done when saved */
		onstep: (ref: EntryRef, by: -1 | 1, open: ReadonlySet<string>) => Promise<void>;
		/** Tree view: opens or closes a folder */
		ontoggle: (id: Id) => void;
	} = $props();

	/** Folders view: the folders opened here */
	let local = $state<ReadonlySet<string>>(new Set());
	const open = $derived(expanded ?? local);
	const root = $derived(expanded ? null : folder);
	const rows = $derived(listRows(data, root, ARRANGED, open));
	const nameOf = (e: Entry) => (e.kind === 'folder' ? e.folder.name : noteTitle(e.note));
	const arranged = $derived(sorting.by === ARRANGED.by && sorting.foldersFirst === ARRANGED.foldersFirst);
	const elements: Record<string, HTMLElement> = {};

	function toggleOpen(id: Id) {
		if (expanded) return ontoggle(id);
		const next = new Set(local);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		local = next;
	}

	/** Moves a row; then scrolls so it stays where it was on the screen (under the finger) */
	async function step(e: Entry, by: -1 | 1) {
		const k = keyOf(refOf(e));
		const before = elements[k]?.getBoundingClientRect().top;
		await onstep(refOf(e), by, open);
		await tick();
		const after = elements[k]?.getBoundingClientRect().top;
		if (before !== undefined && after !== undefined) window.scrollBy(0, after - before);
	}

	function toggle(e: Entry) {
		const k = keyOf(refOf(e));
		const next = new Set(selected);
		if (next.has(k)) next.delete(k);
		else next.add(k);
		selected = next;
	}
</script>

<ul class="list" aria-label="Select notes and folders">
	{#each rows as { entry: e, depth, open: isOpen } (keyOf(refOf(e)))}
		{@const k = keyOf(refOf(e))}
		<li class="row tree-guides" style:--depth={depth} bind:this={elements[k]}>
			<label class="pick">
				{#if e.kind === 'folder'}
					<button type="button" class="chevron" class:open={isOpen} aria-label="{isOpen ? 'Close' : 'Open'} {nameOf(e)}" onclick={(ev) => (ev.preventDefault(), toggleOpen(e.folder.id))}>▸</button>
					<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8z" /></svg>
				{/if}
				<span class="name">{nameOf(e)}</span>
				<!-- (on the right: the left side lines up with the list, tree lines included) -->
				<input type="checkbox" checked={selected.has(k)} onchange={() => toggle(e)} aria-label="Select {nameOf(e)}" />
			</label>
			<button type="button" class="step" aria-label="Move {nameOf(e)} up" disabled={!stepTarget(data, refOf(e), -1, root, open)} onclick={() => step(e, -1)}>↑</button>
			<button type="button" class="step" aria-label="Move {nameOf(e)} down" disabled={!stepTarget(data, refOf(e), 1, root, open)} onclick={() => step(e, 1)}>↓</button>
		</li>
	{:else}
		<li class="empty">This folder is empty.</li>
	{/each}
</ul>
{#if !arranged}<p class="hint">Shown in your own order, folders among the notes. ↑ ↓ change it and sort the list this way.</p>{/if}

<style>
	.list {
		list-style: none;
		margin: 0.25rem 0 0;
		padding: 0;
	}
	.row {
		display: flex;
		align-items: center;
		min-height: 3.25rem;
		border-bottom: 1px solid var(--border);
		padding-right: max(0.5rem, env(safe-area-inset-right));
	}
	.pick {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.5rem 0.5rem 0.5rem calc(1rem + var(--depth, 0) * 1.25rem);
		min-height: var(--tap);
	}
	.pick input {
		width: 1.3rem;
		height: 1.3rem;
		flex: none;
		margin-left: auto;
	}
	.chevron {
		flex: none;
		width: 0.8rem;
		border: none;
		background: none;
		padding: 0;
		color: var(--muted);
		transition: transform 0.1s;
	}
	.chevron.open {
		transform: rotate(90deg);
	}
	.icon {
		width: 1.2rem;
		height: 1.2rem;
		color: var(--accent);
		flex: none;
	}
	.name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 600;
	}
	.step {
		flex: none;
		min-width: var(--tap);
		min-height: var(--tap);
		padding: 0;
		margin-left: 0.25rem;
	}
	.empty {
		color: var(--muted);
		padding: 1rem;
		text-align: center;
	}
	.hint {
		color: var(--muted);
		font-size: 0.85rem;
		margin: 0.75rem 1rem;
	}
</style>
