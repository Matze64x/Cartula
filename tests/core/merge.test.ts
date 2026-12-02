import { describe, expect, test } from 'vitest';
import { merge, mergeText, parseCartula, serializeCartula, type CartulaData } from '../../src/core';
import { at, data, folder, id, note } from './helpers';

function valid(d: CartulaData) {
	const r = parseCartula(serializeCartula(d));
	expect(r.ok ? r.data : r.errors).toEqual(d);
}

describe('text merge', () => {
	test('changes to different lines combine', () => {
		expect(mergeText('a\nb\nc', 'A\nb\nc', 'a\nb\nC')).toEqual({ text: 'A\nb\nC', conflict: false });
		expect(mergeText('a', 'a\nours', 'theirs\na')).toEqual({ text: 'theirs\na\nours', conflict: false });
	});
	test('the same change on both sides is no conflict', () => {
		expect(mergeText('a\nb', 'a\nX', 'a\nX')).toEqual({ text: 'a\nX', conflict: false });
	});
	test('a conflict keeps ours there', () => {
		expect(mergeText('a\nb\nc', 'a\nOURS\nc\nd', 'z\na\nTHEIRS\nc')).toEqual({ text: 'z\na\nOURS\nc\nd', conflict: true });
	});
});

describe('merge', () => {
	const base = data([folder(1, 'Work')], [note(2, 'one\ntwo\nthree', { folder: id(1) }), note(3, 'other')]);

	test('edits of different lines and fields combine', () => {
		const ours = data(base.folders, [{ ...base.notes[0]!, text: 'ONE\ntwo\nthree', edited: at(1) }, base.notes[1]!]);
		const theirs = data(base.folders, [{ ...base.notes[0]!, text: 'one\ntwo\nTHREE', name: 'Named', edited: at(2) }, base.notes[1]!]);
		const r = merge(base, ours, theirs);
		expect(r.conflicts).toEqual([]);
		expect(r.copies).toEqual([]);
		expect(r.data.notes[0]).toMatchObject({ text: 'ONE\ntwo\nTHREE', name: 'Named', edited: at(2) });
		valid(r.data);
	});

	test('a conflict keeps the other text as a copy next to the note', () => {
		const ours = data(base.folders, [{ ...base.notes[0]!, text: 'one\nOURS\nthree', edited: at(1) }, base.notes[1]!]);
		const theirs = data(base.folders, [{ ...base.notes[0]!, text: 'one\nTHEIRS\nthree', edited: at(2) }, base.notes[1]!]);
		const r = merge(base, ours, theirs);
		expect(r.copies).toHaveLength(1);
		const copy = r.data.notes.find((n) => n.id === r.copies[0])!;
		expect(copy).toMatchObject({ folder: id(1), name: 'one (conflict)', text: 'one\nTHEIRS\nthree' });
		expect(r.data.notes.find((n) => n.id === id(2))!.text).toBe('one\nOURS\nthree');
		valid(r.data);
		// merging the result again changes nothing, and the copy isn't made twice
		const again = merge(theirs, r.data, theirs);
		expect(again.data.notes.length).toBe(r.data.notes.length);
		expect(merge(base, ours, theirs).data).toEqual(r.data);
	});

	test('deleted on one side, changed on the other: kept', () => {
		const ours = data(base.folders, [base.notes[1]!]);
		const theirs = data(base.folders, [{ ...base.notes[0]!, text: 'changed', edited: at(3) }, base.notes[1]!]);
		expect(merge(base, ours, theirs).data.notes.map((n) => n.id)).toEqual([id(2), id(3)]);
		// unchanged: deleted
		expect(merge(base, ours, base).data.notes.map((n) => n.id)).toEqual([id(3)]);
		expect(merge(base, base, ours).data.notes.map((n) => n.id)).toEqual([id(3)]);
	});

	test('a deleted folder comes back for a note added in it on the other side', () => {
		const ours = data([], [base.notes[1]!]);
		const theirs = data(base.folders, [...base.notes, note(4, 'new', { folder: id(1), created: at(5), edited: at(5) })]);
		const r = merge(base, ours, theirs);
		expect(r.data.folders.map((f) => f.id)).toEqual([id(1)]);
		expect(r.data.notes.map((n) => n.id)).toEqual([id(3), id(4)]);
		valid(r.data);
	});

	test('folders moved into each other on two devices are cut loose', () => {
		const b = data([folder(1, 'A'), folder(2, 'B')], []);
		const ours = data([folder(1, 'A', 2, 1), folder(2, 'B')], []);
		const theirs = data([folder(1, 'A'), folder(2, 'B', 1, 1)], []);
		const r = merge(b, ours, theirs);
		valid(r.data);
		expect(r.data.folders.find((f) => f.id === id(1))!.parent).toBe(null);
	});

	test('a field changed on both sides: the later edit wins', () => {
		const b = data([folder(1, 'A')], []);
		const r = merge(b, data([folder(1, 'Ours', null, 2)], []), data([folder(1, 'Theirs', null, 1)], []));
		expect(r.data.folders[0]!.name).toBe('Ours');
		expect(r.conflicts).toEqual([id(1)]);
	});

	test('without a base (import): added, never deleted; a different text becomes a copy', () => {
		const working = data([], [note(3, 'mine', { edited: at(5) })]);
		const file = data([folder(1, 'Work')], [note(2, 'x', { folder: id(1) }), note(3, 'file', { edited: at(1) })]);
		const r = merge(null, working, file);
		expect(r.data.notes.find((n) => n.id === id(3))!.text).toBe('mine');
		expect(r.data.notes).toHaveLength(3);
		expect(r.data.notes.find((n) => n.id === r.copies[0])!.text).toBe('file');
		expect(merge(null, r.data, file).data).toEqual(r.data);
		valid(r.data);
	});
});
