import { expect, test } from 'vitest';
import { colorsFor, DEFAULT_COLORS, effectiveTheme, readOverrides, ROLES } from '../../src/lib/theme';

test('every role has a default in both themes', () => {
	for (const theme of ['dark', 'light'] as const) for (const r of ROLES) expect(DEFAULT_COLORS[theme][r.id]).toMatch(/^#[0-9a-f]{6}$/);
});

test('stored overrides: only known roles and real colors are kept; the rest are the defaults', () => {
	const o = readOverrides({ dark: { h1: '#123456', nope: '#000000', h2: 'red' }, light: 'x' });
	expect(o).toEqual({ dark: { h1: '#123456' }, light: {} });
	expect(colorsFor('dark', o).h1).toBe('#123456');
	expect(colorsFor('dark', o).h2).toBe(DEFAULT_COLORS.dark.h2);
	expect(colorsFor('light', o).h1).toBe(DEFAULT_COLORS.light.h1);
	expect(readOverrides(undefined)).toEqual({ dark: {}, light: {} });
});

test('automatic follows the system', () => {
	expect(effectiveTheme('auto', true)).toBe('dark');
	expect(effectiveTheme('auto', false)).toBe('light');
	expect(effectiveTheme('light', true)).toBe('light');
});
