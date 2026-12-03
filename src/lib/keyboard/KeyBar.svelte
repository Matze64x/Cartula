<!--
	The bar of keys on top of the touch keyboard (shown by App while a note has the cursor on a touch
	screen). It sits at the bottom of what the keyboard leaves visible (`visualViewport`). A tap types
	a slot's main key; holding it opens its more keys above it: slide to one and let go. The last button
	hides the keyboard (iOS has none of its own). The cursor key works like iOS's space bar trackpad:
	press and drag, and the text cursor follows the finger.
	Pressing a key must not take the focus from the note (the keyboard would close): presses are
	handled with pointer events, and the touch's default (focus, text selection) is stopped.
-->
<script lang="ts">
	import { onDestroy } from 'svelte';
	import { stopTouchDefaults } from 'keel/ui';
	import type { Key, KeyAction, Slot } from './keys';

	let {
		slots,
		onkey,
		oncursor,
		onhide,
		height = $bindable(0),
	}: {
		slots: readonly Slot[];
		onkey: (action: KeyAction) => void;
		/** The cursor key: pressed (`start`), the finger moved by dx/dy since (`move`), let go (`end`) */
		oncursor: (phase: 'start' | 'move' | 'end', dx?: number, dy?: number) => void;
		onhide: () => void;
		/** The bar's height (the editor keeps the cursor above it) */
		height?: number;
	} = $props();

	// (as Cogito's Sudoku pad locks a digit)
	const LONG_PRESS_MS = 200;
	/** A held arrow key: repeats after this, then every REPEAT_MS (as a hardware key roughly does) */
	const REPEAT_DELAY_MS = 400;
	const REPEAT_MS = 60;

	/** Where the bar's bottom is: the bottom of the visible part of the page */
	let bottom = $state(typeof window === 'undefined' ? 0 : (window.visualViewport?.height ?? window.innerHeight));
	$effect(() => {
		const vv = window.visualViewport;
		const place = () => {
			bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
			innerHeight = window.innerHeight;
		};
		place();
		vv?.addEventListener('resize', place);
		vv?.addEventListener('scroll', place);
		window.addEventListener('resize', place);
		return () => {
			vv?.removeEventListener('resize', place);
			vv?.removeEventListener('scroll', place);
			window.removeEventListener('resize', place);
		};
	});

	/** The slot being pressed, and its long-press menu once open */
	let press = $state<{
		slot: number;
		pointer: number;
		timer: ReturnType<typeof setTimeout> | undefined;
		cursor: { x: number; y: number } | null;
		/** An arrow key: it acted on the press already (and repeats while held) */
		repeats?: boolean;
		stop?: () => void;
	} | null>(null);
	let menu = $state<{ slot: number; left: number; chosen: number } | null>(null);
	let menuElement = $state<HTMLElement>();
	let bar: HTMLElement;
	let innerHeight = $state(typeof window === 'undefined' ? 0 : window.innerHeight);

	function down(e: PointerEvent, index: number) {
		e.preventDefault();
		if (press) return;
		const button = e.currentTarget as HTMLElement;
		try {
			// (the moves of a long press keep coming here while the finger is over the menu)
			button.setPointerCapture(e.pointerId);
		} catch {
			// a pointer the browser doesn't know (synthetic): the moves still bubble here
		}
		if (slots[index]!.main.action.kind === 'cursor') {
			press = { slot: index, pointer: e.pointerId, timer: undefined, cursor: { x: e.clientX, y: e.clientY } };
			oncursor('start');
			return;
		}
		const slot = slots[index]!;
		if (slot.main.action.kind === 'step' && slot.more.length === 0) {
			// (right away, and again while held)
			const action = slot.main.action;
			onkey(action);
			let repeat: ReturnType<typeof setInterval> | undefined;
			const timer = setTimeout(() => {
				repeat = setInterval(() => onkey(action), REPEAT_MS);
			}, REPEAT_DELAY_MS);
			press = { slot: index, pointer: e.pointerId, timer, cursor: null, repeats: true, stop: () => clearInterval(repeat) };
			return;
		}
		const timer = setTimeout(() => openMenu(index, button), LONG_PRESS_MS);
		press = { slot: index, pointer: e.pointerId, timer, cursor: null };
	}

	function openMenu(index: number, button: HTMLElement) {
		if (!press || press.slot !== index || slots[index]!.more.length === 0) return;
		navigator.vibrate?.(15);
		const b = button.getBoundingClientRect();
		const barBox = bar.getBoundingClientRect();
		menu = { slot: index, left: b.left - barBox.left, chosen: 0 };
		// (kept on screen once its width is known)
		requestAnimationFrame(() => {
			if (!menu || !menuElement) return;
			const width = menuElement.getBoundingClientRect().width;
			menu = { ...menu, left: Math.max(4, Math.min(menu.left, barBox.width - width - 4)) };
		});
	}

	function move(e: PointerEvent) {
		if (press?.cursor && e.pointerId === press.pointer) return oncursor('move', e.clientX - press.cursor.x, e.clientY - press.cursor.y);
		if (!press || e.pointerId !== press.pointer || !menu || !menuElement) return;
		const options = [...menuElement.querySelectorAll<HTMLElement>('[data-option]')];
		// the option under the finger, or the nearest one at either end
		let chosen = options.findIndex((o) => {
			const r = o.getBoundingClientRect();
			return e.clientX >= r.left && e.clientX < r.right;
		});
		if (chosen < 0) chosen = e.clientX < (options[0]?.getBoundingClientRect().left ?? 0) ? 0 : options.length - 1;
		menu = { ...menu, chosen };
	}

	function up(e: PointerEvent) {
		if (!press || e.pointerId !== press.pointer) return;
		if (press.cursor) {
			press = null;
			return oncursor('end');
		}
		if (press.repeats) {
			clearTimeout(press.timer);
			press.stop?.();
			press = null;
			return;
		}
		clearTimeout(press.timer);
		const slot = slots[press.slot]!;
		const key: Key | undefined = menu ? slot.more[menu.chosen] : slot.main;
		press = null;
		menu = null;
		if (key) onkey(key.action);
	}

	// (the bar goes, e.g. the keyboard was hidden, while an arrow key is held: it stops repeating)
	onDestroy(() => cancel());

	function cancel() {
		if (press?.cursor) oncursor('end');
		press?.stop?.();
		if (press) clearTimeout(press.timer);
		press = null;
		menu = null;
	}
</script>

<!-- svelte-ignore a11y_interactive_supports_focus (never focused on purpose: the note keeps the cursor) -->
<div
	class="bar"
	role="toolbar"
	aria-label="Keys"
	style:top="{bottom}px"
	class:at-bottom={bottom >= innerHeight - 1}
	bind:this={bar}
	bind:offsetHeight={height}
	{@attach stopTouchDefaults}
	onpointerdown={(e) => e.preventDefault()}
>
	<div class="keys">
		{#each slots as s, i (i)}
			<button
				type="button"
				tabindex="-1"
				class="key"
				class:pressed={press?.slot === i}
				class:has-more={s.more.length > 0 && s.main.action.kind !== 'cursor'}
				aria-label={s.main.name ?? s.main.label}
				onpointerdown={(e) => down(e, i)}
				onpointermove={move}
				onpointerup={up}
				onpointercancel={cancel}>{s.main.label}</button
			>
		{/each}
	</div>
	<button type="button" tabindex="-1" class="key hide" aria-label="Hide keyboard" onpointerup={() => onhide()}>
		<svg viewBox="0 0 24 24" aria-hidden="true"
			><path fill="currentColor" d="M20 3H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2M11 6h2v2h-2zm0 3h2v2h-2zM8 6h2v2H8zm0 3h2v2H8zm-1 2H5V9h2zm0-3H5V6h2zm9 4H8v-1h8zm0-3h-2V9h2zm0-3h-2V6h2zm3 3h-2V9h2zm0-3h-2V6h2zm-7 15 4-4H8z" /></svg
		>
	</button>
	{#if menu}
		{@const s = slots[menu.slot]!}
		<div class="menu" role="listbox" aria-label="More keys" style:left="{menu.left}px" bind:this={menuElement}>
			{#each s.more as k, i (i)}
				<span class="option" data-option role="option" aria-selected={menu.chosen === i}>{k.label}</span>
			{/each}
		</div>
	{/if}
</div>

<style>
	.bar {
		position: fixed;
		left: 0;
		right: 0;
		transform: translateY(-100%);
		display: flex;
		gap: 0.25rem;
		padding: 0.3rem max(0.3rem, env(safe-area-inset-right)) 0.3rem max(0.3rem, env(safe-area-inset-left));
		background: var(--keybar-bg);
		border-top: 1px solid var(--border);
		z-index: 2;
		touch-action: none;
	}
	/* no on-screen keyboard below it (e.g. a hardware keyboard): clear of the home indicator */
	.bar.at-bottom {
		padding-bottom: max(0.3rem, env(safe-area-inset-bottom));
	}
	.keys {
		flex: 1;
		display: flex;
		gap: 0.25rem;
		min-width: 0;
	}
	.key {
		flex: 1 1 0;
		min-width: 0;
		height: 2.6rem;
		padding: 0;
		border: none;
		border-radius: 0.4rem;
		background: var(--key-bg);
		color: var(--text);
		font-family: var(--mono);
		font-size: 1.15rem;
		position: relative;
	}
	/* (a dot: the key has more on a long press) */
	.key.has-more::after {
		content: '';
		position: absolute;
		top: 0.25rem;
		right: 0.25rem;
		width: 0.25rem;
		height: 0.25rem;
		border-radius: 50%;
		background: var(--muted);
	}
	.key.pressed {
		background: var(--key-pressed);
	}
	.hide {
		flex: 0 0 2.75rem;
		display: grid;
		place-items: center;
		background: var(--key-hide-bg);
		color: var(--text);
	}
	.hide svg {
		width: 1.4rem;
		height: 1.4rem;
	}
	.menu {
		position: absolute;
		bottom: calc(100% + 0.2rem);
		display: flex;
		gap: 0.15rem;
		padding: 0.25rem;
		border-radius: 0.5rem;
		background: var(--key-bg);
		color: var(--text);
		box-shadow: 0 0.25rem 1rem rgb(0 0 0 / 0.6);
	}
	.option {
		min-width: 2.4rem;
		height: 2.6rem;
		padding: 0 0.4rem;
		display: grid;
		place-items: center;
		border-radius: 0.35rem;
		font-family: var(--mono);
		font-size: 1.15rem;
		white-space: pre;
	}
	.option[aria-selected='true'] {
		background: var(--accent);
		color: var(--accent-text);
	}
</style>
