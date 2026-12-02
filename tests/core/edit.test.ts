import { describe, expect, test } from 'vitest';
import { addFolder, addNote, contentsOf, deleteFolder, deleteNote, EMPTY_DATA, folderPath, moveFolder, moveNote, parseCartula, renameFolder, renameNote, serializeCartula, setNoteText, type CartulaData } from '../../src/core';
import { at } from './helpers';

function valid(d: CartulaData) {
	const r = parseCartula(serializeCartula(d));
	expect(r.ok && r.data).toEqual(d);
}

describe('edits', () => {
	test('notes and folders', () => {
		let d = EMPTY_DATA;
		const work = addFolder(d, null, 'Work', at(0));
		d = work.data;
		const sub = addFolder(d, work.id, 'Sub', at(1));
		d = sub.data;
		const n = addNote(d, sub.id, at(2), 'a\r\nb');
		d = n.data;
		valid(d);
		expect(d.notes[0]!.text).toBe('a\nb');
		expect(folderPath(d, sub.id).map((f) => f.name)).toEqual(['Work', 'Sub']);

		d = setNoteText(d, n.id, 'new', at(3));
		expect(d.notes[0]).toMatchObject({ text: 'new', edited: at(3), created: at(2) });
		expect(setNoteText(d, n.id, 'new', at(4))).toBe(d);
		d = renameNote(d, n.id, 'Named', at(4));
		d = moveNote(d, n.id, null, at(5));
		expect(contentsOf(d, null).notes.map((x) => x.name)).toEqual(['Named']);
		d = renameFolder(d, sub.id, 'Renamed', at(6));
		expect(() => moveFolder(d, work.id, sub.id, at(7))).toThrow('into itself');
		d = moveFolder(d, sub.id, null, at(7));
		valid(d);
		expect(deleteNote(d, n.id).notes).toEqual([]);
	});

	test('a clock behind the last edit still moves edited forward', () => {
		const n = addNote(EMPTY_DATA, null, at(10));
		const d = setNoteText(n.data, n.id, 'x', at(5));
		expect(d.notes[0]!.edited).toBe(at(10) + 1);
	});

	test('deleting a folder deletes what is in it', () => {
		let d = EMPTY_DATA;
		const a = addFolder(d, null, 'A', at(0));
		const b = addFolder(a.data, a.id, 'B', at(0));
		const n1 = addNote(b.data, b.id, at(0));
		const n2 = addNote(n1.data, null, at(0));
		d = deleteFolder(n2.data, a.id);
		expect(d.folders).toEqual([]);
		expect(d.notes.map((n) => n.id)).toEqual([n2.id]);
	});

	test('invalid edits throw', () => {
		const n = addNote(EMPTY_DATA, null, at(0));
		expect(() => renameNote(n.data, n.id, 'a/b', at(1))).toThrow();
		expect(() => addNote(EMPTY_DATA, '5' as never, at(0))).toThrow();
		expect(() => setNoteText(n.data, '5' as never, 'x', at(0))).toThrow('deleted');
	});
});

describe('saving typed text', () => {
	const place = { folder: null, name: null };
	test('straight, merged with a change from elsewhere, or with a conflict copy', async () => {
		const { saveTyped } = await import('../../src/core');
		const n = addNote(EMPTY_DATA, null, at(0), 'a\nb\nc');
		// nothing changed meanwhile
		let r = saveTyped(n.data, n.id, 'a\nb\nc', 'a\nb\nc\nd', at(1), place);
		expect(r.data.notes[0]!.text).toBe('a\nb\nc\nd');
		// changed elsewhere, other lines: merged
		const elsewhere = setNoteText(n.data, n.id, 'A\nb\nc', at(1));
		r = saveTyped(elsewhere, n.id, 'a\nb\nc', 'a\nb\nc\nd', at(2), place);
		expect(r).toMatchObject({ copy: null });
		expect(r.data.notes[0]!.text).toBe('A\nb\nc\nd');
		// the same line: typed wins, the other is kept
		r = saveTyped(elsewhere, n.id, 'a\nb\nc', 'typed\nb\nc', at(2), place);
		expect(r.data.notes.find((x) => x.id === n.id)!.text).toBe('typed\nb\nc');
		expect(r.data.notes.find((x) => x.id === r.copy)).toMatchObject({ text: 'A\nb\nc', name: 'A (conflict)' });
		valid(r.data);
	});

	test('a note deleted meanwhile comes back in its folder, with its name', async () => {
		const { saveTyped } = await import('../../src/core');
		const f = addFolder(EMPTY_DATA, null, 'F', at(0));
		const r = saveTyped(f.data, '123' as never, 'x', 'typed', at(1), { folder: f.id, name: 'Named' });
		expect(r.data.notes[0]).toMatchObject({ folder: f.id, name: 'Named', text: 'typed' });
		expect(r.id).not.toBe('123');
	});
});
