import { defineConfig } from '@playwright/test';

const port = Number(process.env.BUYFONT_TEST_PORT || 41781);
const url = 'http://127.0.0.1:' + port;
export default defineConfig({
  testDir: 'test/ui',
  timeout: 30_000,
  expect: { timeout: 8000 },
  use: {
    baseURL: url,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    reducedMotion: 'reduce',
  },
  projects: ['chromium', 'firefox', 'webkit'].map((name) => ({
    name,
    use: { browserName: name as 'chromium' | 'firefox' | 'webkit' },
  })),
  reporter: process.env.CI ? 'github' : 'list',
  workers: 1,
  webServer: {
    command: 'node test/ui/server.mjs ' + port,
    url,
    timeout: 20_000,
    reuseExistingServer: false,
  },
});
