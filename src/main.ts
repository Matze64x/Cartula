import { log } from 'keel/log';
import { APP_VERSION } from 'keel/updates';
import { mount } from 'svelte';
import 'keel/ui/base.css';
import 'keel/ui/mobile-first.css';
import './app.css';
import { followTheme, preventPinchZoom } from 'keel/ui';
import App from './App.svelte';
import { settings } from './lib/settings.svelte';
import { applyColors, colorsFor } from './lib/theme';

// the diagnostics log (Settings → Copy log), first: lines from the start on are kept
void log.start({ storageKey: 'cartula-log-v1', appName: 'Cartula', version: APP_VERSION });

// no zooming, like an app (user 2026-11-25): iOS Safari ignores the viewport's user-scalable=no
preventPinchZoom();

// the theme (Settings → Appearance, or the system's) before anything shows, and the editor's colors for it
followTheme(
	() => settings.theme,
	(theme) => applyColors(colorsFor(theme, settings.colors)),
);

// (the installed web app's service worker is registered by `updates.svelte.ts`, started in App)
mount(App, { target: document.getElementById('app')! });
