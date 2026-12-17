<script lang="ts">
	import { ICONS } from './lib/icons';
	import { flushSync, tick } from 'svelte';
	import { AppHeader, errorMessage, Modal, PageBar, NoticeMessage, Notices, notices, UndoImportNotice, Segmented, ShortcutHelp, shortcuts, touchFirst } from 'keel/ui';
	import { SyncManager, SyncSwitch } from 'keel/sync';
	import { NoProfile } from 'keel/settings';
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
	import { keelSettings } from './lib/keel-settings';
	import { applyColors, colorsFor, shownTheme } from './lib/theme';
	import { addFolder, ARRANGED, isInside, stepEntry, type EntryRef, type SortBy, deleteFolder, deleteNote, findFolder, findNote, moveFolder, moveNote, noteTitle, renameFolder, renameNote, syncFormat, type Id } from './core';

	const workspace = new Workspace();
	const sync = makeSync(workspace);

	// end-to-end tests reach the app and drive the sync through this (dev and e2e builds only)
	if (import.meta.env.DEV || import.meta.env.VITE_E2E) Object.assign(window, { __cartulaTest: { workspace, SyncManager, notices, sync, format: syncFormat, names: SYNC_NAMES, log } });

	// Keel's settings (desktop: keel-settings.json) first: the workspace and updates read them at their start
	const keelSettingsLoaded = keelSettings.load();

	let loadError = $state<string | null>(null);
	$effect(() => {
		const stop = keelSettingsLoaded
			.then(() => workspace.start())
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
		const stop = keelSettingsLoaded.then(() => updates.start(() => workspace.flushBackup()));
		return () => void stop.then((f) => f());
	});
	// what's typed but not saved yet is saved before the app reloads (update) or the desktop window closes
	$effect(() => {
		const e = editor;
		if (e) return workspace.holdPending(() => e.flush());
	});

	// the editor's colors, as changed in Settings (a change of theme: main.ts's followTheme)
	$effect(() => {
		const colors = settings.colors;
		applyColors(colorsFor(shownTheme(), colors));
	});

	// the floating buttons go up while notices float at the bottom (e.g. "Imported." with Undo import)
	let noticesHeight = $state(0);
	$effect(() => {
		const element = document.querySelector<HTMLElement>('.notices');
		if (!element) return;
		// (plus a gap, when there are any)
		const observer = new ResizeObserver(() => (noticesHeight = element.offsetHeight && element.offsetHeight + 8));
		observer.observe(element);
		return () => observer.disconnect();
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
		if (busy || !workspace.hasProfile) return;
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

	function deleteFolderNow(id: Id) {
		menu = null;
		removeFolder(id);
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
		if (action === 'delete') return ref.kind === 'folder' ? deleteFolderNow(ref.id) : void removeNote(ref.id);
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

	// no profile (a new install, or the last one deleted, maybe on another device): NoProfile instead of the
	// list, so out of Edit mode and back to the top (an open note leaves by itself: it's gone)
	$effect(() => {
		if (workspace.ready && !workspace.hasProfile) {
			organizing = false;
			folder = null;
		}
	});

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
				candidate = await workspace.planImportFile(file.name, await file.text());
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

	/** `name`: which profile name to keep when the file names its profile differently */
	function applyImport(name: 'here' | 'file') {
		const chosen = candidate;
		candidate = null;
		if (chosen?.ok) {
			void run(async () => {
				await workspace.applyImport(chosen, { name });
				// (Keel's UndoImportNotice says "Imported." and offers Undo import)
				return null;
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
			{ keys: ['n'], description: 'New note', group: 'General', when: () => !busy && !editing && workspace.hasProfile, run: () => newNote() },
			{ keys: ['Escape'], description: 'Back (out of a note, Edit mode, or up a folder)', group: 'General', inFields: true, when: () => editing || organizing || currentFolder !== undefined, run: () => (organizing && !editing ? organize(false) : back()) },
			{ keys: ['/'], description: 'Search', group: 'General', when: () => !editing, run: () => document.querySelector<HTMLInputElement>('input[type=search]')?.focus() },
			{ keys: ['Mod+z'], description: 'Undo the last change (in a note: the last typing)', group: 'General', when: () => !busy, run: undo },
			{ keys: ['Mod+Shift+z', 'Mod+y'], description: 'Redo', group: 'General', when: () => !busy, run: redo },
			{ keys: ['Mod+,'], description: 'Settings', group: 'General', inFields: true, run: () => (settingsOpen = true) },
			{ keys: ['Mod+o'], description: 'Import a file', group: 'File', inFields: true, when: () => !busy, run: importFile },
			{ keys: ['Mod+s'], description: 'Export all notes as a file', group: 'File', inFields: true, when: () => !busy && workspace.hasProfile, run: exportFile },
		]),
	);

	const openNoteId = $derived(editing ? editor?.openId() : null);
</script>

<!-- iOS grays out files for a strict filter on some versions, so text files are allowed too -->
<input type="file" accept=".json,application/json,text/plain" hidden bind:this={fileInput} onchange={onFileChosen} />

{#snippet more()}
	<button class="icon" aria-label="Note actions" disabled={busy} onclick={() => (menu = 'note')}>
		<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d={ICONS.more} /></svg>
	</button>
{/snippet}
{#snippet notebar()}
	<PageBar title={editor?.title() ?? ''} onback={back}>{@render more()}</PageBar>
{/snippet}
{#snippet tools()}
	{#if !editing}<SyncSwitch {sync} />{/if}
{/snippet}
<!-- next to the search field (in Edit mode, where it was: Done in Edit's place) -->
{#snippet listTools()}
	<button class="tool" aria-label="Sort and view" title="Sort and view" disabled={busy} onclick={() => (menu = 'folder')}>
		<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d={ICONS.sort} /></svg>
	</button>
	{#if organizing}
		<button class="tool primary" aria-label="Done" title="Done" onclick={() => organize(false)}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d={ICONS.check} /></svg>
		</button>
	{:else}
		<button class="tool" aria-label="Edit" title="Edit: select, reorder, move, delete" disabled={busy} onclick={() => organize(true)}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d={ICONS.edit} /></svg>
		</button>
	{/if}
{/snippet}
<AppHeader title={editing ? notebar : 'Cartula'} {tools} onhelp={() => (shortcuts.helpOpen = true)} onsettings={() => (settingsOpen = true)} settingsKeys="Mod+," />

<main>
	{#if loadError}
		<p class="notice error" role="alert">Your notes can't be loaded: {loadError}{workspace.unreadable ? ' To start over, clear the data in Settings.' : ''}</p>
	{:else if workspace.ready && !workspace.hasProfile}
		<NoProfile {workspace} onimport={importFile} />
	{:else if workspace.ready}
		{#if organizing}
			<div hidden={editing}>
				<div class="list-bar"><p class="muted">Select, reorder, move or delete.</p>{@render listTools()}</div>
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
				onnewnote={() => newNote()}
				tools={listTools}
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
{:else if !editing && workspace.ready && workspace.hasProfile && !loadError}
	<div class="adds" style:--lift="{noticesHeight}px">
		<button class="add" aria-label="New folder" onclick={() => (ask = { kind: 'new-folder' })}>
			<svg viewBox="0 0 24 24" aria-hidden="true"
				><path fill="currentColor" fill-rule="evenodd" d={ICONS.newFolder} /></svg
			>
		</button>
		<!-- (onpointerdown would be earlier, but a click is what iOS counts as the tap that may show the keyboard) -->
		<button class="add primary" aria-label="New note" title="n" onclick={() => newNote()}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d={ICONS.plus} /></svg>
		</button>
	</div>
{/if}

<Notices undo={{ available: !!workspace.undoLabel, run: undo, keys: 'Mod+z' }}>
	<UndoImportNotice {workspace} />
	{#if workspace.backupError}
		<NoticeMessage error ondismiss={() => (workspace.backupError = null)}>The backup file couldn't be written: {workspace.backupError} It's tried again with the next change.</NoticeMessage>
	{/if}
	{#if updates.available && !updates.manual && keelSettings.updates === 'ask' && !updateDismissed}
		<NoticeMessage error={!!updates.failure} ondismiss={() => (updateDismissed = true)}>
			New version available.{#if updates.failure}
				{updates.failure}{/if}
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
			<p class="muted hint">For all folders. On this device only.{settings.sorting.by === 'custom' ? ' Change the order with ↑ ↓ in Edit mode.' : ''}</p>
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
				<button type="button" class="danger" onclick={() => deleteFolderNow(id)}>Delete folder</button>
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
	/* ⋯ like the header's own icon buttons (AppHeader's gear) */
	.icon {
		display: grid;
		place-items: center;
		min-width: var(--tap);
		min-height: var(--tap);
		padding: 0;
		color: var(--muted);
	}
	@media (hover: hover) {
		.icon:hover {
			color: var(--text);
		}
	}
	.icon svg {
		width: 1.15rem;
		height: 1.15rem;
	}
	main {
		max-width: 44rem;
		margin: 0 auto;
		padding: 0 env(safe-area-inset-right) max(5rem, env(safe-area-inset-bottom)) env(safe-area-inset-left);
	}
	.adds {
		position: fixed;
		right: max(1rem, env(safe-area-inset-right));
		bottom: calc(max(1rem, env(safe-area-inset-bottom)) + var(--lift, 0px));
		transition: bottom 0.15s;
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
	/* the list's buttons next to the search field: framed icons, like the header's */
	.tool {
		flex: none;
		display: grid;
		place-items: center;
		min-width: var(--tap);
		min-height: var(--tap);
		padding: 0;
		color: var(--muted);
	}
	.tool.primary {
		color: var(--accent-text);
	}
	@media (hover: hover) {
		.tool:not(.primary):hover {
			color: var(--text);
		}
	}
	.tool svg {
		width: 1.25rem;
		height: 1.25rem;
	}
	.list-bar {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.75rem max(1rem, env(safe-area-inset-right)) 0.5rem max(1rem, env(safe-area-inset-left));
	}
	.list-bar p {
		flex: 1;
		margin: 0;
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
	.notice {
		margin: 0.75rem;
		padding: 0.5rem 0.75rem;
		border-radius: 0.5rem;
		border: 1px solid var(--negative);
		color: var(--negative);
	}
</style>
