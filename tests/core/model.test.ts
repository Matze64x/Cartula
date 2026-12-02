import { expect, test } from 'vitest';
import { isName, noteTitle, titleFromText, toName } from '../../src/core';

test('names', () => {
	expect(isName('Ideas 2026')).toBe(true);
	for (const bad of ['', ' a', 'a ', 'a/b', 'a:b', 'a.', '.', '..', 'a\nb', 'x'.repeat(121)]) expect(isName(bad), bad).toBe(false);
	expect(toName('  a/b: c?  ')).toBe('a-b. c');
	expect(toName('...')).toBe(null);
	expect(toName('x'.repeat(200))).toHaveLength(120);
	expect(toName('a'.repeat(119) + '😀')).toBe('a'.repeat(119));
});

test('titles from the first line with text', () => {
	expect(titleFromText('\n\n# Shopping list\n- milk')).toBe('Shopping list');
	expect(titleFromText('- [ ] **call** [Anna](tel:1)')).toBe('call Anna');
	expect(titleFromText('> quoted')).toBe('quoted');
	expect(titleFromText('#\n\nsecond')).toBe('second');
	expect(titleFromText('  ')).toBe(null);
	expect(noteTitle({ name: null, text: '' })).toBe('Untitled');
	expect(noteTitle({ name: 'Given', text: '# Other' })).toBe('Given');
});
