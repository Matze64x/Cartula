<script lang="ts">
	import type { ChangeCounts } from '../core';
	import { plural } from './display';
	import { Modal } from 'keel/ui';
	import type { ImportCandidate } from './workspace.svelte';

	let { candidate, onapply, onclose }: { candidate: ImportCandidate; onapply: (name: 'here' | 'file') => void; onclose: () => void } = $props();

	/** The profile's name when the file names it differently: the one here, or the file's */
	let keepName = $state<'here' | 'file'>('here');

	function describe(counts: ChangeCounts, what: string): string | null {
		const parts = [counts.added && `${counts.added} added`, counts.changed && `${counts.changed} changed`].filter(Boolean);
		return parts.length ? `${what}: ${parts.join(', ')}` : null;
	}

	const changes = $derived(candidate.ok ? [describe(candidate.plan.changes.notes, 'Notes'), describe(candidate.plan.changes.folders, 'Folders')].filter((x) => x !== null) : []);
	const copies = $derived(candidate.ok ? candidate.plan.merge.copies.length : 0);
</script>

<Modal title={`Import “${candidate.fileName}”`} {onclose}>
	{#if !candidate.ok}
		<p class="error">The file can't be imported:</p>
		<ul class="issues">
			{#each candidate.errors.slice(0, 20) as issue, i (i)}
				<li><code>{issue.path || 'file'}</code> {issue.message}</li>
			{/each}
			{#if candidate.errors.length > 20}<li>… and {candidate.errors.length - 20} more</li>{/if}
		</ul>
		<div class="buttons">
			<!-- svelte-ignore a11y_autofocus -->
			<button onclick={onclose} autofocus>OK</button>
		</div>
	{:else}
		{@const into = candidate.profile}
		{#if into}
			<p class="into">{into.pid === null ? `Into a new profile “${into.name}”` : `Merge into “${into.name}”`}</p>
			{#if into.nameInFile}
				<fieldset class="name">
					<legend>Name</legend>
					<label><input type="radio" bind:group={keepName} value="here" /> {into.name}</label>
					<label><input type="radio" bind:group={keepName} value="file" /> {into.nameInFile}</label>
				</fieldset>
			{/if}
		{/if}
		{#if changes.length === 0}
			<p>Nothing new in this file.</p>
		{:else}
			<p>Importing (nothing is removed):</p>
			<ul>
				{#each changes as line (line)}<li>{line}</li>{/each}
			</ul>
		{/if}
		{#if copies > 0}
			<p>{plural(copies, 'note')} differ from yours: the file’s version is added as “(conflict)”.</p>
		{/if}
		{#if candidate.warnings.length > 0}
			<details>
				<summary>{plural(candidate.warnings.length, 'note')} about the file</summary>
				<ul class="issues">
					{#each candidate.warnings as issue, i (i)}<li><code>{issue.path}</code> {issue.message}</li>{/each}
				</ul>
			</details>
		{/if}
		<p class="hint">You can undo the import afterwards.</p>
		<div class="buttons">
			<!-- svelte-ignore a11y_autofocus -->
			<button onclick={onclose} autofocus>Cancel</button>
			<button class="primary" onclick={() => onapply(keepName)}>Import</button>
		</div>
	{/if}
</Modal>

<style>
	.issues {
		max-height: 40vh;
		overflow: auto;
		font-size: 0.9rem;
	}
	.into {
		font-weight: 600;
	}
	.name {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1rem;
		border: none;
		padding: 0;
		margin: 0 0 1rem;
	}
	.name label {
		display: inline-flex;
		flex-direction: row;
		align-items: center;
		gap: 0.35rem;
		margin: 0;
	}
	.name input {
		margin: 0;
	}
	.name legend {
		padding: 0;
		margin-bottom: 0.25rem;
		color: var(--muted);
	}
	.error {
		color: var(--negative);
	}
	.hint {
		font-size: 0.85rem;
		color: var(--muted);
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.5rem;
	}
</style>
