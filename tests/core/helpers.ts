import { EMPTY_DATA, type CartulaData, type Folder, type Id, type Note, type UtcSeconds } from '../../src/core';

export const T0 = Date.UTC(2026, 11, 1, 10) / 1000;
export const at = (minutes: number) => (T0 + minutes * 60) as UtcSeconds;
export const id = (n: number) => String(n) as Id;

export function folder(n: number, name: string, parent: number | null = null, edited = 0): Folder {
	return { id: id(n), name, parent: parent === null ? null : id(parent), position: null, edited: at(edited) };
}

export function note(n: number, text: string, over: Partial<Note> = {}): Note {
	return { id: id(n), folder: null, position: null, name: null, text, created: at(0), edited: at(0), ...over };
}

export function data(folders: readonly Folder[], notes: readonly Note[]): CartulaData {
	const byId = <T extends { id: Id }>(a: T, b: T) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1);
	return { ...EMPTY_DATA, folders: [...folders].sort(byId), notes: [...notes].sort(byId) };
}
