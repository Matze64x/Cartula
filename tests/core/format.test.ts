import { describe, expect, test } from 'vitest';
import { EMPTY_DATA, parseCartula, serializeCartula, serializeWithoutNotes, noteToJson, withNotes } from '../../src/core';
import { data, folder, note } from './helpers';

const example = data([folder(1, 'Work'), folder(2, 'Ideas', 1)], [note(3, '# Plan\n\n- one\n- "two"\n', { folder: '2' as never }), note(10, 'top', { name: 'Readme' })]);

describe('format', () => {
	test('round trip', () => {
		const text = serializeCartula(example);
		const parsed = parseCartula(text);
		expect(parsed.ok && parsed.data).toEqual(example);
		expect(parsed.ok && serializeCartula(parsed.data)).toBe(text);
	});

	test('text with replacement patterns ($&, $\', $$) stays as it is', () => {
		const d = data([], [note(1, "price $$5 and $& and $' and $` end")]);
		const r = parseCartula(serializeCartula(d));
		expect(r.ok && r.data).toEqual(d);
	});

	test('empty data', () => {
		expect(serializeCartula(EMPTY_DATA)).toBe('{\n\t"version": 2,\n\t"folders": [],\n\t"notes": []\n}\n');
		expect(parseCartula(serializeCartula(EMPTY_DATA))).toMatchObject({ ok: true, data: EMPTY_DATA });
	});

	test('one record per line, sorted by id numerically', () => {
		const text = serializeCartula(example);
		const lines = text.split('\n');
		expect(lines.filter((l) => l.startsWith('\t\t{')).length).toBe(4);
		expect(text.indexOf('"id": "3"')).toBeLessThan(text.indexOf('"id": "10"'));
	});

	test('the records layout puts the same text together', () => {
		expect(withNotes(serializeWithoutNotes(example), example.notes.map(noteToJson))).toBe(serializeCartula(example));
	});

	test('errors', () => {
		const bad = (change: (o: Record<string, unknown>) => void) => {
			const o = JSON.parse(serializeCartula(example)) as Record<string, unknown>;
			change(o);
			const r = parseCartula(JSON.stringify(o));
			return r.ok ? [] : r.errors;
		};
		expect(bad((o) => (o['version'] = 3))[0]?.message).toContain('newer version');
		expect(bad((o) => ((o['folders'] as { name: string }[])[0]!.name = 'a/b'))[0]?.path).toBe('folders[0].name');
		expect(bad((o) => ((o['notes'] as { folder: string }[])[0]!.folder = '99'))[0]?.message).toContain('No folder');
		expect(bad((o) => ((o['folders'] as { parent: string }[])[0]!.parent = '2'))[0]?.message).toContain('inside themselves');
		expect(bad((o) => ((o['notes'] as { id: string }[])[1]!.id = '1'))[0]?.message).toContain('Duplicate');
		expect(bad((o) => ((o['notes'] as { text: string }[])[1]!.text = 'a\r\nb'))[0]?.message).toContain('Line ends');
		expect(parseCartula('nope')).toMatchObject({ ok: false });
	});

	test('unknown keys are warnings', () => {
		const o = JSON.parse(serializeCartula(example)) as { notes: Record<string, unknown>[] };
		o.notes[0]!['color'] = 'red';
		const r = parseCartula(JSON.stringify(o));
		expect(r.ok && r.warnings[0]?.path).toBe('notes[0].color');
	});
});

test('the fixture is in the exact serialized form (e2e tests compare exports with it)', async () => {
	const { readFileSync } = await import('node:fs');
	const text = readFileSync(new URL('../fixtures/example.json', import.meta.url), 'utf8');
	const r = parseCartula(text);
	expect(r.ok && serializeCartula(r.data)).toBe(text);
});

test('version 1 (before positions) is read, every position null, and written as version 2', async () => {
	const { readFileSync } = await import('node:fs');
	const v1 = readFileSync(new URL('../fixtures/example-v1.json', import.meta.url), 'utf8');
	const v2 = readFileSync(new URL('../fixtures/example.json', import.meta.url), 'utf8');
	const r = parseCartula(v1);
	expect(r.ok && r.warnings).toEqual([]);
	expect(r.ok && [...r.data.folders, ...r.data.notes].every((x) => x.position === null)).toBe(true);
	expect(r.ok && serializeCartula(r.data)).toBe(v2);
});

test('positions: numbers or null', () => {
	const o = JSON.parse(serializeCartula(example)) as { notes: Record<string, unknown>[] };
	o.notes[0]!['position'] = 'first';
	const r = parseCartula(JSON.stringify(o));
	expect(r.ok ? [] : r.errors[0]?.path).toBe('notes[0].position');
	o.notes[0]!['position'] = 2.5;
	expect(parseCartula(JSON.stringify(o)).ok).toBe(true);
});
