<!--
	The keys of the bar on top of the touch keyboard, for this device (Settings → Keyboard keys).
	Each slot is one line of text (`parseSlot`); changes apply at once.
-->
<script lang="ts">
	import { Modal } from 'keel/ui';
	import { settings } from '../settings.svelte';
	import { DEFAULT_SLOTS, formatSlot, MAX_SLOTS, parseSlot, slotsFrom } from './keys';

	let { onclose }: { onclose: () => void } = $props();

	const defaults = () => DEFAULT_SLOTS.map(formatSlot);
	let lines = $state<string[]>([...(settings.keySlots ?? defaults())]);
	const slots = $derived(slotsFrom(lines));

	function save() {
		settings.keySlots = [...lines];
	}

	function move(i: number, by: -1 | 1) {
		const j = i + by;
		if (j < 0 || j >= lines.length) return;
		[lines[i], lines[j]] = [lines[j]!, lines[i]!];
		save();
	}

	function remove(i: number) {
		lines.splice(i, 1);
		save();
	}

	function add() {
		lines.push('');
		save();
		// (the new line's field, to type into)
		requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`#slot-${lines.length - 1}`)?.focus());
	}

	function reset() {
		settings.keySlots = null;
		lines = defaults();
	}
</script>

<Modal title="Keyboard keys" {onclose}>
	<p class="muted intro">
		The keys on top of the keyboard, on this device. Each line is a key: what a tap types first, then what a long press offers, separated by spaces.
		Put a key with spaces in quotes (<code>"- [ ] "</code>); <code>{'{tab}'}</code> and <code>{'{shift-tab}'}</code> indent and outdent; <code>{'{left}'}</code> <code>{'{right}'}</code> <code>{'{up}'}</code> <code>{'{down}'}</code> move the cursor (held: repeat); <code>{'{cursor}'}</code> is a key to press and drag the cursor around.
	</p>
	<div class="preview" aria-label="Preview">
		{#each slots as s, i (i)}<span class="key">{s.main.label}</span>{/each}
		<span class="key hide" aria-hidden="true">⌄</span>
	</div>
	<ol class="slots">
		{#each lines as line, i (i)}
			{@const slot = parseSlot(line)}
			<li>
				<input
					id="slot-{i}"
					type="text"
					aria-label="Key {i + 1}"
					value={line}
					autocapitalize="off"
					autocomplete="off"
					autocorrect="off"
					spellcheck="false"
					oninput={(e) => {
						lines[i] = e.currentTarget.value;
						save();
					}}
				/>
				<div class="actions">
					<button type="button" aria-label="Move key {i + 1} up" disabled={i === 0} onclick={() => move(i, -1)}>↑</button>
					<button type="button" aria-label="Move key {i + 1} down" disabled={i === lines.length - 1} onclick={() => move(i, 1)}>↓</button>
					<button type="button" class="danger" aria-label="Remove key {i + 1}" onclick={() => remove(i)}>×</button>
				</div>
				{#if !slot}<p class="muted empty">Empty: not shown.</p>{/if}
			</li>
		{/each}
	</ol>
	<div class="buttons">
		<button type="button" disabled={slots.length >= MAX_SLOTS} onclick={add}>Add a key</button>
		<button type="button" onclick={reset}>Reset</button>
		<span class="spacer"></span>
		<button type="button" class="primary" onclick={onclose}>Done</button>
	</div>
	{#if slots.length >= MAX_SLOTS}<p class="muted">{MAX_SLOTS} keys fit on a phone.</p>{/if}
</Modal>

<style>
	.intro {
		margin: 0 0 0.75rem;
		font-size: 0.9rem;
	}
	code {
		font-family: var(--mono);
		-webkit-user-select: all;
		user-select: all;
	}
	.preview {
		display: flex;
		gap: 0.2rem;
		padding: 0.3rem;
		border-radius: 0.5rem;
		background: var(--keybar-bg);
		margin-bottom: 0.75rem;
	}
	.preview .key {
		flex: 1 1 0;
		min-width: 0;
		height: 2.2rem;
		display: grid;
		place-items: center;
		border-radius: 0.35rem;
		background: var(--key-bg);
		font-family: var(--mono);
		overflow: hidden;
	}
	.preview .hide {
		flex: 0 0 2.4rem;
		background: var(--key-hide-bg);
	}
	.slots {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.4rem;
	}
	li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.4rem;
		align-items: center;
	}
	li input {
		font-family: var(--mono);
		width: 100%;
	}
	.actions {
		display: flex;
		gap: 0.25rem;
	}
	.actions button {
		min-width: var(--tap);
		min-height: var(--tap);
		padding: 0;
	}
	.danger {
		color: var(--negative);
	}
	.empty {
		grid-column: 1 / -1;
		margin: 0;
		font-size: 0.8rem;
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
	}
</style>
