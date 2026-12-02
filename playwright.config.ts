import { defineConfig } from '@playwright/test';
import { e2eConfig } from 'keel/test/playwright';

// End-to-end tests (Keel's setup: the dev server, the build as published below /Cartula/, two
// builds for the update tests; ports 5460–5469). Run with: npm run test:e2e (in Docker, as in CI)
export default defineConfig(e2eConfig({ name: 'Cartula', envPrefix: 'CARTULA', port: 5460 }));
