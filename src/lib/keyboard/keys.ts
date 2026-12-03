/**
 * The keys of the bar above the touch keyboard: slots, each with a main key (a tap) and more keys
 * (a long press). A key types text (a character or a snippet like `- [ ] `) or does an action.
 */
export type KeyAction = { readonly kind: 'text'; readonly text: string } | { readonly kind: 'indent' } | { readonly kind: 'outdent' };

export interface Key {
	/** What the key shows */
	readonly label: string;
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

const slot = (main: Key, ...more: (Key | string)[]): Slot => ({ main, more: more.map((k) => (typeof k === 'string' ? textKey(k) : k)) });

/** The slots a device starts with (user's choice 2026-12-03) */
export const DEFAULT_SLOTS: readonly Slot[] = [
	slot(INDENT, OUTDENT),
	slot(textKey('#'), '@', '%', '"', "'", '&'),
	slot(textKey('-'), '- [ ] ', '+', '_', '~', '='),
	slot(textKey('('), ')', '[', ']', '{', '}', '<', '>'),
	slot(textKey('`'), '```', '~', '|'),
	slot(textKey('.'), ':', ';', '!', '?', '/'),
	slot(textKey('<'), '>', '=', '+'),
	slot(textKey('*'), '**', '_', '^'),
];
