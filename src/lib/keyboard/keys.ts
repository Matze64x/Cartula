/**
 * The keys of the bar above the touch keyboard: slots, each with a main key (a tap) and more keys
 * (a long press). A key types text (a character or a snippet like `- [ ] `) or does an action.
 */
export type KeyAction =
	| { readonly kind: 'text'; readonly text: string }
	| { readonly kind: 'indent' }
	| { readonly kind: 'outdent' }
	/** Press and drag: the text cursor follows the finger (a slot's main key only; no long press) */
	| { readonly kind: 'cursor' }
	/** Moves the text cursor one step; held (as a slot's main key without more keys), it repeats */
	| { readonly kind: 'step'; readonly direction: StepDirection };

export type StepDirection = 'left' | 'right' | 'up' | 'down';

export interface Key {
	/** What the key shows */
	readonly label: string;
	/** What it's called (screen readers), if not its label */
	readonly name?: string;
	readonly action: KeyAction;
}

export interface Slot {
	readonly main: Key;
	/** Offered on a long press, in this order */
	readonly more: readonly Key[];
}

/** A key that types `text` (shown without white space at its ends) */
export const textKey = (text: string): Key => ({ label: text.trim() || text, action: { kind: 'text', text } });
export const INDENT: Key = { label: '⇥', action: { kind: 'indent' } };
export const OUTDENT: Key = { label: '⇤', action: { kind: 'outdent' } };
export const CURSOR: Key = { label: '✥', name: 'Cursor', action: { kind: 'cursor' } };
export const STEPS: Readonly<Record<StepDirection, Key>> = {
	left: { label: '←', name: 'Left', action: { kind: 'step', direction: 'left' } },
	right: { label: '→', name: 'Right', action: { kind: 'step', direction: 'right' } },
	up: { label: '↑', name: 'Up', action: { kind: 'step', direction: 'up' } },
	down: { label: '↓', name: 'Down', action: { kind: 'step', direction: 'down' } },
};

const slot = (main: Key, ...more: (Key | string)[]): Slot => ({ main, more: more.map((k) => (typeof k === 'string' ? textKey(k) : k)) });

/** The slots a device starts with (user's choice 2026-12-03; the ← → keys the same day. The cursor key
 * ({cursor}) is only offered in the settings: iOS's space bar trackpad does the same) */
export const DEFAULT_SLOTS: readonly Slot[] = [
	slot(INDENT, OUTDENT),
	slot(textKey('#'), '@', '%', '"', "'", '&'),
	slot(textKey('-'), '- [ ] ', '+', '_', '~', '='),
	slot(textKey('('), ')', '[', ']', '{', '}', '<', '>'),
	slot(textKey('`'), '```', '~', '|'),
	slot(textKey('.'), ':', ';', '!', '?', '/'),
	slot(textKey('<'), '>', '=', '+'),
	slot(textKey('*'), '**', '_', '^'),
	slot(STEPS.left),
	slot(STEPS.right),
];

/**
 * A slot as the user writes it in the settings: its keys separated by spaces, the first being the
 * main key. A key with spaces in it is put in double quotes ("- [ ] "); {tab} and {shift-tab} are the
 * indent and outdent actions, {left} {right} {up} {down} move the cursor one step, {cursor} is the
 * cursor key. Empty or nothing usable: null.
 */
export function parseSlot(text: string): Slot | null {
	const keys: Key[] = [];
	for (const m of text.matchAll(/"([^"]+)"|(\S+)/g)) {
		const token = m[1] ?? m[2]!;
		if (m[2] === '{tab}') keys.push(INDENT);
		else if (m[2] === '{shift-tab}') keys.push(OUTDENT);
		else if (m[2] === '{cursor}') keys.push(CURSOR);
		else if (m[2] && /^\{(left|right|up|down)\}$/.test(m[2])) keys.push(STEPS[m[2].slice(1, -1) as StepDirection]);
		else keys.push(textKey(token));
	}
	const [main, ...more] = keys;
	return main ? { main, more } : null;
}

function keyText(key: Key): string {
	if (key.action.kind === 'indent') return '{tab}';
	if (key.action.kind === 'outdent') return '{shift-tab}';
	if (key.action.kind === 'cursor') return '{cursor}';
	if (key.action.kind === 'step') return `{${key.action.direction}}`;
	const text = key.action.text;
	return /\s/.test(text) || (text.length > 1 && text.startsWith('"')) ? `"${text}"` : text;
}

/** A slot as the settings show it (`parseSlot` reads it back) */
export function formatSlot(slot: Slot): string {
	return [slot.main, ...slot.more].map(keyText).join(' ');
}

/** The slots of stored settings lines (null: the defaults) */
export function slotsFrom(lines: readonly string[] | null): readonly Slot[] {
	if (lines === null) return DEFAULT_SLOTS;
	return lines.map(parseSlot).filter((s): s is Slot => s !== null);
}

/** How many slots fit next to each other on a phone */
export const MAX_SLOTS = 12;
