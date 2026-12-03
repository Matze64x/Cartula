<!--
	The list in Edit mode: a tap selects a row (App moves or deletes the selection together). With the
	custom order, each row's ↑ ↓ move it a place among its neighbors. In tree view, a folder's ▸ opens it.
	(Dragging was dropped, user 2026-12-03: it felt bad on the phone.)
-->
<script lang="ts" module>
	import type { EntryRef } from '../core';

	/** A row's key in the selection */
	export const keyOf = (r: EntryRef) => `${r.kind === 'folder' ? 'f' : 'n'}${r.id}`;
</script>

<script lang="ts">
	import { listRows, noteTitle, refOf, type CartulaData, type Entry, type Id, type Sorting } from '../core';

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
		/** Tree view: these folders open (null: one folder at a time) */
		expanded: ReadonlySet<string> | null;
		/** The selected rows' keys (`keyOf`) */
		selected: ReadonlySet<string>;
		/** ↑ (-1) or ↓ (1): a place up or down in the custom order */
		onstep: (ref: EntryRef, by: -1 | 1) => void;
		ontoggle: (id: Id) => void;
	} = $props();

	const rows = $derived(listRows(data, expanded ? null : folder, sorting, expanded));
	const nameOf = (e: Entry) => (e.kind === 'folder' ? e.folder.name : noteTitle(e.note));
	const custom = $derived(sorting.by === 'custom');

	function toggle(e: Entry) {
		const k = keyOf(refOf(e));
		const next = new Set(selected);
		if (next.has(k)) next.delete(k);
		else next.add(k);
		selected = next;
	}

	/** Whether a row can go a place up or down: a neighbor in its folder (of its kind, with folders on top) */
	function canStep(index: number, by: -1 | 1): boolean {
		const { entry, depth } = rows[index]!;
		for (let i = index + by; i >= 0 && i < rows.length; i += by) {
			const other = rows[i]!;
			if (other.depth < depth) return false;
			if (other.depth === depth) return !sorting.foldersFirst || other.entry.kind === entry.kind;
		}
		return false;
	}
</script>

<ul class="list" aria-label="Select notes and folders">
	{#each rows as { entry: e, depth, open }, i (keyOf(refOf(e)))}
		{@const k = keyOf(refOf(e))}
		<li class="row" class:tree-guides={!!expanded} style:--depth={depth}>
			<label class="pick">
				{#if e.kind === 'folder'}
					{#if expanded}
						<button type="button" class="chevron" class:open aria-label="{open ? 'Close' : 'Open'} {nameOf(e)}" onclick={(ev) => (ev.preventDefault(), ontoggle(e.folder.id))}>▸</button>
					{/if}
					<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8z" /></svg>
				{/if}
				<span class="name">{nameOf(e)}</span>
				<!-- (on the right: the left side lines up with the list, tree lines included) -->
				<input type="checkbox" checked={selected.has(k)} onchange={() => toggle(e)} aria-label="Select {nameOf(e)}" />
			</label>
			{#if custom}
				<button type="button" class="step" aria-label="Move {nameOf(e)} up" disabled={!canStep(i, -1)} onclick={() => onstep(refOf(e), -1)}>↑</button>
				<button type="button" class="step" aria-label="Move {nameOf(e)} down" disabled={!canStep(i, 1)} onclick={() => onstep(refOf(e), 1)}>↓</button>
			{/if}
		</li>
	{:else}
		<li class="empty">This folder is empty.</li>
	{/each}
</ul>
{#if !custom}<p class="hint">To change the order by hand, choose Custom in the folder’s ⋯ menu.</p>{/if}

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
