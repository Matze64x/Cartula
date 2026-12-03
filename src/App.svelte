<script lang="ts">
	import { flushSync, tick } from 'svelte';
	import { displayKeys, errorMessage, Modal, NoticeMessage, Notices, notices, Segmented, ShortcutHelp, shortcuts, touchFirst } from 'keel/ui';
	import { SyncManager, SyncSwitch } from 'keel/sync';
	import { log } from 'keel/log';
	import FolderView from './lib/FolderView.svelte';
	import Breadcrumb from './lib/Breadcrumb.svelte';
	import EditList from './lib/EditList.svelte';
	import NoteEditor from './lib/NoteEditor.svelte';
	import KeyBar from './lib/keyboard/KeyBar.svelte';
	import { slotsFrom } from './lib/keyboard/keys';
	import ImportDialog from './lib/ImportDialog.svelte';
	import MoveDialog from './lib/MoveDialog.svelte';
	import NameDialog from './lib/NameDialog.svelte';
	import SettingsDialog from './lib/SettingsDialog.svelte';
	import { Workspace, type ImportCandidate } from './lib/workspace.svelte';
	import { makeSync, SYNC_NAMES } from './lib/sync';
	import { settings } from './lib/settings.svelte';
	import { updates } from './lib/updates.svelte';
	import { applyTheme, colorsFor, effectiveTheme } from './lib/theme';
	import { addFolder, ARRANGED, contentsOf, isInside, stepEntry, type EntryRef, type SortBy, deleteFolder, deleteNote, findFolder, findNote, moveFolder, moveNote, noteTitle, renameFolder, renameNote, syncFormat, type Id } from './core';

	const workspace = new Workspace();
	const sync = makeSync(workspace);

	// end-to-end tests reach the app and drive the sync through this (dev and e2e builds only)
	if (import.meta.env.DEV || import.meta.env.VITE_E2E) Object.assign(window, { __cartulaTest: { workspace, SyncManager, notices, sync, format: syncFormat, names: SYNC_NAMES, log } });

	let loadError = $state<string | null>(null);
	$effect(() => {
		const stop = workspace
			.start()
			.then(async (stopWorkspace) => {
				// syncing starts once the data is loaded
				const stopSync = await sync.start().catch((e: unknown) => {
					notices.error(`Syncing can’t start: ${errorMessage(e)}`);
					return () => {};
				});
				return () => {
					stopSync();
					stopWorkspace();
				};
			})
			.catch((e: unknown) => {
				loadError = errorMessage(e);
				return () => {};
			});
		return () => void stop.then((f) => f());
	});

	// the installed web app: its service worker, and new versions (see updates.svelte.ts)
	$effect(() => {
		// ("Update" restarts the desktop app without its close handler: the backup is written first;
		// flushBackup waits for what's typed too, see holdPending below)
		const stop = updates.start(() => workspace.flushBackup());
		return () => void stop.then((f) => f());
	});
	// what's typed but not saved yet is saved before the app reloads (update) or the desktop window closes
	$effect(() => {
		const e = editor;
		if (e) return workspace.holdPending(() => e.flush());
	});

	// the theme (dark, light, or the system's) and the editor's colors, as chosen in Settings
	let systemDark = $state(matchMedia('(prefers-color-scheme: dark)').matches);
	$effect(() => {
		const query = matchMedia('(prefers-color-scheme: dark)');
		const changed = () => (systemDark = query.matches);
		query.addEventListener('change', changed);
		return () => query.removeEventListener('change', changed);
	});
	$effect(() => {
		const theme = effectiveTheme(settings.theme, systemDark);
		applyTheme(theme, colorsFor(theme, settings.colors));
	});

	/** "New version available" was closed (until the next start) */
	let updateDismissed = $state(false);

	const data = $derived(workspace.data);
	const busy = $derived(!workspace.ready || loadError !== null);

	/** The folder the list shows (null: the top) */
	let folder = $state<Id | null>(null);
	/** A note is open (else the list) */
	let editing = $state(false);
	let editor = $state<NoteEditor>();
	/** The note has the cursor (on a touch screen: the keyboard is up, with the key bar on it) */
	let editorFocused = $state(false);
	let keyBarHeight = $state(0);
	let folderView = $state<FolderView>();
	/** Where the list was scrolled to when a note opened */
	let listScroll = 0;

	// the shown folder deleted elsewhere: back to the top
	$effect(() => {
		if (folder !== null && !findFolder(data, folder)) folder = null;
	});

	const currentFolder = $derived(folder === null ? undefined : findFolder(data, folder));
	/** The list shows all folders as a tree (else one folder at a time) */
	const tree = $derived(settings.view === 'tree');
	const expandedSet = $derived(tree ? new Set(settings.expanded) : null);
	// (the tree starts at the top)
	$effect(() => {
		if (tree) folder = null;
	});

	/** A new note in the shown folder, the cursor in it (right in the tap: iOS shows the keyboard only then) */
	function newNote(into: Id | null = folder) {
		if (busy) return;
		if (!editing) listScroll = window.scrollY;
		editor?.startNew(into);
		editing = true;
		window.scrollTo(0, 0);
	}

	function openNote(id: Id) {
		if (!editor?.open(id, !touchFirst)) return;
		listScroll = window.scrollY;
		editing = true;
		window.scrollTo(0, 0);
	}

	function openFolder(id: Id | null) {
		folder = id;
		window.scrollTo(0, 0);
	}

	/** Back to the list, where it was */
	async function closeNote() {
		if (!editing) return;
		editing = false;
		const saved = editor?.close();
		await tick();
		window.scrollTo(0, listScroll);
		folderView?.focusList();
		await saved;
	}

	function back() {
		if (editing) void closeNote();
		else if (currentFolder) openFolder(currentFolder.parent);
	}

	// ------------------------------------------------------------------ actions on a note or folder

	/** The open note's, the shown folder's, or a row's menu */
	type Menu = 'note' | 'folder' | { kind: 'entry'; ref: EntryRef } | null;
	let menu = $state<Menu>(null);
	type Ask =
		| { kind: 'new-folder'; parent?: Id | null }
		| { kind: 'rename-folder'; id: Id }
		| { kind: 'rename-note'; id: Id }
		| { kind: 'move-note'; id: Id }
		| { kind: 'move-folder'; id: Id }
		| { kind: 'delete-folder'; id: Id }
		| { kind: 'move-picked' }
		| null;
	let ask = $state<Ask>(null);

	/** The open note once saved (null: a new one with nothing typed) */
	async function savedNote(): Promise<Id | null> {
		await editor?.flush();
		return editor?.openId() ?? null;
	}

	async function noteAction(kind: 'rename-note' | 'move-note') {
		menu = null;
		const id = await savedNote();
		if (id) ask = { kind, id };
	}

	async function deleteOpenNote() {
		menu = null;
		const id = await savedNote();
		await closeNote();
		if (id) await removeNote(id);
	}

	/** Deletes a note, with Undo */
	async function removeNote(id: Id) {
		menu = null;
		const note = findNote(workspace.data, id);
		if (!note) return;
		await run(async () => {
			await workspace.edit(`Delete “${noteTitle(note)}”`, (d) => deleteNote(d, id));
			notices.info(`Deleted “${noteTitle(note)}”.`, true);
			return null;
		});
	}

	function saveName(name: string | null) {
		const a = ask;
		ask = null;
		if (!a) return;
		void run(async () => {
			if (a.kind === 'new-folder' && name) {
				let id: Id | null = null;
				await workspace.edit(`New folder “${name}”`, (d, now) => {
					const r = addFolder(d, a.parent === undefined ? folder : a.parent, name, now);
					id = r.id;
					return r.data;
				});
				// (one folder at a time: the new one opens; tree: it shows, its parent open)
				if (id && tree) {
					if (a.parent) settings.expanded = [...new Set([...settings.expanded, a.parent])];
				} else if (id) openFolder(id);
			} else if (a.kind === 'rename-folder' && name) await workspace.edit(`Rename folder “${name}”`, (d, now) => renameFolder(d, a.id, name, now));
			else if (a.kind === 'rename-note') await workspace.edit('Rename note', (d, now) => renameNote(d, a.id, name, now));
			return null;
		});
	}

	function moveTo(target: Id | null) {
		const a = ask;
		ask = null;
		if (a?.kind === 'move-note') void run(async () => (await workspace.edit('Move note', (d, now) => moveNote(d, a.id, target, now)), null));
		else if (a?.kind === 'move-folder') void run(async () => (await workspace.edit('Move folder', (d, now) => moveFolder(d, a.id, target, now)), null));
	}

	function removeFolder(id: Id) {
		ask = null;
		const f = findFolder(data, id);
		if (!f) return;
		void run(async () => {
			await workspace.edit(`Delete folder “${f.name}”`, (d) => deleteFolder(d, id));
			// (the shown one, from its own menu: up to where it was)
			if (folder === id) openFolder(f.parent);
			notices.info(`Deleted folder “${f.name}”.`, true);
			return null;
		});
	}

	function askDeleteFolder(id: Id) {
		menu = null;
		const { folders, notes } = contentsOf(data, id);
		if (folders.length + notes.length === 0) removeFolder(id);
		else ask = { kind: 'delete-folder', id };
	}

	/** A row menu's entry (null: deleted meanwhile) */
	function entryOf(ref: EntryRef): { name: string; isFolder: boolean } | null {
		if (ref.kind === 'folder') {
			const f = findFolder(data, ref.id);
			return f ? { name: f.name, isFolder: true } : null;
		}
		const n = findNote(data, ref.id);
		return n ? { name: noteTitle(n), isFolder: false } : null;
	}

	function rowAction(ref: EntryRef, action: 'rename' | 'move' | 'delete') {
		menu = null;
		if (action === 'delete') return ref.kind === 'folder' ? askDeleteFolder(ref.id) : void removeNote(ref.id);
		ask = { kind: `${action}-${ref.kind}`, id: ref.id } as Ask;
	}

	// ------------------------------------------------------------------ Edit mode: select, move, delete, reorder

	/** The list is in Edit mode */
	let organizing = $state(false);
	/** The selected rows (EditList's `keyOf`) */
	let picked = $state<ReadonlySet<string>>(new Set());
	const pickedRefs = $derived(
		[...picked]
			.map((k): EntryRef => ({ kind: k.startsWith('f') ? 'folder' : 'note', id: k.slice(1) as Id }))
			.filter((r) => (r.kind === 'folder' ? findFolder(data, r.id) : findNote(data, r.id))),
	);

	function organize(on: boolean) {
		organizing = on;
		picked = new Set();
	}

	// another folder shown: nothing selected there
	$effect(() => {
		void folder;
		picked = new Set();
	});

	/**
	 * ↑ ↓ in Edit mode: a place up or down in the list as Edit mode shows it (custom order, folders among
	 * the notes), into and out of open folders. The list is then sorted that way too.
	 */
	function stepped(ref: EntryRef, by: -1 | 1, open: ReadonlySet<string>): Promise<void> {
		const root = tree ? null : folder;
		return run(async () => {
			await workspace.edit('Change the order', (d, now) => stepEntry(d, ref, by, root, open, now));
			const { by: sortBy, foldersFirst } = settings.sorting;
			if (sortBy === ARRANGED.by && foldersFirst === ARRANGED.foldersFirst) return null;
			settings.sorting = ARRANGED;
			return 'The list is now in your own order, folders among the notes (change it in the ⋯ menu).';
		});
	}

	function movePicked(target: Id | null) {
		ask = null;
		const refs = pickedRefs;
		void run(async () => {
			await workspace.edit(`Move ${refs.length === 1 ? 'one' : refs.length} items`, (d, now) =>
				refs.reduce((x, r) => {
					if (r.kind === 'note') return findNote(x, r.id) ? moveNote(x, r.id, target, now) : x;
					// (not into itself; a folder already moved with its parent stays inside it)
					if (!findFolder(x, r.id) || (target !== null && isInside(x, target, r.id))) return x;
					return moveFolder(x, r.id, target, now);
				}, d),
			);
			picked = new Set();
			return null;
		});
	}

	function deletePicked() {
		const refs = pickedRefs;
		void run(async () => {
			await workspace.edit(`Delete ${refs.length} items`, (d) => refs.reduce((x, r) => (r.kind === 'note' ? deleteNote(x, r.id) : deleteFolder(x, r.id)), d));
			picked = new Set();
			notices.info(`Deleted ${refs.length === 1 ? 'one item' : `${refs.length} items`}.`, true);
			return null;
		});
	}

	// ------------------------------------------------------------------ undo, files, shortcuts

	function undo() {
		void run(async () => {
			const label = await workspace.undo();
			return label ? `Undone: ${label}` : 'Nothing to undo.';
		});
	}

	function redo() {
		void run(async () => {
			const label = await workspace.redo();
			return label ? `Redone: ${label}` : 'Nothing to redo.';
		});
	}

	let runs = 0;
	/** The run whose message is shown (0: none of them) */
	let shownBy = 0;
	/** Runs an action and shows a failure instead of losing it in the console. */
	async function run(action: () => Promise<string | null>) {
		const id = ++runs;
		try {
			const text = await action();
			// an action that finishes late must not replace or clear the message of one started after it
			if (id < shownBy) return;
			if (text) notices.info(text);
			shownBy = text ? id : 0;
		} catch (e) {
			notices.error(`Something went wrong: ${errorMessage(e)}`);
		}
	}

	// raw: a proxy would break the identity check of `candidate.from` in the workspace
	let candidate = $state.raw<ImportCandidate | null>(null);
	// another tab changed the data: a planned import is based on old data, so drop it
	$effect(() => {
		void workspace.revision;
		candidate = null;
	});
	let settingsOpen = $state(false);
	let fileInput: HTMLInputElement;

	function onFileChosen() {
		const file = fileInput.files?.[0];
		fileInput.value = ''; // so choosing the same file again triggers a change too
		if (file) {
			void run(async () => {
				candidate = workspace.planImport(file.name, await file.text());
				return null;
			});
		}
	}

	/** The browser picks the file with the file input; the desktop app with its own dialog */
	function importFile() {
		if (!workspace.isDesktop) return fileInput.click();
		void run(async () => {
			candidate = await workspace.chooseImport();
			return null;
		});
	}

	function applyImport() {
		const chosen = candidate;
		candidate = null;
		if (chosen?.ok) {
			void run(async () => {
				await workspace.applyImport(chosen);
				return 'Imported.';
			});
		}
	}

	function exportFile() {
		// no await before exportFile: browsers only allow sharing/downloading directly after a click
		void run(async () => ((await workspace.exportFile()) ? 'Exported.' : null));
	}

	$effect(() => {
		window.addEventListener('keydown', shortcuts.handle);
		return () => window.removeEventListener('keydown', shortcuts.handle);
	});

	$effect(() =>
		shortcuts.add([
			{ keys: ['?'], description: 'Show the keyboard shortcuts', group: 'General', inDialog: true, when: () => !shortcuts.helpOpen, run: () => (shortcuts.helpOpen = true) },
			{ keys: ['n'], description: 'New note', group: 'General', when: () => !busy && !editing, run: () => newNote() },
			{ keys: ['Escape'], description: 'Back (out of a note, Edit mode, or up a folder)', group: 'General', inFields: true, when: () => editing || organizing || currentFolder !== undefined, run: () => (organizing && !editing ? organize(false) : back()) },
			{ keys: ['/'], description: 'Search', group: 'General', when: () => !editing, run: () => document.querySelector<HTMLInputElement>('input[type=search]')?.focus() },
			{ keys: ['Mod+z'], description: 'Undo the last change (in a note: the last typing)', group: 'General', when: () => !busy, run: undo },
			{ keys: ['Mod+Shift+z', 'Mod+y'], description: 'Redo', group: 'General', when: () => !busy, run: redo },
			{ keys: ['Mod+,'], description: 'Settings', group: 'General', inFields: true, run: () => (settingsOpen = true) },
			{ keys: ['Mod+o'], description: 'Import a file', group: 'File', inFields: true, when: () => !busy, run: importFile },
			{ keys: ['Mod+s'], description: 'Export all notes as a file', group: 'File', inFields: true, when: () => !busy, run: exportFile },
		]),
	);

	const title = $derived(editing ? (editor?.title() ?? '') : 'Cartula');
	const openNoteId = $derived(editing ? editor?.openId() : null);
</script>

<!-- iOS grays out files for a strict filter on some versions, so text files are allowed too -->
<input type="file" accept=".json,application/json,text/plain" hidden bind:this={fileInput} onchange={onFileChosen} />

<header>
	{#if editing}
		<button class="icon back" aria-label="Back" title="Esc" onclick={back}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M15.4 5.4 14 4l-8 8 8 8 1.4-1.4L8.8 12z" /></svg>
		</button>
	{/if}
	<h1 class:top={!editing}>{title}</h1>
	<div class="tools">
		{#if organizing && !editing}
			<button class="primary done" onclick={() => organize(false)}>Done</button>
		{:else}
		{#if !editing}<SyncSwitch {sync} /><button class="edit" disabled={busy} onclick={() => organize(true)}>Edit</button>{/if}
		<button class="icon" aria-label={editing ? 'Note actions' : 'Folder actions'} disabled={busy} onclick={() => (menu = editing ? 'note' : 'folder')}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4m6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4m6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4" /></svg>
		</button>
		{#if !editing}
			{#if !touchFirst}<button class="icon help" aria-label="Keyboard shortcuts" title="?" onclick={() => (shortcuts.helpOpen = true)}>?</button>{/if}
			<button class="icon" aria-label="Settings" title={displayKeys('Mod+,')} onclick={() => (settingsOpen = true)}>
				<svg viewBox="0 0 24 24" aria-hidden="true"
					><path
						fill="currentColor"
						d="M19.14 12.94a7.07 7.07 0 0 0 0-1.88l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.03 7.03 0 0 0-1.63-.94l-.36-2.54A.5.5 0 0 0 13.9 2h-3.84a.5.5 0 0 0-.49.42l-.36 2.54c-.59.24-1.13.56-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.67 8.48a.5.5 0 0 0 .12.64l2.03 1.58a7.07 7.07 0 0 0 0 1.88l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.12.22.39.3.6.22l2.39-.96c.5.38 1.04.7 1.63.94l.36 2.54c.05.24.25.42.49.42h3.84c.24 0 .44-.18.49-.42l.36-2.54c.59-.24 1.13-.56 1.63-.94l2.39.96c.22.08.48 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64zM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7"
					/></svg
				>
			</button>
		{/if}
		{/if}
	</div>
</header>

<main>
	{#if loadError}
		<p class="notice error" role="alert">Your notes can't be loaded: {loadError}{workspace.unreadable ? ' To start over, clear the data in Settings.' : ''}</p>
	{:else if workspace.ready}
		{#if organizing}
			<div hidden={editing}>
				{#if !tree}<Breadcrumb {data} {folder} onopen={openFolder} />{/if}
				<EditList {data} {folder} sorting={settings.sorting} expanded={expandedSet} bind:selected={picked} onstep={stepped} ontoggle={(id) => settings.toggleExpanded(id)} />
			</div>
		{/if}
		<div hidden={editing || organizing}>
			<FolderView
				bind:this={folderView}
				{data}
				{folder}
				sorting={settings.sorting}
				active={!editing}
				onopenfolder={openFolder}
				onopennote={openNote}
				onaction={(ref) => (menu = { kind: 'entry', ref })}
				expanded={expandedSet}
				ontoggle={(id) => settings.toggleExpanded(id)}
			/>
		</div>
	{/if}
	<!-- (always in the page: see NoteEditor) -->
	<NoteEditor
		bind:this={editor}
		{workspace}
		active={editing}
		onfocuschange={(focused) => (editorFocused = focused)}
		bottomInset={editing && editorFocused && touchFirst ? keyBarHeight : 0}
		onleave={(reason) => {
			void closeNote();
			if (reason === 'deleted') notices.info('The note was deleted on another device.');
		}}
	/>
</main>

{#if editing && editorFocused && touchFirst}
	<KeyBar slots={slotsFrom(settings.keySlots)} bind:height={keyBarHeight} onkey={(action) => editor?.runKey(action)} oncursor={(phase, dx, dy) => editor?.cursorDrag(phase, dx, dy)} onhide={() => editor?.hideKeyboard()} />
{/if}

{#if organizing && !editing}
	<div class="picked-bar">
		<span class="count">{pickedRefs.length === 0 ? 'Select notes and folders' : `${pickedRefs.length} selected`}</span>
		<button disabled={pickedRefs.length === 0} onclick={() => (ask = { kind: 'move-picked' })}>Move to…</button>
		<button class="danger" disabled={pickedRefs.length === 0} onclick={deletePicked}>Delete</button>
	</div>
{:else if !editing && workspace.ready && !loadError}
	<div class="adds">
		<button class="add" aria-label="New folder" onclick={() => (ask = { kind: 'new-folder' })}>
			<svg viewBox="0 0 24 24" aria-hidden="true"
				><path fill="currentColor" d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8zm5 6h2v3h3v2h-3v3h-2v-3h-3v-2h3z" /></svg
			>
		</button>
		<!-- (onpointerdown would be earlier, but a click is what iOS counts as the tap that may show the keyboard) -->
		<button class="add primary" aria-label="New note" title="n" onclick={() => newNote()}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z" /></svg>
		</button>
	</div>
{/if}

<Notices undo={{ available: !!workspace.undoLabel, run: undo, keys: 'Mod+z' }}>
	{#if workspace.backupError}
		<NoticeMessage error ondismiss={() => (workspace.backupError = null)}>The backup file couldn't be written: {workspace.backupError} It's tried again with the next change.</NoticeMessage>
	{/if}
	{#if updates.available && !updates.manual && settings.updates === 'ask' && !updateDismissed}
		<NoticeMessage ondismiss={() => (updateDismissed = true)}>
			New version available.
			{#snippet actions()}
				<button class="link" disabled={updates.busy} onclick={() => void updates.apply()}>{updates.updating ? 'Updating…' : 'Update'}</button>
			{/snippet}
		</NoticeMessage>
	{/if}
</Notices>

{#if menu === 'note'}
	<Modal title="Note" compact onclose={() => (menu = null)}>
		<div class="menu">
			<button type="button" disabled={!openNoteId && !editor?.openId()} onclick={() => void noteAction('rename-note')}>Rename…</button>
			<button type="button" onclick={() => void noteAction('move-note')}>Move to…</button>
			<button type="button" class="danger" onclick={() => void deleteOpenNote()}>Delete</button>
		</div>
	</Modal>
{:else if menu === 'folder'}
	<Modal compact title={currentFolder ? currentFolder.name : 'Notes'} onclose={() => (menu = null)}>
		<div class="sorting" class:alone={!currentFolder}>
			<span class="label">Sort by</span>
			<Segmented
				label="Sort by"
				options={[
					{ value: 'edited', label: 'Last edited' },
					{ value: 'name', label: 'Name' },
					{ value: 'custom', label: 'Custom' },
				]}
				bind:value={() => settings.sorting.by, (by: SortBy) => (settings.sorting = { ...settings.sorting, by })}
			/>
			<label class="switch-row"
				><input type="checkbox" role="switch" checked={settings.sorting.foldersFirst} onchange={(e) => (settings.sorting = { ...settings.sorting, foldersFirst: e.currentTarget.checked })} /> Folders on top</label
			>
			<span class="label">View</span>
			<Segmented
				label="View"
				options={[
					{ value: 'folders', label: 'One folder' },
					{ value: 'tree', label: 'Tree' },
				]}
				bind:value={() => settings.view, (v: 'folders' | 'tree') => (settings.view = v)}
			/>
			<p class="muted hint">For all folders, on this device.{settings.sorting.by === 'custom' ? ' Change the order with ↑ ↓ in Edit mode.' : ''}</p>
		</div>
		{#if currentFolder}
			{@const id = currentFolder.id}
			<div class="menu">
				<button
					type="button"
					onclick={() => {
						menu = null;
						ask = { kind: 'rename-folder', id };
					}}>Rename folder…</button
				>
				<button
					type="button"
					onclick={() => {
						menu = null;
						ask = { kind: 'move-folder', id };
					}}>Move folder to…</button
				>
				<button type="button" class="danger" onclick={() => askDeleteFolder(id)}>Delete folder</button>
			</div>
		{/if}
	</Modal>
{/if}

{#if typeof menu === 'object' && menu?.kind === 'entry'}
	{@const ref = menu.ref}
	{@const entry = entryOf(ref)}
	<Modal compact title={entry?.name ?? ''} onclose={() => (menu = null)}>
		<div class="menu">
			<button type="button" disabled={!entry} onclick={() => rowAction(ref, 'rename')}>Rename…</button>
			<button type="button" disabled={!entry} onclick={() => rowAction(ref, 'move')}>Move to…</button>
			<button type="button" class="danger" disabled={!entry} onclick={() => rowAction(ref, 'delete')}>Delete{entry?.isFolder ? ' folder' : ''}</button>
			{#if ref.kind === 'folder' && entry}
				<button
					type="button"
					onclick={() => {
						// (the menu closes first, giving the focus back to where it was; then the new note takes
						// it, still within the tap: iOS shows the keyboard only then)
						flushSync(() => (menu = null));
						newNote(ref.id);
					}}>New note in it</button
				>
				<button
					type="button"
					onclick={() => {
						menu = null;
						ask = { kind: 'new-folder', parent: ref.id };
					}}>New folder in it</button
				>
			{/if}
		</div>
	</Modal>
{/if}

{#if ask?.kind === 'new-folder'}
	<NameDialog title="New folder" action="Create" onsave={saveName} onclose={() => (ask = null)} />
{:else if ask?.kind === 'rename-folder'}
	<NameDialog title="Rename folder" action="Rename" value={findFolder(data, ask.id)?.name ?? ''} onsave={saveName} onclose={() => (ask = null)} />
{:else if ask?.kind === 'rename-note'}
	{@const note = findNote(data, ask.id)}
	<NameDialog
		title="Rename note"
		action="Rename"
		optional
		value={note?.name ?? ''}
		placeholder={note ? noteTitle({ name: null, text: note.text }) : ''}
		onsave={saveName}
		onclose={() => (ask = null)}
	/>
{:else if ask?.kind === 'move-note'}
	{@const note = findNote(data, ask.id)}
	<MoveDialog
		{data}
		what={note ? `“${noteTitle(note)}”` : 'the note'}
		start={note?.folder ?? null}
		moving={[{ kind: 'note', id: ask.id }]}
		sorting={settings.sorting}
		{tree}
		expanded={new Set(settings.expanded)}
		onmove={moveTo}
		onclose={() => (ask = null)}
	/>
{:else if ask?.kind === 'move-picked'}
	<MoveDialog
		{data}
		what={pickedRefs.length === 1 ? 'one item' : `${pickedRefs.length} items`}
		start={folder}
		moving={pickedRefs}
		sorting={settings.sorting}
		{tree}
		expanded={new Set(settings.expanded)}
		onmove={movePicked}
		onclose={() => (ask = null)}
	/>
{:else if ask?.kind === 'move-folder'}
	{@const f = findFolder(data, ask.id)}
	<MoveDialog
		{data}
		what={f ? `“${f.name}”` : 'the folder'}
		start={f?.parent ?? null}
		moving={[{ kind: 'folder', id: ask.id }]}
		sorting={settings.sorting}
		{tree}
		expanded={new Set(settings.expanded)}
		onmove={moveTo}
		onclose={() => (ask = null)}
	/>
{:else if ask?.kind === 'delete-folder'}
	{@const id = ask.id}
	{@const f = findFolder(data, id)}
	<Modal title="Delete folder?" compact onclose={() => (ask = null)}>
		<p>“{f?.name}” and everything in it will be deleted. You can undo it right afterwards.</p>
		<div class="buttons">
			<button type="button" onclick={() => (ask = null)}>Cancel</button>
			<button type="button" class="primary danger" onclick={() => removeFolder(id)}>Delete</button>
		</div>
	</Modal>
{/if}

{#if shortcuts.helpOpen}
	<ShortcutHelp onclose={() => (shortcuts.helpOpen = false)} />
{/if}

{#if settingsOpen}
	<SettingsDialog
		{workspace}
		{sync}
		{busy}
		loadFailed={workspace.unreadable}
		onimport={() => {
			settingsOpen = false;
			importFile();
		}}
		onexport={() => {
			settingsOpen = false;
			exportFile();
		}}
		onundoimport={() => {
			settingsOpen = false;
			void run(async () => {
				await workspace.undoImport();
				return 'Import undone.';
			});
		}}
		onclear={() => {
			settingsOpen = false;
			const failed = workspace.unreadable;
			void run(async () => {
				await workspace.clear();
				// (nothing was started on data that couldn't be loaded: start again, on the cleared data)
				if (failed) location.reload();
				return 'Cleared the data on this device.';
			});
		}}
		onclose={() => (settingsOpen = false)}
	/>
{/if}

{#if candidate}
	<ImportDialog {candidate} onapply={applyImport} onclose={() => (candidate = null)} />
{/if}

<style>
	header {
		position: sticky;
		top: 0;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: max(0.5rem, env(safe-area-inset-top)) max(0.75rem, env(safe-area-inset-right)) 0.5rem max(0.75rem, env(safe-area-inset-left));
		background: var(--bg);
		border-bottom: 1px solid var(--border);
		z-index: 1;
	}
	h1 {
		flex: 1;
		min-width: 0;
		margin: 0;
		font-size: 1.1rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	h1.top {
		padding-left: 0.25rem;
	}
	.tools {
		display: flex;
		gap: 0.4rem;
		align-items: center;
	}
	.icon {
		min-width: var(--tap);
		min-height: var(--tap);
		padding: 0;
		display: grid;
		place-items: center;
		border: 1px solid var(--control-border);
		border-radius: 0.5rem;
		background: none;
		color: var(--muted);
	}
	.icon.back {
		border: none;
		color: var(--text);
	}
	@media (hover: hover) {
		.icon:hover {
			border-color: var(--accent);
			color: var(--text);
		}
	}
	@media (max-width: 40rem) {
		.icon.help {
			display: none;
		}
	}
	.icon svg {
		width: 1.25rem;
		height: 1.25rem;
	}
	.icon.back svg {
		width: 1.6rem;
		height: 1.6rem;
	}
	main {
		max-width: 50rem;
		margin: 0 auto;
		padding: 0 env(safe-area-inset-right) max(5rem, env(safe-area-inset-bottom)) env(safe-area-inset-left);
	}
	.adds {
		position: fixed;
		right: max(1rem, env(safe-area-inset-right));
		bottom: max(1rem, env(safe-area-inset-bottom));
		display: flex;
		gap: 0.6rem;
		z-index: 1;
	}
	.add {
		width: 3.25rem;
		height: 3.25rem;
		border-radius: 50%;
		padding: 0;
		display: grid;
		place-items: center;
		box-shadow: 0 0.25rem 1rem rgb(0 0 0 / 0.5);
	}
	.add:not(.primary) {
		background: var(--surface);
		border: 1px solid var(--control-border);
		color: var(--accent);
	}
	.add svg {
		width: 1.6rem;
		height: 1.6rem;
	}
	.edit,
	.done {
		min-height: var(--tap);
		padding: 0 0.8rem;
		border-radius: 0.5rem;
	}
	.edit {
		border: 1px solid var(--control-border);
		background: none;
		color: var(--text);
	}
	.picked-bar {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.6rem max(1rem, env(safe-area-inset-right)) max(0.6rem, env(safe-area-inset-bottom)) max(1rem, env(safe-area-inset-left));
		background: var(--surface);
		border-top: 1px solid var(--border);
		z-index: 1;
	}
	.picked-bar .count {
		flex: 1;
		color: var(--muted);
	}
	.picked-bar button {
		min-height: var(--tap);
	}
	.sorting {
		display: grid;
		gap: 0.5rem;
		justify-items: start;
		margin-bottom: 1rem;
		padding-bottom: 1rem;
		border-bottom: 1px solid var(--border);
	}
	.sorting.alone {
		margin-bottom: 0;
		padding-bottom: 0;
		border-bottom: none;
	}
	.sorting .label {
		color: var(--muted);
	}
	.switch-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.hint {
		margin: 0;
		font-size: 0.85rem;
		color: var(--muted);
	}
	.menu {
		display: grid;
		gap: 0.5rem;
	}
	.menu button {
		min-height: var(--tap);
		text-align: left;
	}
	.danger {
		color: var(--negative);
	}
	.primary.danger {
		background: var(--negative);
		border-color: var(--negative);
		color: var(--accent-text);
	}
	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
	}
	.notice {
		margin: 0.75rem;
		padding: 0.5rem 0.75rem;
		border-radius: 0.5rem;
		border: 1px solid var(--negative);
		color: var(--negative);
	}
</style>
