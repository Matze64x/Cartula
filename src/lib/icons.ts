/**
 * The app's icons: our own simple shapes on a 24×24 grid, filled with currentColor; holes (the plus
 * in "new folder", the open box in "edit") need `fill-rule="evenodd"` on the path. Drawn for Cartula
 * (2026-12-05, Keel dependency task: no icon set to credit). Use as
 * `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d={ICONS.folder} /></svg>`.
 */
const folder = 'M2 6.5A2.5 2.5 0 0 1 4.5 4h4.8l2.4 2.5h7.8A2.5 2.5 0 0 1 22 9v8.5a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 17.5z';

export const ICONS = {
	folder,
	/** a folder with a plus cut out of it */
	newFolder: `${folder}M11 10h2v2.5h2.5v2H13V17h-2v-2.5H8.5v-2H11z`,
	plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z',
	/** three dots in a row (⋯) */
	more: 'M3.25 12a1.75 1.75 0 1 0 3.5 0 1.75 1.75 0 1 0-3.5 0zm7 0a1.75 1.75 0 1 0 3.5 0 1.75 1.75 0 1 0-3.5 0zm7 0a1.75 1.75 0 1 0 3.5 0 1.75 1.75 0 1 0-3.5 0z',
	/** pointing left (back) */
	back: 'M15 4.5 16.5 6l-6 6 6 6-1.5 1.5L7.5 12z',
	check: 'M9.5 17.5 4 12l1.5-1.5 4 4 9-9L20 7z',
	/** Edit mode: a ticked box and an open one, each with its line */
	edit: 'M3 4h7v7H3zM12 6.5h9v2h-9zM3 13h7v7H3zm1.75 1.75v3.5h3.5v-3.5zM12 15.5h9v2h-9z',
	/** lines getting shorter (sort) */
	sort: 'M3 6h18v2H3zm0 5h12v2H3zm0 5h6v2H3z',
	/** a keyboard with a triangle below it (hide the keyboard) */
	hideKeyboard: 'M2 3h20v13H2zm1.75 1.75v9.5h16.5v-9.5zM6 6.5h2v2H6zm3.5 0h2v2h-2zm3.5 0h2v2h-2zm3.5 0h2v2h-2zM6 10h2v2H6zm3.5 0h2v2h-2zm3.5 0h2v2h-2zm3.5 0h2v2h-2zM8 13h8v1H8zM8.5 18h7L12 21.5z',
} as const;
