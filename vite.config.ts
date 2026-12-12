import { svelte } from '@sveltejs/vite-plugin-svelte';
import { keelModule } from 'keel/module/vite';
import { appVersion, pwaOptions } from 'keel/updates/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

// GitHub Pages serves the app below the repository name; everything else (dev server, desktop
// app) serves it at the root. playwright.config.ts sets CARTULA_BASE for the published build
// (dist-pages, which CI then deploys) and the update tests' builds.
const base = process.env['CARTULA_BASE'] ?? '/';

// https://vite.dev/config/
export default defineConfig({
	base,
	plugins: [
		svelte(),
		// the version (__APP_VERSION__, version.json) from git, or CARTULA_VERSION (+ _SUFFIX: a
		// second build for the update tests); also keeps Keel out of the dev server's pre-bundling
		appVersion('CARTULA'),
		// keel-module.js: Cartula's merge logic for Keel's desktop app (src/keel-module.ts)
		keelModule('src/keel-module.ts'),
		// installable web app that works offline, with Keel's service worker settings (src/sw/sw.ts;
		// `updates.svelte.ts` registers it; none in the desktop app, which ships its files itself)
		VitePWA(
			pwaOptions({
				// icons made from icons/*.svg (see icons/README.md)
				manifest: {
					id: '.',
					name: 'Cartula',
					short_name: 'Cartula',
					description: 'Markdown notes',
					start_url: '.',
					scope: '.',
					display: 'standalone',
					background_color: '#000000',
					theme_color: '#000000',
					icons: [
						{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
						{ src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
						// (on a full square: Android cuts its own shape out of it)
						{ src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
					],
				},
			}),
		),
	],
	test: {
		include: ['tests/**/*.test.ts'],
	},
});
