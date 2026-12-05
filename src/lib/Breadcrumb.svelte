<!-- Where the list is: ‹ (up one folder) and the path from the top, each part tappable. Not at the top. -->
<script lang="ts">
	import { ICONS } from './icons';
	import { folderPath, type CartulaData, type Id } from '../core';

	let { data, folder, onopen }: { data: CartulaData; folder: Id | null; onopen: (folder: Id | null) => void } = $props();

	const path = $derived(folderPath(data, folder));
</script>

{#if path.length > 0}
	<nav class="crumbs" aria-label="Folder path">
		<button type="button" class="up" aria-label="Back" title="Esc" onclick={() => onopen(path.at(-2)?.id ?? null)}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d={ICONS.back} /></svg>
		</button>
		<ol>
			<li><button type="button" class="part" onclick={() => onopen(null)}>Cartula</button></li>
			{#each path as f, i (f.id)}
				<li>
					<span class="sep" aria-hidden="true">›</span>
					{#if i === path.length - 1}<span class="part current" aria-current="page">{f.name}</span>{:else}<button type="button" class="part" onclick={() => onopen(f.id)}>{f.name}</button>{/if}
				</li>
			{/each}
		</ol>
	</nav>
{/if}

<style>
	.crumbs {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0 max(1rem, env(safe-area-inset-right)) 0.25rem max(0.5rem, env(safe-area-inset-left));
	}
	.up {
		flex: none;
		min-width: var(--tap);
		min-height: var(--tap);
		padding: 0;
		border: none;
		background: none;
		color: var(--text);
		display: grid;
		place-items: center;
	}
	.up svg {
		width: 1.5rem;
		height: 1.5rem;
	}
	ol {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.15rem;
		min-width: 0;
	}
	li {
		display: flex;
		align-items: center;
		gap: 0.15rem;
		min-width: 0;
	}
	.part {
		border: none;
		background: none;
		padding: 0.2rem 0.25rem;
		color: var(--accent);
		font: inherit;
		overflow-wrap: anywhere;
		text-align: left;
	}
	.current {
		color: var(--text);
		font-weight: 600;
	}
	.sep {
		color: var(--muted);
	}
</style>
