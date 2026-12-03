import { expect, test } from 'vitest';
import { DEFAULT_SLOTS, formatSlot, parseSlot, slotsFrom } from '../../src/lib/keyboard/keys';

test('slots as text: keys separated by spaces, quotes for keys with spaces, {tab} and {shift-tab}', () => {
	expect(parseSlot('( ) [ ]')).toEqual({ main: { label: '(', action: { kind: 'text', text: '(' } }, more: [')', '[', ']'].map((t) => ({ label: t, action: { kind: 'text', text: t } })) });
	expect(parseSlot('- "- [ ] "')!.more[0]).toEqual({ label: '- [ ]', action: { kind: 'text', text: '- [ ] ' } });
	expect(parseSlot('{tab} {shift-tab}')).toEqual({ main: { label: '⇥', action: { kind: 'indent' } }, more: [{ label: '⇤', action: { kind: 'outdent' } }] });
	expect(parseSlot('   ')).toBe(null);
	// a lone quote is a key
	expect(parseSlot('" \'')!.main.action).toEqual({ kind: 'text', text: '"' });
});

test('the defaults read back from their text', () => {
	for (const slot of DEFAULT_SLOTS) expect(parseSlot(formatSlot(slot))).toEqual(slot);
	expect(slotsFrom(null)).toBe(DEFAULT_SLOTS);
	expect(slotsFrom(['#', '', '{tab}'])).toHaveLength(2);
});
