import { defineConfig } from '@playwright/test';

// Smoke tests: `npm run smoke` (local preview) or `BASE_URL=https://… npm run smoke` (deployed).
// CHROME_PATH lets the suite reuse an existing Chromium instead of downloading one.
export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/*.e2e.ts',
  timeout: 60_000,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:4173',
    viewport: { width: 360, height: 740 },
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  },
});
