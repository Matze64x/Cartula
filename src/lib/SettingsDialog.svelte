<!--
	Settings: Keel's dialog (keel/settings: Appearance, Devices, Data, App in the order every app shares)
	with Cartula's own: Editor colors… under Appearance, and Keyboard on touch screens. Their dialogs
	open next to Keel's, not inside it. Changes apply at once.
-->
<script lang="ts">
	import { touchFirst, type ThemeChoice } from 'keel/ui';
	import { SettingsDialog, SettingsSection } from 'keel/settings';
	import KeyboardDialog from './keyboard/KeyboardDialog.svelte';
	import ColorsDialog from './ColorsDialog.svelte';
	import { shownTheme } from './theme';
	import { settings } from './settings.svelte';
	import { updates } from './updates.svelte';
	import type { CartulaSync } from './sync';
	import type { Workspace } from './workspace.svelte';

	let {
		workspace,
		sync,
		busy,
		loadFailed,
		onimport,
		onexport,
		onclear,
		onclose,
	}: {
		workspace: Workspace;
		sync: CartulaSync;
		/** The data isn't loaded (yet): no file actions */
		busy: boolean;
		/** The stored data couldn't be read: clearing it is the way out */
		loadFailed: boolean;
		/** The file actions; each closes the dialog first. They must start right in the click
		 * (browsers allow a file chooser or download only directly after one) */
		onimport: () => void;
		onexport: () => void;
		/** Deletes the data on this device (Keel asked first); closes the dialog */
		onclear: () => void;
		onclose: () => void;
	} = $props();
	let keyboardOpen = $state(false);
	let colorsOpen = $state(false);
</script>

<SettingsDialog
	bind:theme={() => settings.theme, (v: ThemeChoice) => (settings.theme = v)}
	{workspace}
	{sync}
	{updates}
	{busy}
	{loadFailed}
	clears="all notes and folders"
	{onimport}
	{onexport}
	{onclear}
	{onclose}
>
	{#snippet appearance()}
		<div class="row"><button type="button" onclick={() => (colorsOpen = true)}>Editor colors…</button></div>
	{/snippet}
	{#if touchFirst}
		<SettingsSection title="Keyboard">
			<div class="row"><button type="button" onclick={() => (keyboardOpen = true)}>Keyboard keys…</button></div>
			<p class="muted note">The keys on top of the keyboard. On this device only.</p>
		</SettingsSection>
	{/if}
</SettingsDialog>

{#if colorsOpen}
	<ColorsDialog theme={shownTheme()} onclose={() => (colorsOpen = false)} />
{/if}

{#if keyboardOpen}
	<KeyboardDialog onclose={() => (keyboardOpen = false)} />
{/if}

<style>
	.row {
		display: flex;
		gap: 0.5rem;
	}
</style>
