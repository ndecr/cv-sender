import fs from 'node:fs';
import { defineConfig } from '@playwright/test';

const SYSTEM_CHROME_CANDIDATES = [
  process.env.CHROME_PATH?.trim(),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);
const LOCAL_CHROME = SYSTEM_CHROME_CANDIDATES.find((candidate) => fs.existsSync(candidate)) || null;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.mjs',
  timeout: 30_000,
  expect: { timeout: 8_000 },
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3105',
    headless: true,
    launchOptions: LOCAL_CHROME ? { executablePath: LOCAL_CHROME } : undefined,
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'node tests/e2e/testServer.js',
    url: 'http://127.0.0.1:3105/api/config',
    reuseExistingServer: false,
    timeout: 20_000,
  },
});
