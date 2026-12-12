import { describe, expect, it } from 'vitest';
import { checkKeelModule } from 'keel/module';
import keelModule, { describeChanges } from '../src/keel-module';

describe('keel-module', () => {
	it('is a complete Keel module', () => {
		expect(checkKeelModule(keelModule)).toBe(keelModule);
	});

	it('keeps the names on users’ devices', () => {
		expect(keelModule.workspace.storage).toMatchObject({ layout: 'records', headKey: 'cartula-workspace-v1', recordPrefix: 'cartula-note-v1:', beforeImportKey: 'cartula-before-import-v1' });
		expect(keelModule.workspace.basePrefix).toBe('cartula-base-v1:');
		expect(keelModule.sync.names).toEqual({ appName: 'Cartula', codePrefix: 'CA1', channelLabel: 'cartula', storageKey: 'cartula-sync-v1', lockName: 'cartula-sync', lastSyncedKey: 'cartula-last-synced-v1' });
	});

	it('describes a round', () => {
		const none = { added: 0, changed: 0, deleted: 0 };
		expect(describeChanges({ notes: { added: 3, changed: 1, deleted: 0 }, folders: none })).toBe('Notes: 3 added, 1 changed.');
	});
});
