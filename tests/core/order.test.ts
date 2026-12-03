import { describe, expect, test } from 'vitest';
import { moveEntry, moveNote, parseCartula, serializeCartula, sortedContents, type CartulaData, type Entry, type Sorting } from '../../src/core';
import { at, data, folder, id, note } from './helpers';

const names = (entries: Entry[]) => entries.map((e) => (e.kind === 'folder' ? `[${e.folder.name}]` : (e.note.name ?? e.note.text)));
const d = data(
	[folder(1, 'Zeta', null, 1), folder(2, 'alpha', null, 5)],
	[note(3, 'b note', { edited: at(9) }), note(4, 'a note', { edited: at(2) }), note(5, 'inside', { folder: id(1), edited: at(20) })],
);

function valid(x: CartulaData) {
	const r = parseCartula(serializeCartula(x));
	expect(r.ok ? r.data : r.errors).toEqual(x);
}

describe('sorting', () => {
	test('by last change (a folder counts its notes), by name; folders on top or among the notes', () => {
		expect(names(sortedContents(d, null, { by: 'edited', foldersFirst: true }))).toEqual(['[Zeta]', '[alpha]', 'b note', 'a note']);
		expect(names(sortedContents(d, null, { by: 'edited', foldersFirst: false }))).toEqual(['[Zeta]', 'b note', '[alpha]', 'a note']);
		expect(names(sortedContents(d, null, { by: 'name', foldersFirst: true }))).toEqual(['[alpha]', '[Zeta]', 'a note', 'b note']);
		expect(names(sortedContents(d, null, { by: 'name', foldersFirst: false }))).toEqual(['a note', '[alpha]', 'b note', '[Zeta]']);
	});
});

describe('custom order', () => {
	const custom: Sorting = { by: 'custom', foldersFirst: false };
	test('without positions: as by last change; a move numbers the folder once, later moves change one entry', () => {
		expect(names(sortedContents(d, null, custom))).toEqual(['[Zeta]', 'b note', '[alpha]', 'a note']);
		let x = moveEntry(d, { kind: 'note', id: id(4) }, { kind: 'folder', id: id(1) }, custom);
		expect(names(sortedContents(x, null, custom))).toEqual(['a note', '[Zeta]', 'b note', '[alpha]']);
		valid(x);
		const before = x;
		x = moveEntry(x, { kind: 'folder', id: id(2) }, { kind: 'note', id: id(3) }, custom);
		expect(names(sortedContents(x, null, custom))).toEqual(['a note', '[Zeta]', '[alpha]', 'b note']);
		// only the moved one changed
		expect(x.notes).toBe(before.notes);
		expect(x.folders.filter((f, i) => f !== before.folders[i]).map((f) => f.id)).toEqual([id(2)]);
		// to the end
		x = moveEntry(x, { kind: 'note', id: id(4) }, null, custom);
		expect(names(sortedContents(x, null, custom))).toEqual(['[Zeta]', '[alpha]', 'b note', 'a note']);
		valid(x);
	});

	test('a move to where it is changes nothing', () => {
		expect(moveEntry(d, { kind: 'note', id: id(3) }, { kind: 'folder', id: id(2) }, custom)).toBe(d);
	});

	test('new notes and notes moved in from another folder come first; position edits keep "edited"', () => {
		let x = moveEntry(d, { kind: 'note', id: id(4) }, { kind: 'folder', id: id(1) }, custom);
		expect(x.notes.find((n) => n.id === id(4))!.edited).toBe(at(2));
		x = moveNote(x, id(5), null, at(30));
		expect(names(sortedContents(x, null, custom))[0]).toBe('inside');
	});

	test('folders on top: notes keep among the notes', () => {
		const top: Sorting = { by: 'custom', foldersFirst: true };
		const x = moveEntry(d, { kind: 'note', id: id(4) }, { kind: 'note', id: id(3) }, top);
		expect(names(sortedContents(x, null, top))).toEqual(['[Zeta]', '[alpha]', 'a note', 'b note']);
	});

	test('no room left between two positions: the folder is numbered anew', () => {
		const tight = data([], [note(1, 'one', { position: 1 }), note(2, 'two', { position: 1 + Number.EPSILON }), note(3, 'three', { position: 5 })]);
		const x = moveEntry(tight, { kind: 'note', id: id(3) }, { kind: 'note', id: id(2) }, custom);
		expect(names(sortedContents(x, null, custom))).toEqual(['one', 'three', 'two']);
		expect(x.notes.map((n) => n.position)).toEqual([1, 3, 2]);
	});
});

describe('rows', () => {
	test('a folder’s contents, or a tree with the expanded folders’ contents below them', async () => {
		const { listRows } = await import('../../src/core');
		const sorting: Sorting = { by: 'name', foldersFirst: true };
		const flat = listRows(d, null, sorting, null).map((r) => `${r.depth}${names([r.entry])[0]}`);
		expect(flat).toEqual(['0[alpha]', '0[Zeta]', '0a note', '0b note']);
		const tree = listRows(d, null, sorting, new Set([id(1)])).map((r) => `${r.depth}${names([r.entry])[0]}${r.open ? '▾' : ''}`);
		expect(tree).toEqual(['0[alpha]', '0[Zeta]▾', '1inside', '0a note', '0b note']);
	});

	test('↑ ↓ in Edit mode go through the list as shown, like lines in an outline', async () => {
		const { ARRANGED, listRows, stepEntry, stepTarget } = await import('../../src/core');
		const open = new Set([id(1)]);
		const shown = (x: CartulaData, root: string | null = null) => listRows(x, root as never, ARRANGED, open).map((r) => `${r.depth}${names([r.entry])[0]}`);
		const step = (x: CartulaData, kind: 'note' | 'folder', n: number, by: -1 | 1) => stepEntry(x, { kind, id: id(n) }, by, null, open, at(100));
		expect(shown(d)).toEqual(['0[Zeta]', '1inside', '0b note', '0[alpha]', '0a note']);
		// up past a closed folder, then into the open one (at its end), then out of it (before it)
		let x = step(d, 'note', 4, -1);
		expect(shown(x)).toEqual(['0[Zeta]', '1inside', '0b note', '0a note', '0[alpha]']);
		x = step(step(x, 'note', 4, -1), 'note', 4, -1);
		expect(shown(x)).toEqual(['0[Zeta]', '1inside', '1a note', '0b note', '0[alpha]']);
		expect(x.notes.find((n) => n.id === id(4))!.folder).toBe(id(1));
		x = step(step(x, 'note', 4, -1), 'note', 4, -1);
		expect(shown(x)).toEqual(['0a note', '0[Zeta]', '1inside', '0b note', '0[alpha]']);
		// at the top: nowhere to go
		expect(step(x, 'note', 4, -1)).toBe(x);
		// down into the open folder (at its start), out at its end (after it); a folder moves with what's in it
		x = step(x, 'note', 4, 1);
		expect(shown(x)).toEqual(['0[Zeta]', '1a note', '1inside', '0b note', '0[alpha]']);
		x = step(step(x, 'note', 4, 1), 'note', 4, 1);
		expect(shown(x)).toEqual(['0[Zeta]', '1inside', '0a note', '0b note', '0[alpha]']);
		x = step(x, 'folder', 2, -1);
		expect(shown(x)).toEqual(['0[Zeta]', '1inside', '0a note', '0[alpha]', '0b note']);
		x = step(step(x, 'folder', 2, -1), 'folder', 2, -1);
		expect(shown(x)).toEqual(['0[Zeta]', '1inside', '1[alpha]', '0a note', '0b note']);
		expect(x.folders.find((f) => f.id === id(2))!.parent).toBe(id(1));
		valid(x);
		// only below the shown folder: not out of it
		expect(stepTarget(x, { kind: 'note', id: id(5) }, -1, id(1), open)).toBeNull();
		expect(stepTarget(x, { kind: 'note', id: id(5) }, 1, id(1), open)).toEqual({ folder: id(1), before: null });
	});
});
