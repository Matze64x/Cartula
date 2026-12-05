import { EditorState, type StateCommand, type Transaction } from '@codemirror/state';
import { describe, expect, test } from 'vitest';
import { continued, continueMarkup, markupOf, removeMarkup } from '../../src/lib/editor/markdown-keys';
import { markdownSupport } from '../../src/lib/editor/setup';

/** Runs a command on `doc`, where `|` is the cursor; returns the result with its cursor, or null if it didn't apply */
function run(command: StateCommand, doc: string): string | null {
	const at = doc.indexOf('|');
	let state = EditorState.create({ doc: doc.replace('|', ''), selection: { anchor: at }, extensions: [markdownSupport] });
	let done: Transaction | null = null;
	const ran = command({ state, dispatch: (tr) => (done = tr) });
	if (!ran) return null;
	state = done!.state;
	const head = state.selection.main.head;
	return state.doc.toString().slice(0, head) + '|' + state.doc.toString().slice(head);
}
const enter = (doc: string) => run(continueMarkup, doc);
const backspace = (doc: string) => run(removeMarkup, doc);

describe('markup', () => {
	test('a line’s leading markup', () => {
		expect(markupOf('- milk')).toMatchObject({ indent: '', quote: '', item: '- ', bullet: '-', task: false });
		expect(markupOf('  12) x')).toMatchObject({ indent: '  ', item: '12) ', number: { value: 12, delimiter: ')' } });
		expect(markupOf('> > - [x] done')).toMatchObject({ quote: '> > ', item: '- [x] ', task: true });
		expect(markupOf('-x')).toBeNull();
		expect(markupOf('**bold**')).toBeNull();
		expect(markupOf('plain')).toBeNull();
		expect(markupOf('2026. was a year')).toMatchObject({ number: { value: 2026 } });
	});

	test('what the next line starts with', () => {
		expect(continued(markupOf('- a')!)).toBe('- ');
		expect(continued(markupOf('  * a')!)).toBe('  * ');
		expect(continued(markupOf('9. a')!)).toBe('10. ');
		expect(continued(markupOf('3) a')!)).toBe('4) ');
		expect(continued(markupOf('- [x] done')!)).toBe('- [ ] ');
		expect(continued(markupOf('>quote')!)).toBe('> ');
		expect(continued(markupOf('> - a')!)).toBe('> - ');
	});
});

describe('Enter', () => {
	test('continues lists, tasks and quotes', () => {
		expect(enter('- milk|')).toBe('- milk\n- |');
		expect(enter('1. one|')).toBe('1. one\n2. |');
		expect(enter('  - [x] done|')).toBe('  - [x] done\n  - [ ] |');
		expect(enter('> said|')).toBe('> said\n> |');
		expect(enter('> 1. a|')).toBe('> 1. a\n> 2. |');
	});

	test('in the middle of an item: the rest goes to the new item', () => {
		expect(enter('- milk| and bread')).toBe('- milk\n- | and bread');
	});

	test('on an empty item or quote line: the markup goes (the list ends)', () => {
		expect(enter('- a\n- |')).toBe('- a\n|');
		expect(enter('- a\n  - |')).toBe('- a\n  |');
		expect(enter('> a\n> |')).toBe('> a\n|');
		expect(enter('- [ ] |')).toBe('|');
	});

	test('elsewhere: what Enter always does', () => {
		expect(enter('plain|')).toBeNull();
		expect(enter('-| milk')).toBeNull();
		expect(enter('```\n- in code|\n```')).toBeNull();
		expect(enter('    - indented code|')).toBeNull();
	});
});

describe('Backspace', () => {
	test('right after the markup: removes the list marker (task box included), else the last quote marker', () => {
		expect(backspace('- |milk')).toBe('|milk');
		expect(backspace('  1. |x')).toBe('  |x');
		expect(backspace('- [ ] |todo')).toBe('|todo');
		expect(backspace('> > |q')).toBe('> |q');
		expect(backspace('> - |a')).toBe('> |a');
	});

	test('elsewhere: what Backspace always does', () => {
		expect(backspace('- m|ilk')).toBeNull();
		expect(backspace('plain|')).toBeNull();
		expect(backspace('```\n- |x\n```')).toBeNull();
	});
});
