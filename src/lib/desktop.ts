/** The desktop app's (Tauri) dialogs for Cartula files (names from keel-module.ts); the rest is `keel/desktop`. */
import { DesktopFiles } from 'keel/desktop';
import keelModule from '../keel-module';

export const files = new DesktopFiles(keelModule.files);
