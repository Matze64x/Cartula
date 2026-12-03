<!--
	The editor's Markdown colors, per theme, on this device (Settings → Editor colors). Changes apply
	at once; each color can go back to its default (the user's neovim colors), or all of a theme's.
-->
<script lang="ts">
	import { Modal, Segmented } from 'keel/ui';
	import { settings } from './settings.svelte';
	import { colorsFor, DEFAULT_COLORS, ROLES, type Role, type Theme } from './theme';

	let { theme: initial, onclose }: { theme: Theme; onclose: () => void } = $props();

	// (the dialog is made anew each time: the theme it starts with is enough)
	// svelte-ignore state_referenced_locally
	let theme = $state<Theme>(initial);
	const colors = $derived(colorsFor(theme, settings.colors));
	const changed = $derived(settings.colors[theme]);

	function set(role: Role, color: string) {
		const own = { ...settings.colors[theme] };
		if (color === DEFAULT_COLORS[theme][role]) delete own[role];
		else own[role] = color;
		settings.colors = { ...settings.colors, [theme]: own };
	}

	function reset(role: Role | null) {
		const own = { ...settings.colors[theme] };
		if (role) delete own[role];
		settings.colors = { ...settings.colors, [theme]: role ? own : {} };
	}

	const vars = $derived(ROLES.map((r) => `--p-${r.id}: ${colors[r.id]}`).join('; '));
</script>

<Modal title="Editor colors" {onclose}>
	<div class="which">
		<Segmented
			label="Theme"
			options={[
				{ value: 'dark', label: 'Dark' },
				{ value: 'light', label: 'Light' },
			]}
			bind:value={theme}
		/>
	</div>
	<!-- (a few lines of Markdown in this theme's colors) -->
	<pre class="preview {theme}" style={vars} aria-label="Preview"><span class="h1"># Heading 1</span>
<span class="h2">## Heading 2</span>  <span class="h3">### 3</span>  <span class="h4">#### 4</span>  <span class="h5">##### 5</span>  <span class="h6">###### 6</span>
<span class="list">-</span> <span class="taskOpen">[ ]</span> open  <span class="list">-</span> <span class="taskDone">[x]</span> done
<span class="italic">*italic*</span> <span class="bold">**bold**</span> <span class="code">`code`</span> <span class="link">[link](url)</span>
<span class="quote">&gt;</span> a quote
<span class="rule">---</span></pre>
	<ul class="roles">
		{#each ROLES as r (r.id)}
			<li>
				<label for="color-{r.id}" class="name">{r.label}</label>
				<input id="color-{r.id}" type="color" value={colors[r.id]} oninput={(e) => set(r.id, e.currentTarget.value)} />
				<button type="button" class="reset" aria-label="Reset {r.label}" disabled={!changed[r.id]} onclick={() => reset(r.id)}>↺</button>
			</li>
		{/each}
	</ul>
	<div class="buttons">
		<button type="button" disabled={Object.keys(changed).length === 0} onclick={() => reset(null)}>Reset all {theme === 'dark' ? 'dark' : 'light'} colors</button>
		<span class="spacer"></span>
		<button type="button" class="primary" onclick={onclose}>Done</button>
	</div>
	<p class="muted">On this device only. The defaults are the neovim colors.</p>
</Modal>

<style>
	.which {
		margin-bottom: 0.75rem;
	}
	.preview {
		margin: 0 0 0.75rem;
		padding: 0.6rem 0.75rem;
		border-radius: 0.5rem;
		border: 1px solid var(--border);
		font-family: var(--mono);
		font-size: 0.85rem;
		line-height: 1.5;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.preview.dark {
		background: #000000;
		color: #ffffff;
	}
	.preview.light {
		background: #ffffff;
		color: #000000;
	}
	.preview .h1 {
		color: var(--p-h1);
		font-weight: bold;
	}
	.preview .h2 {
		color: var(--p-h2);
		font-weight: bold;
	}
	.preview .h3 {
		color: var(--p-h3);
		font-weight: bold;
	}
	.preview .h4 {
		color: var(--p-h4);
		font-weight: bold;
	}
	.preview .h5 {
		color: var(--p-h5);
		font-weight: bold;
	}
	.preview .h6 {
		color: var(--p-h6);
		font-weight: bold;
	}
	.preview .list {
		color: var(--p-list);
	}
	.preview .taskOpen {
		color: var(--p-taskOpen);
	}
	.preview .taskDone {
		color: var(--p-taskDone);
	}
	.preview .italic {
		color: var(--p-italic);
		font-style: italic;
	}
	.preview .bold {
		color: var(--p-bold);
		font-weight: bold;
	}
	.preview .code {
		color: var(--p-code);
	}
	.preview .link {
		color: var(--p-link);
	}
	.preview .quote {
		color: var(--p-quote);
	}
	.preview .rule {
		color: var(--p-rule);
	}
	.roles {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.3rem;
	}
	li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto;
		gap: 0.5rem;
		align-items: center;
	}
	.name {
		font-family: var(--mono);
	}
	input[type='color'] {
		width: 3.5rem;
		height: var(--tap);
		padding: 0.15rem;
		border: 1px solid var(--control-border);
		border-radius: 0.4rem;
		background: none;
	}
	.reset {
		min-width: var(--tap);
		min-height: var(--tap);
		padding: 0;
	}
	.buttons {
		display: flex;
		gap: 0.5rem;
		margin-top: 0.75rem;
		flex-wrap: wrap;
	}
	.spacer {
		flex: 1;
	}
	.muted {
		color: var(--muted);
		font-size: 0.85rem;
		margin: 0.5rem 0 0;
	}
</style>
