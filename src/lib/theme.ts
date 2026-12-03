/**
 * The app's theme (dark or light, per device) and the editor's Markdown colors: the user's neovim
 * colors (onedark "darker" and its light mirror, user 2026-12-03), each changeable per theme
 * (Settings → Editor colors). The editor reads them as CSS variables (`--md-<role>`), so changing
 * one restyles the open note at once.
 */
export type ThemeChoice = 'auto' | 'dark' | 'light';
export type Theme = 'dark' | 'light';

export const ROLES = [
	{ id: 'h1', label: 'Heading 1' },
	{ id: 'h2', label: 'Heading 2' },
	{ id: 'h3', label: 'Heading 3' },
	{ id: 'h4', label: 'Heading 4' },
	{ id: 'h5', label: 'Heading 5' },
	{ id: 'h6', label: 'Heading 6' },
	{ id: 'list', label: 'List marker' },
	{ id: 'italic', label: '*Italic*' },
	{ id: 'bold', label: '**Bold**' },
	{ id: 'code', label: '`Code`' },
	{ id: 'link', label: 'Link' },
	{ id: 'taskOpen', label: 'Task [ ]' },
	{ id: 'taskDone', label: 'Task [x]' },
	{ id: 'quote', label: '> Quote marker' },
	{ id: 'rule', label: 'Rule ---' },
] as const;

export type Role = (typeof ROLES)[number]['id'];
export type Colors = Readonly<Record<Role, string>>;
/** What the user changed, per theme (only those; the rest are the defaults) */
export type ColorOverrides = Readonly<Record<Theme, Readonly<Partial<Record<Role, string>>>>>;

export const DEFAULT_COLORS: Readonly<Record<Theme, Colors>> = {
	dark: {
		h1: '#00ff00',
		h2: '#ff00ff',
		h3: '#00ffff',
		h4: '#ff0000',
		h5: '#bf68d9',
		h6: '#ff8800',
		list: '#ff0000',
		italic: '#ffff00',
		bold: '#ff0000',
		code: '#ff8800',
		link: '#32bfff',
		taskOpen: '#ff0000',
		taskDone: '#00ff00',
		quote: '#666666',
		rule: '#bf68d9',
	},
	light: {
		h1: '#00ad00',
		h2: '#ff00ff',
		h3: '#00a5a5',
		h4: '#ff0000',
		h5: '#b44fd3',
		h6: '#eb7d00',
		list: '#ff0000',
		italic: '#a6a600',
		bold: '#ff0000',
		code: '#eb7d00',
		link: '#009de4',
		taskOpen: '#ff0000',
		taskDone: '#00ad00',
		quote: '#858585',
		rule: '#b44fd3',
	},
};

export const NO_OVERRIDES: ColorOverrides = { dark: {}, light: {} };

const HEX = /^#[0-9a-f]{6}$/;
export const isColor = (value: unknown): value is string => typeof value === 'string' && HEX.test(value);

/** Stored overrides, read defensively (anything unknown or not a color is dropped) */
export function readOverrides(raw: unknown): ColorOverrides {
	const pick = (o: unknown) => Object.fromEntries(ROLES.map((r) => [r.id, (o as Record<string, unknown> | undefined)?.[r.id]]).filter(([, v]) => isColor(v)));
	const r = raw as Record<string, unknown> | null | undefined;
	return { dark: pick(r?.['dark']), light: pick(r?.['light']) };
}

export function colorsFor(theme: Theme, overrides: ColorOverrides): Colors {
	return { ...DEFAULT_COLORS[theme], ...overrides[theme] };
}

/** The theme in effect: the choice, or the system's for "auto" */
export function effectiveTheme(choice: ThemeChoice, systemDark: boolean): Theme {
	return choice === 'auto' ? (systemDark ? 'dark' : 'light') : choice;
}

/** Sets the theme on the page: `data-theme` (app.css), the editor's color variables, the browser's bar color */
export function applyTheme(theme: Theme, colors: Colors): void {
	const root = document.documentElement;
	root.dataset['theme'] = theme;
	for (const r of ROLES) root.style.setProperty(`--md-${r.id}`, colors[r.id]);
	document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#000000' : '#ffffff');
}
