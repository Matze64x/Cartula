<!-- Picks the folder to move a note or folder to (a folder can't go into itself). -->
<script lang="ts">
	import { Modal } from 'keel/ui';
	import { isInside, type CartulaData, type Folder, type Id } from '../core';

	let {
		data,
		what,
		current,
		moving = null,
		onmove,
		onclose,
	}: {
		data: CartulaData;
		/** e.g. "“Ideas”" */
		what: string;
		/** Where it is now */
		current: Id | null;
		/** The folder(s) being moved (they and what's inside them aren't offered) */
		moving?: Id | readonly Id[] | null;
		onmove: (folder: Id | null) => void;
		onclose: () => void;
	} = $props();

	const byName = (a: Folder, b: Folder) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

	const movingFolders = $derived(moving === null ? [] : typeof moving === 'string' ? [moving] : moving);

	/** The folders as a tree, depth first */
	const rows = $derived.by(() => {
		const out: { folder: Folder; depth: number }[] = [];
		const walk = (parent: Id | null, depth: number) => {
			for (const f of data.folders.filter((x) => x.parent === parent).sort(byName)) {
				if (movingFolders.some((m) => isInside(data, f.id, m))) continue;
				out.push({ folder: f, depth });
				walk(f.id, depth + 1);
			}
		};
		walk(null, 0);
		return out;
	});
</script>

<Modal title={`Move ${what} to`} {onclose}>
	<ul class="folders">
		<li><button type="button" disabled={current === null} onclick={() => onmove(null)}>Top</button></li>
		{#each rows as r (r.folder.id)}
			<li style:--depth={r.depth + 1}>
				<button type="button" disabled={current === r.folder.id} onclick={() => onmove(r.folder.id)}>{r.folder.name}</button>
			</li>
		{/each}
	</ul>
	<div class="buttons"><button type="button" onclick={onclose}>Cancel</button></div>
</Modal>

<style>
	.folders {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.25rem;
	}
	li {
		padding-left: calc(var(--depth, 0) * 1rem);
	}
	li button {
		width: 100%;
		text-align: left;
		min-height: var(--tap);
	}
	.buttons {
		display: flex;
		justify-content: flex-end;
		margin-top: 0.75rem;
	}
</style>
