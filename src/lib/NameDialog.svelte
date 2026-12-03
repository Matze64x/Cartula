<!-- Asks for a name (a new folder, renaming a folder or a note). -->
<script lang="ts">
	import { Modal } from 'keel/ui';
	import { isName, toName } from '../core';

	let {
		title,
		value = '',
		action,
		placeholder = '',
		optional = false,
		onsave,
		onclose,
	}: {
		title: string;
		value?: string;
		/** The button, e.g. "Create" */
		action: string;
		placeholder?: string;
		/** Empty is allowed (a note named after its first line) */
		optional?: boolean;
		onsave: (name: string | null) => void;
		onclose: () => void;
	} = $props();

	// (the dialog is made anew for each name: the value it starts with is enough)
	// svelte-ignore state_referenced_locally
	let text = $state(value);
	const name = $derived(toName(text));
	const valid = $derived(optional && text.trim() === '' ? true : name !== null);
	const changed = $derived(name !== null && !isName(text.trim()) ? name : null);

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!valid) return;
		onsave(text.trim() === '' ? null : name);
	}
</script>

<Modal {title} closeButton {onclose}>
	<form onsubmit={submit}>
		<!-- svelte-ignore a11y_autofocus -->
		<input type="text" aria-label="Name" bind:value={text} {placeholder} autofocus autocomplete="off" />
		{#if changed}<p class="muted">Saved as “{changed}” (some characters can’t be in a file name).</p>{/if}
		<div class="buttons">
			<button type="button" onclick={onclose}>Cancel</button>
			<button type="submit" class="primary" disabled={!valid}>{action}</button>
		</div>
	</form>
</Modal>

<style>
	form {
		display: grid;
		gap: 0.75rem;
	}
	.muted {
		margin: 0;
		font-size: 0.85rem;
	}
	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
	}
</style>
