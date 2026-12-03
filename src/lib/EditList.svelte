<!--
	A folder's contents in Edit mode: a tap selects a row (App moves or deletes the selection), and
	each row's handle drags it: onto a folder (or the "up" row, when in a folder) moves it there; with
	the custom order, between two rows changes its place. The rows don't make room while dragging: a
	line shows where it goes, a folder lights up when it would go in.
-->
<script lang="ts" module>
	import type { EntryRef, Id } from '../core';

	export type DropTarget = { readonly into: Id | null } | { readonly before: EntryRef | null };

	/** A row's key in the selection */
	export const keyOf = (r: EntryRef) => `${r.kind === 'folder' ? 'f' : 'n'}${r.id}`;
</script>

<script lang="ts">
	import { stopTouchDefaults } from 'keel/ui';
	import { folderPath, isInside, noteTitle, sortedContents, type CartulaData, type Entry, type Sorting } from '../core';

	let {
		data,
		folder,
		sorting,
		selected = $bindable(),
		ondrop,
	}: {
		data: CartulaData;
		folder: Id | null;
		sorting: Sorting;
		/** The selected rows' keys (`keyOf`) */
		selected: ReadonlySet<string>;
		ondrop: (ref: EntryRef, target: DropTarget) => void;
	} = $props();

	const entries = $derived(sortedContents(data, folder, sorting));
	const refOf = (e: Entry): EntryRef => (e.kind === 'folder' ? { kind: 'folder', id: e.folder.id } : { kind: 'note', id: e.note.id });
	const nameOf = (e: Entry) => (e.kind === 'folder' ? e.folder.name : noteTitle(e.note));
	const parent = $derived(folder === null ? undefined : (folderPath(data, folder).at(-2) ?? null));

	function toggle(e: Entry) {
		const k = keyOf(refOf(e));
		const next = new Set(selected);
		if (next.has(k)) next.delete(k);
		else next.add(k);
		selected = next;
	}

	// ------------------------------------------------------------------ dragging

	let rowElements: HTMLElement[] = $state([]);
	let upElement = $state<HTMLElement>();
	/** The row being dragged, how far, and where it would go (`over`: the row lit up, 'up' or a key) */
	let drag = $state<{ index: number; pointer: number; startY: number; dy: number; target: DropTarget | null; over: string | null } | null>(null);
	let scrollTimer: ReturnType<typeof setInterval> | undefined;
	let lastY = 0;

	function start(e: PointerEvent, index: number) {
		e.preventDefault();
		e.stopPropagation();
		try {
			(e.currentTarget as Element).setPointerCapture(e.pointerId);
		} catch {
			// (a synthetic pointer: the moves still bubble here)
		}
		lastY = e.clientY;
		drag = { index, pointer: e.pointerId, startY: e.clientY + window.scrollY, dy: 0, target: null, over: null };
		// near the top or bottom of the screen, the page scrolls along
		scrollTimer = setInterval(() => {
			const edge = 60;
			const bottom = window.visualViewport?.height ?? window.innerHeight;
			const by = lastY < edge + 60 ? -8 : lastY > bottom - edge ? 8 : 0;
			if (by && drag) {
				window.scrollBy(0, by);
				update(lastY);
			}
		}, 16);
	}

	function move(e: PointerEvent) {
		if (!drag || e.pointerId !== drag.pointer) return;
		lastY = e.clientY;
		update(e.clientY);
	}

	/** What's under the finger: a folder to go into (its middle half), or a gap between rows */
	function update(clientY: number) {
		if (!drag) return;
		const dragged = entries[drag.index]!;
		drag.dy = clientY + window.scrollY - drag.startY;
		let target: DropTarget | null = null;
		let over: string | null = null;
		const up = upElement?.getBoundingClientRect();
		if (up && clientY >= up.top && clientY < up.bottom && parent !== undefined) [target, over] = [{ into: parent?.id ?? null }, 'up'];
		for (let i = 0; i < entries.length && !target; i++) {
			const r = rowElements[i]?.getBoundingClientRect();
			if (!r || clientY < r.top || clientY >= r.bottom) continue;
			const e = entries[i]!;
			const middle = clientY >= r.top + r.height / 4 && clientY < r.bottom - r.height / 4;
			if (e.kind === 'folder' && i !== drag.index && middle && !(dragged.kind === 'folder' && isInside(data, e.folder.id, dragged.folder.id))) [target, over] = [{ into: e.folder.id }, keyOf(refOf(e))];
			else if (sorting.by === 'custom') target = gap(clientY < r.top + r.height / 2 ? i : i + 1, dragged);
		}
		drag.target = target;
		drag.over = over;
	}

	/** Before row `index` (entries.length: the end), if the dragged entry may go there */
	function gap(index: number, dragged: Entry): DropTarget | null {
		const next = entries[index];
		if (sorting.foldersFirst) {
			// (folders stay among the folders, notes among the notes)
			const prev = entries[index - 1];
			if (dragged.kind === 'note' && next?.kind === 'folder') return null;
			if (dragged.kind === 'folder' && prev && prev.kind === 'note') return null;
		}
		return { before: next ? refOf(next) : null };
	}

	function end(e: PointerEvent) {
		if (!drag || e.pointerId !== drag.pointer) return;
		const { index, target } = drag;
		stop();
		if (target) ondrop(refOf(entries[index]!), target);
	}

	function stop() {
		clearInterval(scrollTimer);
		drag = null;
	}

	/** Where the line shows: before row i (entries.length: after the last) */
	const lineAt = $derived.by(() => {
		const t = drag?.target;
		if (!t || !('before' in t)) return null;
		return t.before === null ? entries.length : entries.findIndex((e) => keyOf(refOf(e)) === keyOf(t.before!));
	});
	const intoKey = $derived(drag?.over ?? null);
</script>

<ul class="list" aria-label="Select notes and folders">
	{#if parent !== undefined}
		<li class="up" class:into={intoKey === 'up'} bind:this={upElement}>
			<span aria-hidden="true">↰</span> Drag here to move up to {parent ? parent.name : 'the top'}
		</li>
	{/if}
	{#each entries as e, i (keyOf(refOf(e)))}
		{@const k = keyOf(refOf(e))}
		<li
			class="row"
			class:dragged={drag?.index === i}
			class:into={intoKey === k}
			class:line-before={lineAt === i}
			class:line-after={lineAt === entries.length && i === entries.length - 1}
			style:transform={drag?.index === i ? `translateY(${drag.dy}px)` : undefined}
			bind:this={rowElements[i]}
		>
			<label class="pick">
				<input type="checkbox" checked={selected.has(k)} onchange={() => toggle(e)} aria-label="Select {nameOf(e)}" />
				{#if e.kind === 'folder'}
					<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8z" /></svg>
				{/if}
				<span class="name">{nameOf(e)}</span>
			</label>
			<button
				type="button"
				class="handle"
				aria-label="Drag {nameOf(e)}"
				{@attach stopTouchDefaults}
				onpointerdown={(ev) => start(ev, i)}
				onpointermove={move}
				onpointerup={end}
				onpointercancel={stop}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 7h16v2H4zm0 4h16v2H4zm0 4h16v2H4z" /></svg>
			</button>
		</li>
	{:else}
		<li class="empty">This folder is empty.</li>
	{/each}
</ul>

<style>
	.list {
		list-style: none;
		margin: 0.5rem 0 0;
		padding: 0;
	}
	.row,
	.up {
		display: flex;
		align-items: center;
		min-height: 3.25rem;
		border-bottom: 1px solid var(--border);
		background: var(--bg);
		position: relative;
	}
	.up {
		padding: 0 1rem;
		color: var(--muted);
		gap: 0.5rem;
		border-bottom-style: dashed;
	}
	.pick {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.5rem 0 0.5rem 1rem;
		min-height: var(--tap);
	}
	.pick input {
		width: 1.3rem;
		height: 1.3rem;
		flex: none;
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
	.handle {
		flex: none;
		align-self: stretch;
		min-width: 3rem;
		padding: 0;
		border: none;
		background: none;
		color: var(--muted);
		display: grid;
		place-items: center;
		touch-action: none;
		cursor: grab;
	}
	.handle svg {
		width: 1.4rem;
		height: 1.4rem;
	}
	.dragged {
		z-index: 2;
		background: var(--surface);
		box-shadow: 0 0.25rem 1rem rgb(0 0 0 / 0.6);
		opacity: 0.9;
	}
	.into {
		background: var(--accent-soft);
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.line-before::before,
	.line-after::after {
		content: '';
		position: absolute;
		left: 0.5rem;
		right: 0.5rem;
		height: 3px;
		border-radius: 2px;
		background: var(--accent);
	}
	.line-before::before {
		top: -2px;
	}
	.line-after::after {
		bottom: -2px;
	}
	.empty {
		color: var(--muted);
		padding: 1rem;
		text-align: center;
	}
</style>
