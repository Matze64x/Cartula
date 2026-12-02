/** The desktop app's (Tauri) dialogs for Cartula files; the rest is `keel/desktop`. */
import { DesktopFiles } from 'keel/desktop';

export const files = new DesktopFiles({ fileTypeName: 'Cartula file', backupFileName: 'cartula-backup.json' });
